import { randomUUID } from 'node:crypto';
import { getUserId } from '../../helper/auth';
import { runLocally } from '../../helper/run-locally';
import { assertCanVerifyIdentity } from '../../identity-verification/decision';
import { createUploadForm, ImageKind, UPLOAD_LIFETIME_SECONDS } from '../../identity-verification/images';
import { listIdentityVerifications, requireEnrolmentOfUser } from '../../models/identity-verification/repository';
import { restApiHandler } from '../rest-api-wrapper';
import type { ApiGatewayHandler } from '../types';
import { createIdentityVerificationUploadBody, identityVerificationUploadSchema } from './contract';

const MS_IN_SECOND = 1000;

/**
 * POST /test-takers/v1/me/identity-verification-uploads: the first step of an identity verification. Returns two
 * presigned S3 forms, for the photo of the document and for the selfie: the images never go through this API.
 * Every call is a new upload with its own `uploadId`; nothing is saved in the table.
 * 404 for an enrolment that is not of the caller or is not paid, 409 when the identity is verified or in review
 */
export const createTestTakerMeIdentityVerificationUpload: ApiGatewayHandler = restApiHandler(
  {
    body: createIdentityVerificationUploadBody,
    response: identityVerificationUploadSchema,
    status: 201,
    errors: [404, 409],
  },
  async ({ body: { enrolmentId }, claims }) => {
    const userId = getUserId(claims);
    await requireEnrolmentOfUser(enrolmentId, userId);
    assertCanVerifyIdentity(await listIdentityVerifications(enrolmentId));

    const uploadId = randomUUID();
    const [documentUpload, portraitUpload] = await Promise.all([
      createUploadForm(enrolmentId, uploadId, ImageKind.DOCUMENT),
      createUploadForm(enrolmentId, uploadId, ImageKind.PORTRAIT),
    ]);
    const expiresOn = new Date(Date.now() + UPLOAD_LIFETIME_SECONDS * MS_IN_SECOND).toISOString();
    return {
      uploadId,
      documentUpload,
      portraitUpload,
      expiresOn,
    };
  }
);

if (import.meta.main) {
  /** Needs the table name and VERIFICATION_IMAGES_BUCKET in .env, and an enrolment of this user */
  void runLocally(createTestTakerMeIdentityVerificationUpload, {
    claims: { sub: '<user id>' },
    body: { enrolmentId: '<enrolment id>' },
  });
}
