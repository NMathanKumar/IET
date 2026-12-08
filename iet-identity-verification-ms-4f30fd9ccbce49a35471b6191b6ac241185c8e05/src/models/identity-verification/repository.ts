import { CustomAttributeType, Entity, type EntityItem } from 'electrodb';
import { getEnv } from '../../helper/environment';
import { NotFound } from '../../helper/http-error';
import { client, now, requiredString } from '../dynamodb';
import type {
  DocumentStatus,
  FaceMatchStatus,
  IdentityVerification,
  IdentityVerificationReasonCode,
  IdentityVerificationStatus,
} from './model';

const table: string = getEnv('IDENTITY_VERIFICATIONS_TABLE');

/**
 * Single table: all that this service keeps of an enrolment is in one partition, told apart by the sort key.
 *   pk ENROLMENT#<enrolmentId>, sk SNAPSHOT                → the test taker of a paid enrolment
 *   pk ENROLMENT#<enrolmentId>, sk VERIFICATION#<id>       → one verification
 * The pipe of IdentityVerificationChanged reads the stream of the table and takes only the VERIFICATION# rows:
 * see the infra, IDENTITY_VERIFICATION_PAYLOAD
 */
const ENROLMENT_PK = {
  field: 'pk',
  composite: ['enrolmentId'],
  template: 'ENROLMENT#${enrolmentId}',
  casing: 'none',
} as const;

/**
 * All this service keeps of a paid enrolment: its test taker, for the ownership check and the decision.
 * From EnrolmentChanged
 */
export const enrolmentSnapshot = new Entity(
  {
    model: {
      entity: 'enrolmentSnapshot',
      version: '1',
      service: 'identity-verification',
    },
    attributes: {
      enrolmentId: requiredString,
      userProfileId: requiredString,
      /** `sub` of the owner in the consumer user pool */
      sub: requiredString,
      givenName: requiredString,
      familyName: requiredString,
      /** YYYY-MM-DD */
      dateOfBirth: requiredString,
    },
    indexes: {
      byEnrolment: {
        pk: ENROLMENT_PK,
        sk: {
          field: 'sk',
          composite: [],
          template: 'SNAPSHOT',
          casing: 'none',
        },
      },
    },
  },
  {
    client,
    table,
  }
);

export const identityVerification = new Entity(
  {
    model: {
      entity: 'identityVerification',
      version: '1',
      service: 'identity-verification',
    },
    attributes: {
      id: requiredString,
      enrolmentId: requiredString,
      userProfileId: requiredString,
      status: {
        type: CustomAttributeType<IdentityVerificationStatus>('string'),
        required: true,
      },
      reasonCode: { type: CustomAttributeType<IdentityVerificationReasonCode>('string') },
      documentStatus: {
        type: CustomAttributeType<DocumentStatus>('string'),
        required: true,
      },
      documentOverallStatus: {
        type: 'number',
        required: true,
      },
      /** The names of the fields come from Regula, so the map has no fixed attributes */
      documentFields: {
        type: CustomAttributeType<Record<string, string>>('any'),
        required: true,
      },
      faceMatchStatus: {
        type: CustomAttributeType<FaceMatchStatus>('string'),
        required: true,
      },
      faceMatchSimilarity: {
        type: 'number',
        required: true,
      },
      /** Where the selfie is in S3 */
      portrait: {
        type: 'map',
        required: true,
        properties: {
          s3Bucket: requiredString,
          s3Key: requiredString,
        },
      },
      createdAt: requiredString,
      updatedAt: requiredString,
    },
    indexes: {
      byEnrolment: {
        pk: ENROLMENT_PK,
        sk: {
          field: 'sk',
          composite: ['id'],
          template: 'VERIFICATION#${id}',
          casing: 'none',
        },
      },
    },
  },
  {
    client,
    table,
  }
);

export type EnrolmentSnapshot = EntityItem<typeof enrolmentSnapshot>;

/** put(): a repeated event writes the same row again, and a changed profile replaces the old one */
export async function saveEnrolmentSnapshot(snapshot: EnrolmentSnapshot): Promise<void> {
  await enrolmentSnapshot.put(snapshot).go();
}

/**
 * 404 for an enrolment that is unknown or not paid, and 404 (not 403) for another user's one, so its existence is
 * not told
 */
export async function requireEnrolmentOfUser(enrolmentId: string, userId: string): Promise<EnrolmentSnapshot> {
  const { data } = await enrolmentSnapshot.get({ enrolmentId }).go();
  if (data?.sub !== userId) {
    throw NotFound('Enrolment not found');
  }
  return data;
}

/** Every attempt of an enrolment: at most MAX_ATTEMPTS rows */
export async function listIdentityVerifications(enrolmentId: string): Promise<IdentityVerification[]> {
  const { data } = await identityVerification.query.byEnrolment({ enrolmentId }).go({ pages: 'all' });
  return data;
}

/**
 * create() adds attribute_not_exists on the key, so a new verification never overwrites another.
 * The caller makes the id: the key of the selfie in S3 has it
 */
export async function createIdentityVerification(
  input: Omit<IdentityVerification, 'createdAt' | 'updatedAt'>
): Promise<IdentityVerification> {
  const createdAt: string = now();
  const { data } = await identityVerification
    .create({
      ...input,
      createdAt,
      updatedAt: createdAt,
    })
    .go();
  return data;
}
