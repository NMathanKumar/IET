import {
  Api,
  AudienceApi,
  applyStackTags,
  importConsumerUserPool,
  importIntegrationBus,
  lambdaNetwork,
  type LambdaNetwork,
} from '@idp-education/iet-cdk/constructs';
import type { IUserPool } from 'aws-cdk-lib/aws-cognito';
import type { IEventBus } from 'aws-cdk-lib/aws-events';
import { CfnOutput, Stack, type StackProps } from 'aws-cdk-lib/core';
import type { Construct } from 'constructs';
import type { StageConfig } from './environments/types';
import { Health } from './parts/health';
import { IdentityVerifications } from './parts/identity-verifications';

export interface ServiceStackProps extends StackProps {
  config: StageConfig;
}

/**
 * IET Identity Verification microservice: checks the identity document and the selfie of a test taker.
 * Reads the shared Cognito pool and the integration bus from the shared stack via SSM. Business setup lives in
 * infra/parts
 */
export class ServiceStack extends Stack {
  readonly api: Api;

  constructor(scope: Construct, id: string, props: ServiceStackProps) {
    super(scope, id, {
      description: `${props.config.serviceName}: identity verification API`,
      ...props,
    });
    const { config } = props;

    applyStackTags(this, config);

    /** The test-takers routes trust the consumer pool of the shared stack */
    const consumerUserPool: IUserPool = importConsumerUserPool(this, config);
    const integrationBus: IEventBus = importIntegrationBus(this, config);
    const network: LambdaNetwork = lambdaNetwork(this, config);

    this.api = new Api(this, 'Api', {
      config,
      name: config.names.api,
    });
    const api = new AudienceApi(this.api, config, consumerUserPool);

    /** Public health check (no authorizer): GET /public/v1/health → 200 */
    new Health(this, 'Health', {
      config,
      api,
      network,
    });

    new IdentityVerifications(this, 'IdentityVerifications', {
      config,
      api,
      network,
      integrationBus,
    });

    new CfnOutput(this, 'ApiUrl', {
      value: this.api.restApi.url,
      description: 'API Gateway execute-api URL',
    });
  }
}
