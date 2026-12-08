import { z } from 'zod';

/**
 * The `detail` of the events this service reads: `{ metadata, payload }`, as in contracts/asyncAPI.yaml.
 * The event it sends has no schema here: the template of its pipe makes it, see infra/parts
 */

/** `detail` of EnrolmentChanged. Not strict: the enrolment service sends much more, this service reads only these */
export const enrolmentChangedEventSchema = z.object({
  payload: z.object({
    id: z.uuid().describe('The id of the enrolment'),
    userProfile: z.object({
      id: z.uuid().describe('The id of the user profile'),
      sub: z.string().min(1).describe('`sub` of the owner in the consumer user pool'),
      givenName: z.string().min(1),
      familyName: z.string().min(1),
      dateOfBirth: z.iso.date(),
    }),
    /** An enrolment without a checkout has no payment: the pipe of the enrolment service sends empty strings */
    payment: z.object({ status: z.string() }).optional(),
  }),
});

/** PaymentStatus of iet-enrolment-ms: the payment is done */
export const PAYMENT_COMPLETED = 'COMPLETED';
