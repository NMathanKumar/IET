import { z } from 'zod';

/** Body of POST /test-takers/v1/me/identity-verification-uploads. The user comes from the token */
export const createIdentityVerificationUploadBody = z.strictObject({
  enrolmentId: z.uuid().describe('The enrolment to verify the identity for. It must belong to the caller'),
});

/** Where the browser sends one image. See UploadForm of src/identity-verification/images.ts */
const uploadFormSchema = z
  .object({
    presignedUrl: z.url().describe('The presigned S3 address of the POST'),
    fields: z
      .record(z.string(), z.string())
      .describe('The form fields to send as they are, before the file. S3 signs them, so the set can change')
      .meta({
        example: {
          'Content-Type': 'image/jpeg',
          bucket: 'iet-identity-verification-ms-verification-images-dev',
          key: 'uploads/e09011c8-ba71-4eb7-be29-1e8f25fd3809/7f3c2a10-9b6e-4d21-8a44-0c91e2b7d655/document.jpg',
          Policy: '<base64>',
          'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
          'X-Amz-Credential': '<credential>',
          'X-Amz-Date': '20261204T072159Z',
          'X-Amz-Security-Token': '<token>',
          'X-Amz-Signature': '<signature>',
        },
      }),
  })
  .meta({
    id: 'IdentityVerificationUploadForm',
    description:
      'A presigned S3 form for one image: a POST of multipart/form-data to `presignedUrl` with `fields`, then the ' +
      'image as the field `file`. S3 takes only a JPEG of at most 10 MB',
  });

export const identityVerificationUploadSchema = z
  .object({
    uploadId: z.uuid().describe('The id of this upload, for POST /test-takers/v1/me/identity-verifications'),
    documentUpload: uploadFormSchema.describe('For the photo of the identity document'),
    portraitUpload: uploadFormSchema.describe('For the selfie'),
    expiresOn: z.iso.datetime().describe('When the forms stop working'),
  })
  .meta({
    id: 'IdentityVerificationUpload',
    description: 'The upload forms of one identity verification',
  });
