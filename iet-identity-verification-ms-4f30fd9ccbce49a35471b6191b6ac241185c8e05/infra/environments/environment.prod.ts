import { Stage } from '@idp-education/iet-cdk/contracts';
import { RetentionDays } from 'aws-cdk-lib/aws-logs';
import { COMMON_CONFIG } from './environment.common';
import type { StageOverrides } from './types';

export const PROD_CONFIG: StageOverrides = {
  stage: Stage.PROD,

  /** Keep the data stores on stack deletion */
  retainData: true,
  logRetention: RetentionDays.THREE_MONTHS,

  api: {
    ...COMMON_CONFIG.api,
    /** TODO: the prod frontend origin */
    allowedOrigins: [],
    throttlingRateLimit: 100,
    throttlingBurstLimit: 200,
    /** TODO: prod Wafrule value from CloudOps */
    wafRule: undefined,
  },
};
