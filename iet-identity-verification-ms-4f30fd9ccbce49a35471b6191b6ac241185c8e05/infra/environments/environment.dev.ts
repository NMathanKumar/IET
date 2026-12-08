import { Stage, TEST_TAKER_PORTAL_ORIGINS } from '@idp-education/iet-cdk/contracts';
import { COMMON_CONFIG } from './environment.common';
import type { StageOverrides } from './types';

export const DEV_CONFIG: StageOverrides = {
  stage: Stage.DEV,
  /** The dev account: pins the stack env so the VPC lookup can resolve at synth time (region is in common) */
  awsAccount: '046056637293',
  /** The lambdas run in the private (with-egress) subnets of LT-IET-DEV */
  vpc: {
    vpcName: 'LT-IET-DEV',
  },
  api: {
    ...COMMON_CONFIG.api,
    /** The browser may call the API from the deployed dev frontend and from the local ones */
    allowedOrigins: [...COMMON_CONFIG.api.allowedOrigins, TEST_TAKER_PORTAL_ORIGINS.dev!],
  },
  /** Test data only: full payloads help debugging */
  redactPii: false,
};
