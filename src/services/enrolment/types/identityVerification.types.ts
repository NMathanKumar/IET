/**
 * Identity Verification Types
 * Generated from iet-identity-verification-ms OpenAPI specification
 *
 * Endpoints:
 * - POST /test-takers/v1/me/identity-verification-uploads — Create upload forms
 * - POST /test-takers/v1/me/identity-verifications — Submit verification
 * 
 * Authentication: Bearer token (required)
 */

/**
 * Identity Verification Upload Form
 * A presigned S3 form for one image
 */
export interface IdentityVerificationUploadForm {
  /** The presigned S3 address of the POST */
  presignedUrl: string;
  /** The form fields to send as they are, before the file */
  fields: {
    [key: string]: string;
  };
}

/**
 * Identity Verification Upload
 * The upload forms of one identity verification
 */
export interface IdentityVerificationUpload {
  /** The id of this upload, for POST /test-takers/v1/me/identity-verifications */
  uploadId: string;
  /** For the photo of the identity document */
  documentUpload: IdentityVerificationUploadForm;
  /** For the selfie */
  portraitUpload: IdentityVerificationUploadForm;
  /** When the forms stop working */
  expiresOn: string;
}

/**
 * Verify Identity Request
 * POST /test-takers/v1/me/identity-verifications
 */
export interface VerifyIdentityRequest {
  /** The enrolment to verify the identity for */
  enrolmentId: string;
  /** From POST /test-takers/v1/me/identity-verification-uploads */
  uploadId: string;
}

/**
 * Identity Verification Status enumeration
 */
export enum IdentityVerificationStatus {
  VERIFIED = 'VERIFIED',
  FAILED = 'FAILED',
  PENDING_REVIEW = 'PENDING_REVIEW',
}

/**
 * Face Match Status enumeration
 */
export enum FaceMatchStatus {
  MATCHED = 'MATCHED',
  NOT_MATCHED = 'NOT_MATCHED',
}

/**
 * Document Image Quality Problem enumeration (returned on 422 UnreadableDocumentError)
 */
export enum ImageProblem {
  GLARE = 'GLARE',
  BLUR = 'BLUR',
  LOW_RESOLUTION = 'LOW_RESOLUTION',
  PERSPECTIVE = 'PERSPECTIVE',
  DOCUMENT_CUT_OFF = 'DOCUMENT_CUT_OFF',
  TOO_DARK = 'TOO_DARK',
  DOCUMENT_COVERED = 'DOCUMENT_COVERED',
}

/**
 * Verification Status Response
 * POST /test-takers/v1/me/identity-verifications (201 Created)
 */
export interface VerificationStatus {
  /** Unique identifier of the verification */
  id: string;
  /** The enrolment the verification is for */
  enrolmentId: string;
  /** The user profile of the test taker */
  userProfileId: string;
  /** The result of the attempt */
  status: IdentityVerificationStatus;
  /** Why the attempt did not pass */
  reasonCode?: string;
  /** The status of the document processing */
  documentStatus: 'PROCESSED';
  /** The overall status of Regula */
  documentOverallStatus: number;
  /** The text of the document by field names */
  documentFields: {
    [key: string]: string;
  };
  /** The face match status */
  faceMatchStatus: FaceMatchStatus;
  /** How alike the selfie and photo on document are, 0..100 */
  faceMatchSimilarity: number;
  /** When the verification was created */
  createdOn: string;
  /** When the verification was last modified */
  modifiedOn: string;
  /** {user pool id}:{sub} of the test taker who asked for the verification */
  createdBy: string;
  /** Same as createdBy */
  modifiedBy: string;
  /** The bucket of the selfie */
  portraitS3Bucket: string;
  /** The key of the selfie in the bucket */
  portraitS3Key: string;
  /** True when status is VERIFIED */
  matched: boolean;
  /** How many attempts the enrolment has left */
  attemptsRemaining: number;
  /** The similarity threshold for face match */
  threshold: number;
}

/**
 * Error Response (401, 404, 409, 422 invalid JSON, 502)
 */
export interface ErrorResponse {
  /** Error message */
  message: string;
}

/**
 * Unreadable Document Error Response (422)
 */
export interface UnreadableDocumentErrorResponse {
  /** Error message */
  message: string;
  /** Specific image quality issues to fix before retrying */
  imageProblems: ImageProblem[];
}

/**
 * Validation Error Response (400)
 */
export interface ValidationError {
  /** List of validation errors */
  errors: string[];
}