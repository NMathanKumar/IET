import { Conflict } from '../helper/http-error';
import {
  type IdentityVerification,
  IdentityVerificationReasonCode as ReasonCode,
  IdentityVerificationStatus as Status,
} from '../models/identity-verification/model';

/** PRD 1.2 and PRD 2.1: the test taker has this many attempts, then a person decides */
export const MAX_ATTEMPTS = 3;

/** What the check of a document and a selfie found, in our own words: no type of Regula leaves its module */
export interface DocumentCheck {
  /** Regula found a document on the image. Its image quality check is not used: a glare fails it */
  isReadable: boolean;
  isExpired: boolean;
  /** No check of the document itself failed */
  isGenuine: boolean;
  /** The face on the document is the face on the selfie. undefined: the faces were not compared */
  faceMatches?: boolean;
  /** How alike the two faces are, 0..100, and 0 when they were not compared. Only saved: Regula decides by it */
  faceMatchSimilarity: number;
  /** Every name that was read from the document: the surname, the given names */
  names: string[];
  /** YYYY-MM-DD */
  dateOfBirth?: string;
  /** `Status.overallStatus` of Regula: saved as it is, not used in the decision */
  overallStatus: number;
  /** The text of the document by the field names of Regula: { 'Document Number': '…' } */
  textFields: Record<string, string>;
}

/** What the decision compares the document with: the test taker as the enrolment has them */
export interface TestTakerProfile {
  givenName: string;
  familyName: string;
  /** YYYY-MM-DD */
  dateOfBirth: string;
}

type Outcome = Pick<IdentityVerification, 'status' | 'reasonCode'>;

const failed = (reasonCode: ReasonCode): Outcome => ({
  status: Status.FAILED,
  reasonCode,
});

const pendingReview = (reasonCode: ReasonCode): Outcome => ({
  status: Status.PENDING_REVIEW,
  reasonCode,
});

/**
 * The result of one attempt: the document is not expired and genuine, and its face is the face on the
 * selfie. Then the name and the date of birth are compared with the profile. A difference replaces nothing: a
 * person decides.
 * `previousAttemptCount` is how many attempts the enrolment already has: the last failed one goes to a person too
 */
export function decideOutcome(check: DocumentCheck, profile: TestTakerProfile, previousAttemptCount: number): Outcome {
  const outcome: Outcome = outcomeOfCheck(check, profile);
  const isLastFailure: boolean = outcome.status === Status.FAILED && previousAttemptCount + 1 >= MAX_ATTEMPTS;
  return isLastFailure ? pendingReview(outcome.reasonCode!) : outcome;
}

/**
 * false for an image without a document and for a document without a name or a date of birth. Such a check is not an attempt
 * (PRD 1.2, BE-03): the test taker takes a better photo
 */
export const isDocumentRead = (check: DocumentCheck): boolean =>
  check.isReadable && check.names.length > 0 && check.dateOfBirth !== undefined;

/** Only for a document that is read, see isDocumentRead */
function outcomeOfCheck(check: DocumentCheck, profile: TestTakerProfile): Outcome {
  if (check.isExpired) {
    return failed(ReasonCode.DOCUMENT_EXPIRED);
  }
  if (!check.isGenuine) {
    return failed(ReasonCode.DOCUMENT_NOT_GENUINE);
  }
  if (check.faceMatches === undefined) {
    return pendingReview(ReasonCode.CHECK_NOT_DONE);
  }
  if (!check.faceMatches) {
    return failed(ReasonCode.FACE_NOT_MATCHED);
  }
  const profileName = `${profile.givenName} ${profile.familyName}`;
  if (!hasEveryNameWord(check.names.join(' '), profileName)) {
    return pendingReview(ReasonCode.NAME_MISMATCH);
  }
  if (check.dateOfBirth !== profile.dateOfBirth) {
    return pendingReview(ReasonCode.DATE_OF_BIRTH_MISMATCH);
  }
  return { status: Status.VERIFIED };
}

/**
 * The words of a name without the case and the diacritics: "Zoë O'Neil-Smith" → zoe, oneil, smith. An apostrophe
 * joins, as in the machine-readable zone of a document; a hyphen splits
 */
function nameWords(name: string): string[] {
  const plain: string = name
    .normalize('NFD')
    .replace(/\p{M}|['’]/gu, '')
    .toLowerCase();
  return plain.split(/[^\p{L}]+/u).filter(Boolean);
}

/** Every word of the profile name is on the document, in any order. The document can have more: a middle name */
function hasEveryNameWord(documentName: string, profileName: string): boolean {
  const documentWords: string[] = nameWords(documentName);
  return nameWords(profileName).every((word) => documentWords.includes(word));
}

/**
 * 409 when the identity of an enrolment can't be verified now: it is verified, or a person is deciding.
 * The check only reads the attempts that are saved: two attempts at the same moment can both pass it
 */
export function assertCanVerifyIdentity(attempts: Pick<IdentityVerification, 'status'>[]): void {
  if (attempts.some(({ status }) => status === Status.VERIFIED)) {
    throw Conflict('The identity is already verified');
  }
  if (attempts.some(({ status }) => status === Status.PENDING_REVIEW)) {
    throw Conflict('The identity verification is in review');
  }
}
