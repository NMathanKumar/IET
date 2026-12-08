import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { getEnv } from './environment';
import { log } from './logger';

/** The one SSM client of a lambda */
const client = new SSMClient({});

/** The values this lambda instance has already read, by parameter name. A new value is seen after a cold start */
const cache = new Map<string, string>();

/**
 * The value of the SSM parameter whose name is in the environment variable: the infra sets it, so the code never
 * builds a name (/iet/dev/identity-verification-ms/...) by hand.
 * The name goes to the log, the value never does. A parameter that does not exist is an error
 */
export async function getParameterValue(variable: string): Promise<string> {
  const name: string = getEnv(variable);
  const cached: string | undefined = cache.get(name);
  if (cached !== undefined) {
    return cached;
  }
  log(`[getParameterValue] name: ${name}`);
  /** Always decrypt: SSM ignores the flag for a plain String, so a SecureString can't be read encrypted by mistake */
  const command = new GetParameterCommand({
    Name: name,
    WithDecryption: true,
  });
  const { Parameter: found } = await client.send(command);
  if (found?.Value === undefined) {
    throw new Error(`SSM parameter ${name} has no value`);
  }
  cache.set(name, found.Value);
  return found.Value;
}
