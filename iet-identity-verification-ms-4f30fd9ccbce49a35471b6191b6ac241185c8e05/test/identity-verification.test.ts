import { call, FAILED, logs, NOT_DONE, objects, PASSED, regula, regulaCalls, rows, rowsOf } from './helpers/fake-aws';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { EventBridgeEvent } from 'aws-lambda';
import { createTestTakerMeIdentityVerificationUpload } from '../src/api/identity-verification-uploads/post';
import { createTestTakerMeIdentityVerification } from '../src/api/identity-verifications/post';
import { onEnrolmentChanged } from '../src/events/enrolment-changed';

const ENROLMENT_ID = 'e09011c8-ba71-4eb7-be29-1e8f25fd3809';
const UNPAID_ENROLMENT_ID = '5b9e2d41-73c8-4a0f-9e16-d8a2c4f7b350';
const SUB = 'a1b2c3d4-5678-90ab-cdef-1234567890ab';
const USER_PROFILE_ID = '5b0c8f3e-2d47-4a61-9c1e-7f2a6d9b4e10';
const DOCUMENT: string = Buffer.from('the image of the document').toString('base64');
const PORTRAIT: string = Buffer.from('the selfie').toString('base64');
const UPLOAD_IDS = [
  '7f3c2a10-9b6e-4d21-8a44-0c91e2b7d655',
  '2d0f6c3e-51a7-4c9b-b0e8-3a6d9f1c7e42',
  '9a4b1c7d-3e2f-4a5b-8c6d-0e1f2a3b4c5d',
  'c1d2e3f4-a5b6-4c7d-8e9f-0a1b2c3d4e5f',
];
const [UPLOAD_ID] = UPLOAD_IDS;

/** Puts the two images where the browser uploads them */
function putUploadedImages(uploadId: string): void {
  objects.push(
    {
      Key: `uploads/${ENROLMENT_ID}/${uploadId}/document.jpg`,
      Body: Buffer.from('the image of the document'),
    },
    {
      Key: `uploads/${ENROLMENT_ID}/${uploadId}/portrait.jpg`,
      Body: Buffer.from('the selfie'),
    }
  );
}

const verifyIdentity = (body: object = {}, sub = SUB) =>
  call(createTestTakerMeIdentityVerification, {
    claims: { sub },
    body: {
      enrolmentId: ENROLMENT_ID,
      uploadId: UPLOAD_ID,
      ...body,
    },
  });

const requestUpload = (sub = SUB) =>
  call(createTestTakerMeIdentityVerificationUpload, {
    claims: { sub },
    body: { enrolmentId: ENROLMENT_ID },
  });

const enrolmentChanged = (id: string, paymentStatus: string) =>
  ({
    id: 'event-1',
    detail: {
      metadata: { eventType: 'EnrolmentChanged' },
      payload: {
        id,
        status: 'IN_PROGRESS',
        userProfile: {
          id: USER_PROFILE_ID,
          sub: SUB,
          givenName: 'Ada',
          familyName: 'Lovelace',
          dateOfBirth: '1990-04-12',
          email: 'ada@example.com',
        },
        payment: { status: paymentStatus },
      },
    },
  }) as EventBridgeEvent<string, unknown>;

beforeEach(async () => {
  rows.length = 0;
  /** The enrolments are known as in production: from their EnrolmentChanged */
  await onEnrolmentChanged(enrolmentChanged(ENROLMENT_ID, 'COMPLETED'));
  await onEnrolmentChanged(enrolmentChanged(UNPAID_ENROLMENT_ID, 'PENDING'));
  objects.length = 0;
  UPLOAD_IDS.forEach(putUploadedImages);
  regulaCalls.length = 0;
  logs.length = 0;
  Object.assign(regula, {
    httpStatus: 200,
    portrait: PASSED,
    similarity: 99,
    details: {},
    surname: 'LOVELACE',
  });
});

describe('POST /test-takers/v1/me/identity-verifications', () => {
  it('verifies a good document of the test taker, keeps only the selfie and answers 201', async () => {
    const { status, body } = await verifyIdentity();
    const [row] = rowsOf('VERIFICATION#');
    const s3Key = `portraits/${ENROLMENT_ID}/${UPLOAD_ID}.jpg`;

    assert.equal(status, 201);
    assert.deepEqual(body, {
      id: UPLOAD_ID,
      enrolmentId: ENROLMENT_ID,
      userProfileId: USER_PROFILE_ID,
      status: 'VERIFIED',
      documentStatus: 'PROCESSED',
      /** The overall status of Regula is "failed" on SIT and is not a part of the decision */
      documentOverallStatus: FAILED,
      documentFields: {
        Surname: 'LOVELACE',
        'Given Names': 'ADA MARIA',
        'Date of Birth': '1990-04-12',
        'Document Number': 'X1234567',
      },
      faceMatchStatus: 'MATCHED',
      faceMatchSimilarity: 99,
      portraitS3Bucket: 'verification-images',
      portraitS3Key: s3Key,
      matched: true,
      attemptsRemaining: 2,
      threshold: 75,
      createdAt: body.createdAt,
      updatedAt: body.createdAt,
    });
    /** The pipe takes the rows by this key */
    assert.equal(row.pk, `ENROLMENT#${ENROLMENT_ID}`);
    assert.equal(row.sk, `VERIFICATION#${UPLOAD_ID}`);
    /** The pipe reads `portrait` of the row as a map */
    assert.deepEqual(row.portrait, {
      s3Bucket: 'verification-images',
      s3Key,
    });
    assert.equal(row.status, 'VERIFIED');
    assert.equal('reasonCode' in row, false);
    /** The images of this upload are deleted, the selfie is kept */
    const left: string[] = objects.map(({ Key }) => Key).filter((key) => key.includes(UPLOAD_ID));
    assert.deepEqual(left, [s3Key]);
  });

  it('calls Regula once, as the prototype does, with the threshold', async () => {
    await verifyIdentity();
    assert.equal(regulaCalls.length, 1);
    const [{ url, headers, body }] = regulaCalls;
    assert.equal(url, 'https://regula.test/api/process?logRequest=false');
    assert.equal(headers['User-Agent'], 'value of regula/user-agent');
    assert.deepEqual(body, {
      processParam: {
        scenario: 'FullAuth',
        useFaceApi: true,
        faceApi: { threshold: 75 },
        authParams: { checkLiveness: false },
      },
      List: [{ ImageData: { image: DOCUMENT } }],
      extPortrait: PORTRAIT,
    });
  });

  it('fails an attempt with the reason and counts it: another face, then an expired document', async () => {
    regula.portrait = FAILED;
    const otherFace = await verifyIdentity();
    Object.assign(regula, {
      portrait: PASSED,
      details: { expiry: FAILED },
    });
    const expired = await verifyIdentity({ uploadId: UPLOAD_IDS[1] });

    assert.deepEqual(
      [otherFace, expired].map(({ status, body }) => [status, body.status, body.reasonCode, body.attemptsRemaining]),
      [
        [201, 'FAILED', 'FACE_NOT_MATCHED', 2],
        [201, 'FAILED', 'DOCUMENT_EXPIRED', 1],
      ]
    );
    assert.equal(otherFace.body.matched, false);
    assert.equal(rowsOf('VERIFICATION#').length, 2);
  });

  it('answers 422 for a document that could not be read: no attempt, and the upload is deleted', async () => {
    regula.details = { expiry: NOT_DONE };
    const unreadable = await verifyIdentity();
    assert.equal(unreadable.status, 422);
    assert.deepEqual(rowsOf('VERIFICATION#'), []);
    assert.deepEqual(
      objects.filter(({ Key }) => Key.includes(UPLOAD_ID)),
      []
    );

    regula.details = {};
    const next = await verifyIdentity({ uploadId: UPLOAD_IDS[1] });
    assert.equal(next.body.attemptsRemaining, 2);
  });

  it('takes a document that is read as an attempt when the image quality check failed', async () => {
    regula.details = { imageQA: FAILED };
    const { status, body } = await verifyIdentity();
    assert.deepEqual([status, body.status], [201, 'VERIFIED']);
  });

  it('sends the third failed attempt to a review, and then takes no more attempts', async () => {
    regula.details = { mrz: FAILED };
    const first = await verifyIdentity();
    const second = await verifyIdentity({ uploadId: UPLOAD_IDS[1] });
    const third = await verifyIdentity({ uploadId: UPLOAD_IDS[2] });
    const fourth = await verifyIdentity({ uploadId: UPLOAD_IDS[3] });
    assert.deepEqual(
      [first, second, third, fourth].map(({ status, body }) => [status, body.status, body.reasonCode]),
      [
        [201, 'FAILED', 'DOCUMENT_NOT_GENUINE'],
        [201, 'FAILED', 'DOCUMENT_NOT_GENUINE'],
        [201, 'PENDING_REVIEW', 'DOCUMENT_NOT_GENUINE'],
        [409, undefined, undefined],
      ]
    );
    assert.equal(regulaCalls.length, 3);
    assert.equal((await requestUpload()).status, 409);
  });

  it('sends to a review when the name differs from the profile or the faces were not compared', async () => {
    regula.surname = 'BYRON';
    const otherName = await verifyIdentity();
    assert.equal(otherName.body.status, 'PENDING_REVIEW');
    assert.equal(otherName.body.reasonCode, 'NAME_MISMATCH');

    rows.splice(0, rows.length, ...rowsOf('SNAPSHOT'));
    Object.assign(regula, {
      surname: 'LOVELACE',
      portrait: NOT_DONE,
      similarity: undefined,
    });
    const notCompared = await verifyIdentity({ uploadId: UPLOAD_IDS[1] });
    assert.equal(notCompared.body.status, 'PENDING_REVIEW');
    assert.equal(notCompared.body.reasonCode, 'CHECK_NOT_DONE');
    assert.equal(notCompared.body.faceMatchStatus, 'NOT_MATCHED');
    assert.equal(notCompared.body.faceMatchSimilarity, 0);
  });

  it('answers 409 for a verified identity, an upload without the images and a checked upload', async () => {
    const unknown = await verifyIdentity({ uploadId: 'd68d5a42-05f5-4b3f-a6b3-2a64b7a83cdc' });
    assert.equal(unknown.status, 409);

    regula.portrait = FAILED;
    await verifyIdentity();
    const again = await verifyIdentity();
    assert.deepEqual(again, {
      status: 409,
      body: { message: 'The document image is not uploaded' },
    });

    regula.portrait = PASSED;
    await verifyIdentity({ uploadId: UPLOAD_IDS[1] });
    const verified = await verifyIdentity({ uploadId: UPLOAD_IDS[2] });
    assert.deepEqual(verified, {
      status: 409,
      body: { message: 'The identity is already verified' },
    });
    assert.equal(regulaCalls.length, 2);
  });

  it('answers 404 for an enrolment that is unknown, not paid or of another user, without a call of Regula', async () => {
    const unknown = await verifyIdentity({ enrolmentId: 'd68d5a42-05f5-4b3f-a6b3-2a64b7a83cdc' });
    const unpaid = await verifyIdentity({ enrolmentId: UNPAID_ENROLMENT_ID });
    const foreign = await verifyIdentity({}, 'another-sub');
    assert.equal(unknown.status, 404);
    assert.equal(unpaid.status, 404);
    assert.deepEqual(foreign, {
      status: 404,
      body: { message: 'Enrolment not found' },
    });
    assert.equal(regulaCalls.length, 0);
  });

  it('answers 502, takes no attempt and keeps the upload when Regula answers with an error', async () => {
    regula.httpStatus = 500;
    const { status, body } = await verifyIdentity();
    assert.equal(status, 502);
    assert.deepEqual(body, { message: 'Identity verification failed upstream' });
    assert.equal(rowsOf('VERIFICATION#').length, 0);
    assert.equal(objects.filter(({ Key }) => Key.includes(UPLOAD_ID)).length, 2);
  });

  it('answers 400 for a request that does not match the contract', async () => {
    const answers = await Promise.all([
      verifyIdentity({ enrolmentId: 'not-a-uuid' }),
      verifyIdentity({ uploadId: undefined }),
      verifyIdentity({ sub: SUB }),
    ]);
    assert.deepEqual(
      answers.map(({ status }) => status),
      [400, 400, 400]
    );
    assert.equal(regulaCalls.length, 0);
  });

  it('never logs the images or the name', async () => {
    await verifyIdentity();
    assert.ok(logs.length > 0);
    assert.ok(!logs.some((line) => line.includes(DOCUMENT) || line.includes(PORTRAIT) || /lovelace/i.test(line)));
  });
});

describe('POST /test-takers/v1/me/identity-verification-uploads', () => {
  it('answers 201 with a form for each image of a new upload, and saves nothing', async () => {
    const { status, body } = await requestUpload();
    assert.equal(status, 201);
    assert.match(body.documentUpload.presignedUrl, /^https:\/\/verification-images\./);
    assert.equal(body.documentUpload.fields.key, `uploads/${ENROLMENT_ID}/${body.uploadId}/document.jpg`);
    assert.equal(body.portraitUpload.fields.key, `uploads/${ENROLMENT_ID}/${body.uploadId}/portrait.jpg`);
    assert.equal(body.portraitUpload.fields['Content-Type'], 'image/jpeg');
    assert.ok(Date.parse(body.expiresOn) > Date.now());
    assert.equal(rowsOf('VERIFICATION#').length, 0);

    const next = await requestUpload();
    assert.notEqual(next.body.uploadId, body.uploadId);
  });

  it('answers 404 for an enrolment of another user', async () => {
    const { status } = await requestUpload('another-sub');
    assert.equal(status, 404);
  });
});

describe('onEnrolmentChanged', () => {
  it('saves the test taker of a paid enrolment only, and no other field', () => {
    const snapshots = rowsOf('SNAPSHOT');
    assert.equal(snapshots.length, 1);
    const [{ enrolmentId, userProfileId, sub, givenName, familyName, dateOfBirth, email, status }] = snapshots;
    assert.deepEqual(
      [enrolmentId, userProfileId, sub, givenName, familyName, dateOfBirth],
      [ENROLMENT_ID, USER_PROFILE_ID, SUB, 'Ada', 'Lovelace', '1990-04-12']
    );
    assert.equal(email, undefined);
    assert.equal(status, undefined);
  });

  it('throws for an event that does not match the contract, so it reaches the dead-letter queue', async () => {
    const event = { detail: { payload: { id: ENROLMENT_ID } } } as EventBridgeEvent<string, unknown>;
    await assert.rejects(onEnrolmentChanged(event));
  });
});
