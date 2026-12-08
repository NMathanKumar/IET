import type { EventBridgeEvent } from 'aws-lambda';
import { log, setCorrelationId } from '../helper/logger';
import { saveEnrolmentSnapshot } from '../models/identity-verification/repository';
import { enrolmentChangedEventSchema, PAYMENT_COMPLETED } from './contract';

/**
 * The listener of EnrolmentChanged on the integration bus: saves the test taker of a paid enrolment, for the
 * ownership check and the decision of the identity verification. An enrolment that is not paid is not saved, so
 * its identity can't be verified.
 * The order of the events does not matter much: every event of a paid enrolment has the whole test taker.
 * An event that does not match the contract throws: Lambda tries twice more and then puts the event into the
 * dead-letter queue of this lambda
 */
export async function onEnrolmentChanged(event: EventBridgeEvent<string, unknown>): Promise<void> {
  setCorrelationId(event.id);
  const { payload } = enrolmentChangedEventSchema.parse(event.detail);
  const isPaid: boolean = payload.payment?.status === PAYMENT_COMPLETED;
  log('EnrolmentChanged: ', {
    id: event.id,
    enrolmentId: payload.id,
    isPaid,
  });
  if (isPaid) {
    const { id: userProfileId, ...testTaker } = payload.userProfile;
    await saveEnrolmentSnapshot({
      enrolmentId: payload.id,
      userProfileId,
      ...testTaker,
    });
  }
}
