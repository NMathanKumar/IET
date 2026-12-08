/**
 * AWS and Regula for the tests of the handlers: no call leaves the process. Import this file first in a test file:
 * it sets the environment variables that the handlers read.
 * DynamoDB is the list of the rows of the one table, S3 is the list `objects`, SSM answers every parameter with
 * `value of <name>`, and Regula answers with `regula`
 */
import { mock } from 'node:test';
import { NoSuchKey, S3Client } from '@aws-sdk/client-s3';
import { SSMClient } from '@aws-sdk/client-ssm';
import type { APIGatewayProxyEvent, Context } from 'aws-lambda';
import type { ApiGatewayHandler, LambdaEvent } from '../../src/api/types';
import { client } from '../../src/models/dynamodb';

Object.assign(process.env, {
  IDENTITY_VERIFICATIONS_TABLE: 'identity-verifications',
  VERIFICATION_IMAGES_BUCKET: 'verification-images',
  REGULA_URL: 'https://regula.test',
  REGULA_USER_AGENT_PARAMETER: 'regula/user-agent',
  /** The upload forms are signed in the process, with no call of AWS */
  AWS_REGION: 'ap-southeast-1',
  AWS_ACCESS_KEY_ID: 'test',
  AWS_SECRET_ACCESS_KEY: 'test',
});

/** Everything the code logged, one string per call */
export const logs: string[] = [];
for (const method of ['log', 'warn', 'error'] as const) {
  mock.method(console, method, (...args: unknown[]) => void logs.push(args.join(' ')));
}

type Row = Record<string, unknown>;

interface Command {
  constructor: { name: string };
  input: {
    Key?: Row;
    Item?: Row;
    ExpressionAttributeValues?: Record<string, string>;
  };
}

/** The rows of the table */
export const rows: Row[] = [];

/** The rows whose sort key starts with the prefix: 'SNAPSHOT', 'VERIFICATION#' */
export const rowsOf = (prefix: string): Row[] => rows.filter((row) => String(row.sk).startsWith(prefix));

mock.method(client, 'send', async ({ constructor, input }: Command) => {
  switch (constructor.name) {
    case 'GetCommand':
      return { Item: rows.find((row) => Object.entries(input.Key!).every(([name, value]) => row[name] === value)) };
    case 'PutCommand':
      rows.push(input.Item!);
      return {};
    case 'QueryCommand': {
      /** The one query of the service: the rows of a partition whose sort key starts with a prefix */
      const { ':pk': pk, ':sk1': prefix } = input.ExpressionAttributeValues!;
      return { Items: rows.filter((row) => row.pk === pk && String(row.sk).startsWith(prefix)) };
    }
    default:
      throw new Error(`The fake DynamoDB does not know ${constructor.name}`);
  }
});

interface S3Object {
  Key: string;
  Body: Buffer;
}

interface S3Command {
  constructor: { name: string };
  input: {
    Key: string;
    CopySource: string;
    Delete: { Objects: { Key: string }[] };
  };
}

/** The objects of the one bucket */
export const objects: S3Object[] = [];

mock.method(S3Client.prototype, 'send', async ({ constructor, input }: S3Command) => {
  switch (constructor.name) {
    case 'GetObjectCommand': {
      const found = objects.find(({ Key }) => Key === input.Key);
      if (!found) {
        throw new NoSuchKey({
          message: 'The specified key does not exist.',
          $metadata: {},
        });
      }
      return { Body: { transformToString: async (encoding: BufferEncoding) => found.Body.toString(encoding) } };
    }
    case 'CopyObjectCommand': {
      /** CopySource is `<bucket>/<key>` */
      const source = objects.find(({ Key }) => `verification-images/${Key}` === input.CopySource)!;
      objects.push({
        Key: input.Key,
        Body: source.Body,
      });
      return {};
    }
    case 'DeleteObjectsCommand': {
      const deleted = new Set(input.Delete.Objects.map(({ Key }) => Key));
      objects.splice(0, objects.length, ...objects.filter(({ Key }) => !deleted.has(Key)));
      return {};
    }
    default:
      throw new Error(`The fake S3 does not know ${constructor.name}`);
  }
});

mock.method(SSMClient.prototype, 'send', async ({ input }: { input: { Name: string } }) => ({
  Parameter: { Value: `value of ${input.Name}` },
}));

/** CheckResult of Regula */
export const FAILED = 0;
export const PASSED = 1;
export const NOT_DONE = 2;

/**
 * What Regula answers: the status of the HTTP answer, how the comparison of the faces ended, the checks of the
 * document that differ from "passed", and the surname on the document
 */
export const regula = {
  httpStatus: 200,
  portrait: PASSED as number,
  similarity: 99 as number | undefined,
  details: {} as Record<string, number>,
  surname: 'LOVELACE',
};

interface RegulaCall {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** The calls of Regula, with the body as an object */
export const regulaCalls: RegulaCall[] = [];

mock.method(globalThis, 'fetch', async (url: string, { headers, body }: RequestInit) => {
  regulaCalls.push({
    url,
    headers: headers as Record<string, string>,
    body: JSON.parse(body as string),
  });
  /** As the SIT instance answers: the type of the document is not known, so the overall status is "failed" */
  const answer = {
    ContainerList: {
      List: [
        {
          result_type: 36,
          Text: {
            fieldList: [
              {
                fieldType: 8,
                fieldName: 'Surname',
                value: regula.surname,
              },
              {
                fieldType: 9,
                fieldName: 'Given Names',
                value: 'ADA MARIA',
              },
              {
                fieldType: 5,
                fieldName: 'Date of Birth',
                value: '1990-04-12',
              },
              {
                fieldType: 2,
                fieldName: 'Document Number',
                value: 'X1234567',
              },
            ],
          },
        },
        {
          result_type: 34,
          AuthenticityCheckList: {
            List: [
              {
                List: [
                  {
                    ElementType: 29,
                    PercentValue: regula.similarity,
                  },
                ],
              },
            ],
          },
        },
        {
          result_type: 33,
          Status: {
            overallStatus: FAILED,
            portrait: regula.portrait,
            detailsOptical: {
              docType: FAILED,
              expiry: PASSED,
              imageQA: PASSED,
              mrz: PASSED,
              security: NOT_DONE,
              text: PASSED,
              ...regula.details,
            },
          },
        },
      ],
    },
  };
  return new Response(JSON.stringify(answer), { status: regula.httpStatus });
});

/** Calls a handler as API Gateway does and returns what the client sees */
export async function call<Body = any>(
  handler: ApiGatewayHandler,
  { claims = {}, body }: Partial<LambdaEvent> = {}
): Promise<{
  status: number;
  body: Body;
}> {
  const event = {
    body: body ? JSON.stringify(body) : null,
    headers: {},
    pathParameters: null,
    queryStringParameters: null,
    requestContext: { authorizer: { claims } },
  } as unknown as APIGatewayProxyEvent;
  const response = await handler(event, {} as Context);
  return {
    status: response.statusCode,
    body: JSON.parse(response.body) as Body,
  };
}
