/**
 * Payment Service
 * API client for /test-takers/v1/me/enrolments/{enrolmentId}/payments endpoint
 *
 * Manages Stripe payment sessions for test taker enrolments.
 * All endpoints require Bearer token authentication.
 */

import { apiRequest } from '../apiClient';
import { PaymentSession, CreatePaymentResponse } from './types/payment.types';
import { PaymentStatus } from './types/shared.types';

export type PaymentRetryAction = 'retry-same-card' | 'different-card';
export type PaymentRecoveryAction = PaymentRetryAction | 'resume-pending';

export interface DeferredPaymentRecoveryResult {
  enrolmentId: string;
  action: PaymentRecoveryAction;
  supported: false;
  title: string;
  message: string;
}

/**
 * Start or resume a Stripe payment session for an unpaid enrolment.
 *
 * POST /test-takers/v1/me/enrolments/{enrolmentId}/payments
 *
 * Reuses the existing Stripe Embedded Checkout session when still open (up to 35 minutes),
 * or creates a new checkout session when the previous session failed or expired.
 * There is no request body.
 * The enrolment stays IN_PROGRESS before and after the payment.
 *
 * @param enrolmentId - The UUID of the enrolment to pay for
 * @returns Payment session with clientSecret and publishableKey for Stripe.js
 * @throws ApiError if validation fails (400), not authenticated (401), enrolment not found (404), or conflict / already paid (409)
 */
export async function createPaymentSession(
  enrolmentId: string
): Promise<PaymentSession | null> {
  const response = await apiRequest<CreatePaymentResponse>(
    `/test-takers/v1/me/enrolments/${enrolmentId}/payments`,
    'POST',
    undefined // No request body required
  );

  return response.data || null;
}

/**
 * Recover a FAILED card payment using an existing enrolment ID.
 * Calls POST /test-takers/v1/me/enrolments/{enrolmentId}/payments to start a new
 * Stripe Embedded Checkout session without creating a new enrolment.
 * Never calls POST /payments for COMPLETED, EXPIRED, PENDING, or other non-FAILED statuses.
 */
export async function retryFailedPayment(
  enrolmentId: string,
  _action: PaymentRetryAction = 'retry-same-card',
  currentPaymentStatus: PaymentStatus | string = PaymentStatus.FAILED
): Promise<PaymentSession | null> {
  if (currentPaymentStatus !== PaymentStatus.FAILED) {
    throw new Error(
      `Payment recovery is only available for failed payments (status: ${currentPaymentStatus}).`
    );
  }

  return createPaymentSession(enrolmentId);
}

/**
 * Isolated boundary for resuming a PENDING payment from the dashboard.
 * Kept disabled because GET /test-takers/v1/me/enrolments does not expose session expiry
 * or clientSecret/publishableKey to validate or resume the original Stripe session.
 * Intentionally does NOT call POST /payments, create an enrolment, or navigate to /book.
 */
export async function resumePendingPayment(
  enrolmentId: string
): Promise<DeferredPaymentRecoveryResult> {
  return {
    enrolmentId,
    action: 'resume-pending',
    supported: false,
    title: 'Unable to resume payment online',
    message:
      'Continuing a pending card payment is not enabled yet while session validity confirmation is finalised. Please do not start another purchase — check your dashboard again shortly.',
  };
}
