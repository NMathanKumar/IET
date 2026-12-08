import type { Context } from 'aws-lambda';
import type { ApiGatewayHandler, LambdaEvent } from '../api/types';
import { log } from './logger';

/**
 * Runs a handler on your machine with AWS credentials from the environment (npm run local -- <handler file>).
 * Pass the parts of the request you need; claims stands in for the Cognito authorizer
 */
export async function runLocally(handler: ApiGatewayHandler, event: Partial<LambdaEvent> = {}): Promise<void> {
  const proxyEvent = {
    body: event.body ? JSON.stringify(event.body) : null,
    pathParameters: event.path ?? {},
    queryStringParameters: event.query ?? {},
    headers: event.headers ?? {},
    requestContext: { authorizer: { claims: event.claims ?? {} } },
  };
  const result = await handler(proxyEvent as never, {} as Context);
  log('RESULT: ', result);
}
