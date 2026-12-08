import type { MiddyfiedHandler } from '@middy/core';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import type { z } from 'zod';

export type Params = Record<string, string | undefined>;

/** What the handler gets for a part of the request: the type of its schema, or the fallback without one */
export type Parsed<Schema, Fallback> = Schema extends z.ZodType ? z.infer<Schema> : Fallback;

export interface LambdaEvent<Body = unknown, PathParams = Params, QueryParams = Params> {
  body: Body;
  path: PathParams;
  query: QueryParams;
  headers: Params;
  /** Access token claims. Empty outside the test-takers audience */
  claims: Params;
}

/**
 * Zod schemas of a route. restApiHandler validates the request with body, path and query; `response` types what
 * the handler returns and documents it in the OpenAPI spec. `errors` are the error statuses the handler itself
 * answers with: only the spec reads them. Pass {} for a handler with no input
 */
export interface ApiContract<
  Body extends z.ZodType | undefined = z.ZodType | undefined,
  Path extends z.ZodObject | undefined = z.ZodObject | undefined,
  Query extends z.ZodObject | undefined = z.ZodObject | undefined,
  Response extends z.ZodType | undefined = z.ZodType | undefined,
> {
  body?: Body;
  path?: Path;
  query?: Query;
  response?: Response;
  /** The status of the answer: 201 for a route that creates. 200 when not set */
  status?: 201;
  errors?: (404 | 409 | 422 | 502)[];
}

/** The event a handler gets for a contract: each part has the type of its schema */
export type ContractEvent<Body, Path, Query> = LambdaEvent<
  Parsed<Body, unknown>,
  Parsed<Path, Params>,
  Parsed<Query, Params>
>;

/** Lambda proxy integration handler, built by restApiHandler() */
export type ApiGatewayHandler = MiddyfiedHandler<APIGatewayProxyEvent, APIGatewayProxyResult> & {
  contract: ApiContract;
};
