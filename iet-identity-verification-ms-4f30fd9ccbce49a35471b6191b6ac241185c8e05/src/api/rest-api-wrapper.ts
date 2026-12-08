import middy, { MiddlewareObj } from '@middy/core';
import httpCors from '@middy/http-cors';
import httpErrorHandler from '@middy/http-error-handler';
import httpJsonBodyParser from '@middy/http-json-body-parser';
import type { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { z } from 'zod';
import { getEnv } from '../helper/environment';
import { BadRequest, ValidationError } from '../helper/http-error';
import { error, getCorrelationId, log, setCorrelationId, warn } from '../helper/logger';
import type { ApiContract, ApiGatewayHandler, ContractEvent, LambdaEvent, Parsed } from './types';

type Middleware = MiddlewareObj<APIGatewayProxyEvent, APIGatewayProxyResult>;
type Headers = Record<string, string | undefined>;

const JSON_TYPE = 'application/json';
const CORRELATION_HEADER = 'X-Correlation-ID';
/** Never logged: they carry the caller's access token */
const SECRET_HEADERS = new Set(['authorization', 'cookie']);

/**
 * Turns a function of the request into a Lambda proxy handler: parses the JSON body, validates the request against
 * the contract, answers with the result as JSON and turns a thrown HttpError into its status.
 * The handler's body, path, query and result are typed by the schemas of the contract, so a handler needs no
 * annotation: restApiHandler({ body: createBody, response: resultSchema }, async ({ body }) => ...).
 * The result is sent as the response schema parsed it: without the fields the schema doesn't have
 */
export function restApiHandler<
  Body extends z.ZodType | undefined = undefined,
  Path extends z.ZodObject | undefined = undefined,
  Query extends z.ZodObject | undefined = undefined,
  Response extends z.ZodType | undefined = undefined,
>(
  contract: ApiContract<Body, Path, Query, Response>,
  handler: (event: ContractEvent<Body, Path, Query>, context: Context) => Promise<Parsed<Response, unknown>>
): ApiGatewayHandler {
  const allowedOrigins: string[] = getAllowedOrigins();

  /** `before` runs top to bottom, `after` and `onError` bottom to top */
  const middyfied = middy<APIGatewayProxyEvent, APIGatewayProxyResult>()
    .use(correlationId())
    .use(httpJsonBodyParser<APIGatewayProxyEvent>({ disableContentTypeCheck: true }))
    .use(logEvent())
    .use(httpCors({ origins: allowedOrigins }))
    .use(jsonErrorBody())
    .use(
      httpErrorHandler({
        logger: error,
        fallbackMessage: 'Internal Server Error',
      })
    )
    .handler(async (event, context) => {
      const request: LambdaEvent = toLambdaEvent(event);
      const validRequest = validate<Body, Path, Query>(contract, request);
      const result: unknown = await handler(validRequest, context);
      const responseBody: unknown = toResponseBody(contract.response, result);
      return jsonResponse(contract.status ?? 200, responseBody);
    });

  /** The contract stays on the handler for the tools that document the API */
  return Object.assign(middyfied, { contract });
}

function getAllowedOrigins(): string[] {
  return (getEnv('ALLOWED_ORIGINS', false) ?? '').split(',').filter(Boolean);
}

/** httpJsonBodyParser has already parsed the body into an object */
function toLambdaEvent(event: APIGatewayProxyEvent): LambdaEvent {
  return {
    body: event.body ?? {},
    path: event.pathParameters ?? {},
    query: event.queryStringParameters ?? {},
    headers: event.headers ?? {},
    claims: event.requestContext?.authorizer?.claims ?? {},
  };
}

/** The request with body, path and query checked by their schemas and holding the values zod converted ("5" → 5) */
function validate<Body, Path, Query>(contract: ApiContract, request: LambdaEvent): ContractEvent<Body, Path, Query> {
  const validRequest: LambdaEvent = {
    ...request,
    body: parse(contract.body, request.body),
    path: parse(contract.path, request.path),
    query: parse(contract.query, request.query),
  };
  /** The one place where the checked request gets the types of the contract */
  return validRequest as ContractEvent<Body, Path, Query>;
}

/**
 * The value as the schema parsed it; unchanged when the contract has no schema for this part.
 * 400 lists every issue: {"errors": ["guardian.email: Invalid email address", "Unrecognized key: \"sub\""]}
 */
function parse<Value>(schema: z.ZodType | undefined, value: Value): Value {
  if (!schema) {
    return value;
  }
  const result = schema.safeParse(value);
  if (!result.success) {
    const errors: string[] = result.error.issues.map(toMessage);
    throw BadRequest(...errors);
  }
  return result.data as Value;
}

/**
 * The result with only the fields of the response schema, so a field the schema doesn't have (a table key) is
 * never sent. A result that breaks the schema (an old row without a new field) is still sent, and the issues go
 * to the log: the caller gets what there is instead of a 500
 */
function toResponseBody(schema: z.ZodType | undefined, result: unknown): unknown {
  if (!schema) {
    return result;
  }
  const parsed = schema.safeParse(result);
  if (parsed.success) {
    return parsed.data;
  }
  const issues: string = parsed.error.issues.map(toMessage).join('; ');
  warn(`The response does not match the contract: ${issues}`);
  return keepKnownFields(schema, result);
}

/** The value without the object keys the schema doesn't have. It checks nothing else */
function keepKnownFields(schema: z.ZodType, value: unknown): unknown {
  if (schema instanceof z.ZodOptional) {
    return keepKnownFields(schema.unwrap() as z.ZodType, value);
  }
  if (schema instanceof z.ZodArray && Array.isArray(value)) {
    return value.map((item) => keepKnownFields(schema.element as z.ZodType, item));
  }
  if (schema instanceof z.ZodObject && value && typeof value === 'object') {
    const row = value as Record<string, unknown>;
    const known = Object.entries(schema.shape as Record<string, z.ZodType>).filter(([key]) => key in row);
    return Object.fromEntries(known.map(([key, field]) => [key, keepKnownFields(field, row[key])]));
  }
  return value;
}

/** An issue of the whole object (an unknown key) has no path */
function toMessage({ path, message }: z.core.$ZodIssue): string {
  return path.length ? `${path.join('.')}: ${message}` : message;
}

function jsonResponse(statusCode: number, result: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    body: JSON.stringify(result ?? null),
    headers: { 'Content-Type': JSON_TYPE },
  };
}

/** X-Correlation-ID from the caller, else the API Gateway request id: on every log line and in the response */
function correlationId(): Middleware {
  return {
    before: ({ event }) => {
      const fromCaller: string | undefined = getHeader(event.headers, CORRELATION_HEADER);
      setCorrelationId(fromCaller || event.requestContext?.requestId);
    },
    after: addCorrelationHeader,
    onError: addCorrelationHeader,
  };
}

const addCorrelationHeader: Middleware['after'] = ({ response }) => {
  if (response) {
    response.headers = {
      ...response.headers,
      [CORRELATION_HEADER]: getCorrelationId() ?? '',
    };
  }
};

/** Without the body: it has the images of the identity document and of the face */
function logEvent(): Middleware {
  return {
    before: ({ event }) => {
      log('EVENT: ', {
        ...event,
        body: '[not logged]',
        headers: withoutSecrets(event.headers),
        multiValueHeaders: withoutSecrets(event.multiValueHeaders),
      });
    },
  };
}

/**
 * httpErrorHandler sends errors as plain text. This makes every error JSON, including middy's own (422 for a
 * malformed JSON body): {"errors": [...]} for a 400, {"message": "..."} for the rest
 */
function jsonErrorBody(): Middleware {
  return {
    onError: ({ response, error: thrown }) => {
      if (!response?.headers) {
        return;
      }
      if (thrown instanceof ValidationError) {
        response.body = JSON.stringify({ errors: thrown.errors });
      } else if (response.headers['Content-Type'] === 'text/plain') {
        response.body = JSON.stringify({ message: response.body });
      }
      response.headers['Content-Type'] = JSON_TYPE;
    },
  };
}

/** API Gateway keeps the header names as the caller sent them, so the lookup ignores the case */
function getHeader(headers: Headers | null | undefined, name: string): string | undefined {
  const entry = Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase());
  return entry?.[1];
}

function withoutSecrets<Value>(headers: Record<string, Value> | null | undefined) {
  return (
    headers && Object.fromEntries(Object.entries(headers).filter(([key]) => !SECRET_HEADERS.has(key.toLowerCase())))
  );
}
