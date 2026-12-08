import type { ApiStageConfig, StageOverrides as Overrides } from '@idp-education/iet-cdk/env';

export interface StageConfig extends ApiStageConfig {
  /** Short names: resourceName() adds the rest, 'get-health-v1' → iet-identity-verification-ms-get-health-v1-dev */
  names: {
    api: string;
    tables: {
      /** Single table: the verifications and the owner of every enrolment */
      identityVerifications: string;
    };
    /** The uploads of the browser and the selfies of the checked ones */
    verificationImagesBucket: string;
    /** {verb}-{entityCamel}-v{N} (Request Response Pattern) */
    functions: {
      /** Public, unauthenticated health check */
      getHealth: string;
      createTestTakerMeIdentityVerificationUpload: string;
      createTestTakerMeIdentityVerification: string;
      onEnrolmentChanged: string;
    };
    identityVerificationChangedPipe: string;
    identityVerificationChangedDlq: string;
    enrolmentChangedRule: string;
    enrolmentChangedDlq: string;
    /** Full path: /iet/{env}/identity-verification-ms/<leaf> */
    parameters: {
      regulaUserAgent: string;
    };
  };
  /** The Regula Document Reader of the stage, no slash at the end */
  regulaUrl: string;
}

/** A stage file overrides only what differs from common */
export type StageOverrides = Overrides<StageConfig>;
