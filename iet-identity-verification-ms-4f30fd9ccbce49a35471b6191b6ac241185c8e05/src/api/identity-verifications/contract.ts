import { z } from 'zod';
import { identityVerificationSchema } from '../../models/identity-verification/model';

/** Body of POST /test-takers/v1/me/identity-verifications. The user comes from the token */
export const createIdentityVerificationBody = z
  .strictObject({
    enrolmentId: z.uuid().describe('The enrolment to verify the identity for. It must belong to the caller'),
    uploadId: z
      .uuid()
      .describe('From POST /test-takers/v1/me/identity-verification-uploads. The verification gets this id'),
  })
  .meta({ id: 'VerifyIdentityRequest' });

/**
 * What the POST returns: the verification with the fields of the prototype (envoy-identity-verification-ms), so
 * the place of the selfie is flat and `matched` repeats what `status` says
 */
export const verificationStatusSchema = identityVerificationSchema
  .omit({ portrait: true })
  .extend({
    portraitS3Bucket: z.string().describe('The bucket of the selfie'),
    portraitS3Key: z.string().describe('The key of the selfie in the bucket. The object is deleted after 90 days'),
    matched: z.boolean().describe('true when `status` is VERIFIED'),
    attemptsRemaining: z.number().describe('How many attempts the enrolment has left'),
    threshold: z
      .number()
      .describe('The similarity (0..100) from which Regula accepts a face match. It is sent to Regula'),
  })
  .meta({
    id: 'VerificationStatus',
    description: 'One check of an identity document and a selfie',
  });
