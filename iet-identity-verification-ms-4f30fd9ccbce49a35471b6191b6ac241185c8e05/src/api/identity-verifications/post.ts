import { getUserId } from '../../helper/auth';
import { Unprocessable } from '../../helper/http-error';
import { log } from '../../helper/logger';
import { runLocally } from '../../helper/run-locally';
import {
  assertCanVerifyIdentity,
  decideOutcome,
  isDocumentRead,
  MAX_ATTEMPTS,
} from '../../identity-verification/decision';
import { deleteUpload, ImageKind, keepPortraitOnly, readUpload } from '../../identity-verification/images';
import { checkDocument, FACE_MATCH_THRESHOLD } from '../../identity-verification/regula';
import { DocumentStatus, FaceMatchStatus, IdentityVerificationStatus } from '../../models/identity-verification/model';
import {
  createIdentityVerification,
  listIdentityVerifications,
  requireEnrolmentOfUser,
} from '../../models/identity-verification/repository';
import { restApiHandler } from '../rest-api-wrapper';
import type { ApiGatewayHandler } from '../types';
import { createIdentityVerificationBody, verificationStatusSchema } from './contract';

/**
 * POST /test-takers/v1/me/identity-verifications: the second step of an identity verification. Checks the images
 * of one upload: one call of Regula reads the document and compares the selfie with the photo on it. Then
 * `decideOutcome` says how the attempt ended, see src/identity-verification/decision.ts.
 * A check that did not pass is a result, not an error: 201 with FAILED or PENDING_REVIEW and a `reasonCode`.
 * 404 for an enrolment that is not of the caller or is not paid. 409 when the identity is verified or in review,
 * an image is not uploaded or the upload was checked before. 422 when the document could not be read and 502
 * when Regula fails: not an attempt, and a 422 needs a new upload.
 * Every checked upload is a new verification with the id of the upload; the pipe of the table sends it to the
 * integration bus as IdentityVerificationChanged.
 * The selfie stays in S3 and the row keeps the pointer. The image of the document is deleted
 */
export const createTestTakerMeIdentityVerification: ApiGatewayHandler = restApiHandler(
  {
    body: createIdentityVerificationBody,
    response: verificationStatusSchema,
    status: 201,
    errors: [404, 409, 422, 502],
  },
  async ({ body: { enrolmentId, uploadId }, claims }) => {
    const userId = getUserId(claims);
    const testTaker = await requireEnrolmentOfUser(enrolmentId, userId);
    const previousAttempts = await listIdentityVerifications(enrolmentId);
    assertCanVerifyIdentity(previousAttempts);

    const [documentImage, selfieImage] = await Promise.all([
      readUpload(enrolmentId, uploadId, ImageKind.DOCUMENT),
      readUpload(enrolmentId, uploadId, ImageKind.PORTRAIT),
    ]);
    const documentCheck = await checkDocument(documentImage, selfieImage);
    if (!isDocumentRead(documentCheck)) {
      await deleteUpload(enrolmentId, uploadId);
      throw Unprocessable('The document could not be read');
    }
    const { status, reasonCode } = decideOutcome(documentCheck, testTaker, previousAttempts.length);

    const portraitLocation = await keepPortraitOnly(enrolmentId, uploadId);
    const verification = await createIdentityVerification({
      id: uploadId,
      enrolmentId,
      userProfileId: testTaker.userProfileId,
      status,
      reasonCode,
      documentStatus: DocumentStatus.PROCESSED,
      documentOverallStatus: documentCheck.overallStatus,
      documentFields: documentCheck.textFields,
      faceMatchStatus: documentCheck.faceMatches ? FaceMatchStatus.MATCHED : FaceMatchStatus.NOT_MATCHED,
      faceMatchSimilarity: documentCheck.faceMatchSimilarity,
      portrait: portraitLocation,
    });
    log('Identity verification: ', {
      id: uploadId,
      enrolmentId,
      status,
      reasonCode,
    });

    return {
      ...verification,
      portraitS3Bucket: portraitLocation.s3Bucket,
      portraitS3Key: portraitLocation.s3Key,
      matched: status === IdentityVerificationStatus.VERIFIED,
      attemptsRemaining: MAX_ATTEMPTS - previousAttempts.length - 1,
      threshold: FACE_MATCH_THRESHOLD,
    };
  }
);

if (import.meta.main) {
  /**
   * Needs the table name, VERIFICATION_IMAGES_BUCKET and the Regula settings in .env, an enrolment of this user
   * and the id of an upload that has both images
   */
  void runLocally(createTestTakerMeIdentityVerification, {
    claims: { sub: '<user id>' },
    body: {
      enrolmentId: '<enrolment id>',
      uploadId: '<upload id>',
    },
  });
}
