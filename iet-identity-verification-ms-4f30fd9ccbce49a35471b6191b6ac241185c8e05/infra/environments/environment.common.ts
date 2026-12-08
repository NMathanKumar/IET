import { LOCAL_ORIGINS } from '@idp-education/iet-cdk/contracts';
import { RetentionDays } from 'aws-cdk-lib/aws-logs';
import type { StageConfig } from './types';

const APPLICATION = 'iet';
const SERVICE = 'identity-verification-ms';

export const COMMON_CONFIG: Omit<StageConfig, 'stage'> = {
  application: APPLICATION,
  service: SERVICE,
  serviceName: `${APPLICATION}-${SERVICE}`,
  applicationService: 'LT IET Microservice: Identity Verification',
  projectName: 'MSP',
  awsRegion: 'ap-southeast-1',

  retainData: false,
  logRetention: RetentionDays.ONE_MONTH,
  redactPii: true,

  api: {
    allowedOrigins: LOCAL_ORIGINS,
    throttlingRateLimit: 50,
    throttlingBurstLimit: 100,
    wafRule: 'idp-waf-nonprod-standard',
  },

  names: {
    api: 'api-gateway',
    tables: {
      identityVerifications: 'identity-verifications',
    },
    verificationImagesBucket: 'verification-images',
    /** A lambda, a pipe and a rule have names of up to 64 characters, and the service name takes 29 of them */
    functions: {
      getHealth: 'get-health-v1',
      createTestTakerMeIdentityVerificationUpload: 'post-verificationUpload-v1',
      createTestTakerMeIdentityVerification: 'post-verification-v1',
      onEnrolmentChanged: 'on-enrolmentChanged-v1',
    },
    identityVerificationChangedPipe: 'verification-changed',
    identityVerificationChangedDlq: 'verification-changed-dlq',
    enrolmentChangedRule: 'enrolment-changed',
    enrolmentChangedDlq: 'enrolment-changed-dlq',
    parameters: {
      regulaUserAgent: 'regula/user-agent',
    },
  },

  /** Every stage uses the SIT instance for now: the DEV one is not stable. TODO: prod needs its own */
  regulaUrl: 'https://api.doc-reader.ap-southeast-1.sit.ielts.idp.com',
};
