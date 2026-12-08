import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { APIGatewayProxyEvent, Context } from 'aws-lambda';
import { z } from 'zod';
import { restApiHandler } from '../src/api/rest-api-wrapper';
import { HttpError } from '../src/helper/http-error';

describe('restApiHandler', () => {
  const handler = restApiHandler(
    { query: z.strictObject({ limit: z.coerce.number().int().min(1) }) },
    async ({ query }) => ({ limit: query.limit })
  );

  /** Calls the handler with only the event fields restApiHandler reads */
  const call = (fields: Partial<APIGatewayProxyEvent>) =>
    handler(
      {
        body: null,
        headers: {},
        pathParameters: null,
        queryStringParameters: null,
        ...fields,
      } as APIGatewayProxyEvent,
      {} as Context
    );

  it('passes the values that zod converted to the handler', async () => {
    const response = await call({ queryStringParameters: { limit: '5' } });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(JSON.parse(response.body), { limit: 5 });
  });

  it('answers 400 with the zod issues when the request breaks the contract', async () => {
    const response = await call({ queryStringParameters: { limit: '0' } });
    assert.equal(response.statusCode, 400);
    assert.deepEqual(JSON.parse(response.body), { errors: ['limit: Too small: expected number to be >=1'] });
  });

  it('answers with the status and the message of an HttpError', async () => {
    const failing = restApiHandler({}, async () => {
      throw new HttpError(409, 'The document is already checked');
    });
    const response = await failing(
      {
        body: null,
        headers: {},
      } as unknown as APIGatewayProxyEvent,
      {} as Context
    );
    assert.equal(response.statusCode, 409);
    assert.deepEqual(JSON.parse(response.body), { message: 'The document is already checked' });
  });

  it('lists every problem of the request in the 400, one message each', async () => {
    const strict = restApiHandler(
      {
        query: z.strictObject({
          limit: z.coerce.number().int().min(1),
          order: z.enum(['asc', 'desc']),
        }),
      },
      async () => null
    );
    const response = await strict(
      {
        body: null,
        headers: {},
        queryStringParameters: {
          limit: '0',
          page: '2',
        },
      } as unknown as APIGatewayProxyEvent,
      {} as Context
    );
    assert.equal(response.statusCode, 400);
    const { errors } = JSON.parse(response.body) as { errors: string[] };
    assert.equal(errors.length, 3);
    assert.ok(errors.includes('limit: Too small: expected number to be >=1'));
    assert.ok(errors.includes('Unrecognized key: "page"'));
    assert.ok(errors.some((message) => message.startsWith('order: ')));
  });

  it('keeps the access token of the caller out of the logs', async (t) => {
    /** The logger binds console.log on import, so the test reads what reaches stdout */
    const logged: string[] = [];
    t.mock.method(process.stdout, 'write', (chunk: string | Uint8Array) => logged.push(String(chunk)) > 0);
    await call({
      queryStringParameters: { limit: '5' },
      headers: {
        Authorization: 'secret-token',
        Accept: 'application/json',
      },
      multiValueHeaders: { authorization: ['secret-token'] },
    });
    const output: string = logged.join('\n');
    assert.match(output, /application\/json/);
    assert.doesNotMatch(output, /secret-token/);
  });

  it('returns the caller X-Correlation-ID', async (t) => {
    t.mock.method(process.stdout, 'write', () => true);
    const response = await call({
      queryStringParameters: { limit: '5' },
      headers: { 'x-correlation-id': 'abc' },
    });
    assert.equal(response.headers?.['X-Correlation-ID'], 'abc');
  });

  it('keeps the contract on the handler', () => {
    assert.ok(handler.contract.query);
  });

  describe('with a response schema', () => {
    const responseSchema = z.object({ id: z.string() });
    /** Calls a handler that returns `result`, with only the event fields restApiHandler reads */
    const respondWith = (result: unknown) =>
      restApiHandler({ response: responseSchema }, async () => result as z.infer<typeof responseSchema>)(
        {
          body: null,
          headers: {},
        } as APIGatewayProxyEvent,
        {} as Context
      );

    it('sends only the fields of the schema', async (t) => {
      t.mock.method(process.stdout, 'write', () => true);
      const response = await respondWith({
        id: 'a',
        pk: 'table-key',
      });
      assert.equal(response.statusCode, 200);
      assert.deepEqual(JSON.parse(response.body), { id: 'a' });
    });

    it('still answers when the result breaks the schema: what there is, without the unknown fields', async (t) => {
      t.mock.method(process.stdout, 'write', () => true);
      const logged: string[] = [];
      t.mock.method(process.stderr, 'write', (chunk: string | Uint8Array) => logged.push(String(chunk)) > 0);
      const nested = z.object({
        id: z.string(),
        items: z.array(z.object({ name: z.string() })),
        owner: z.object({ name: z.string() }).optional(),
      });
      const result = {
        pk: 'table-key',
        items: [
          {
            name: 'a',
            sk: 'table-key',
          },
        ],
        owner: {
          name: 'Ada',
          secret: 'x',
        },
      };
      const response = await restApiHandler({ response: nested }, async () => result as never)(
        {
          body: null,
          headers: {},
        } as APIGatewayProxyEvent,
        {} as Context
      );
      assert.equal(response.statusCode, 200);
      assert.deepEqual(JSON.parse(response.body), {
        items: [{ name: 'a' }],
        owner: { name: 'Ada' },
      });
      assert.match(logged.join('\n'), /The response does not match the contract: id: /);
    });
  });
});
