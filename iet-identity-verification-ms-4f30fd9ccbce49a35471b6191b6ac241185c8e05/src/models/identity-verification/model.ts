import { z } from 'zod';

/** A verification is saved only when Regula has read the document, so there is one status */
export const DocumentStatus = {
  PROCESSED: 'PROCESSED',
} as const;

export type DocumentStatus = (typeof DocumentStatus)[keyof typeof DocumentStatus];

export const FaceMatchStatus = {
  MATCHED: 'MATCHED',
  NOT_MATCHED: 'NOT_MATCHED',
} as const;

export type FaceMatchStatus = (typeof FaceMatchStatus)[keyof typeof FaceMatchStatus];

/** How one attempt ended */
export const IdentityVerificationStatus = {
  VERIFIED: 'VERIFIED',
  FAILED: 'FAILED',
  PENDING_REVIEW: 'PENDING_REVIEW',
} as const;

export type IdentityVerificationStatus = (typeof IdentityVerificationStatus)[keyof typeof IdentityVerificationStatus];

/** Why an attempt did not pass. The client decides by it what to tell the test taker */
export const IdentityVerificationReasonCode = {
  DOCUMENT_NOT_GENUINE: 'DOCUMENT_NOT_GENUINE',
  DOCUMENT_EXPIRED: 'DOCUMENT_EXPIRED',
  FACE_NOT_MATCHED: 'FACE_NOT_MATCHED',
  CHECK_NOT_DONE: 'CHECK_NOT_DONE',
  NAME_MISMATCH: 'NAME_MISMATCH',
  DATE_OF_BIRTH_MISMATCH: 'DATE_OF_BIRTH_MISMATCH',
} as const;

export type IdentityVerificationReasonCode =
  (typeof IdentityVerificationReasonCode)[keyof typeof IdentityVerificationReasonCode];

/** The schemas are the one description of the model: the types and the OpenAPI response schemas come from them */
export const faceMatchStatusSchema = z.enum(FaceMatchStatus).meta({
  id: 'FaceMatchStatus',
  description: 'MATCHED: Regula says the selfie and the photo on the document are the same person',
});

export const identityVerificationStatusSchema = z.enum(IdentityVerificationStatus).meta({
  id: 'IdentityVerificationStatus',
  description:
    'The result of the attempt. FAILED: it did not pass and a new one is possible. PENDING_REVIEW: Regula could ' +
    'not compare the faces, the last attempt failed, or the name or the date of birth on the document differs ' +
    'from the profile; a person decides',
});

export const identityVerificationSchema = z.object({
  id: z.uuid().describe('Unique identifier of the verification'),
  enrolmentId: z.uuid().describe('The enrolment the verification is for'),
  userProfileId: z.uuid().describe('The user profile of the test taker, as the enrolment has it'),
  status: identityVerificationStatusSchema,
  reasonCode: z
    .enum(IdentityVerificationReasonCode)
    .optional()
    .describe('Why the attempt did not pass. With FAILED and PENDING_REVIEW'),
  documentStatus: z.enum(DocumentStatus).describe('PROCESSED: Regula has read the document'),
  documentOverallStatus: z
    .number()
    .describe('The overall status of Regula: 0 failed, 1 passed, 2 not done. Not used in `status`'),
  documentFields: z
    .record(z.string(), z.string())
    .describe('The text of the document by the field names of Regula: {"Document Number": "…"}'),
  faceMatchStatus: faceMatchStatusSchema,
  faceMatchSimilarity: z
    .number()
    .describe('How alike the selfie and the photo on the document are, 0..100. 0 when Regula did not compare them'),
  /** A map in the table: the pipe of IdentityVerificationChanged reads it as one */
  portrait: z.object({
    s3Bucket: z.string(),
    s3Key: z.string(),
  }),
  createdAt: z.iso.datetime().describe('When the verification was made'),
  updatedAt: z.iso.datetime().describe('The same as createdAt: a verification is never changed'),
});

export type IdentityVerification = z.infer<typeof identityVerificationSchema>;
