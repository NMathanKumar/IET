/**
 * Payment Service Tests
 * Tests for payment API endpoints
 */

import { apiRequest } from '@services/apiClient';
import {
  createPaymentSession,
  resumePendingPayment,
  retryFailedPayment,
} from '@services/enrolment/payment';
import { PaymentStatus } from '@services/enrolment/types/shared.types';

// Mock apiRequest
jest.mock('@services/apiClient');

describe('Payment Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createPaymentSession', () => {
    const mockEnrolmentId = '550e8400-e29b-41d4-a716-446655440000';
    const mockPaymentSessionResponse = {
      enrolmentId: mockEnrolmentId,
      checkoutSessionId: 'cs_test_abc123xyz',
      clientSecret: 'sk_test_abc123xyz',
      publishableKey: 'pk_test_abc123xyz',
      status: 'PENDING',
    };

    it('should create a payment session for a valid enrolment', async () => {
      (apiRequest as any).mockResolvedValue({
        data: mockPaymentSessionResponse,
        status: 200,
        statusText: 'OK',
      });

      const result = await createPaymentSession(mockEnrolmentId);

      expect(apiRequest).toHaveBeenCalledWith(
        `/test-takers/v1/me/enrolments/${mockEnrolmentId}/payments`,
        'POST',
        undefined
      );
      expect(result).toEqual(mockPaymentSessionResponse);
    });

    it('returns the same open session on repeated calls for an active PENDING checkout', async () => {
      (apiRequest as any).mockResolvedValue({
        data: mockPaymentSessionResponse,
        status: 200,
        statusText: 'OK',
      });

      const first = await createPaymentSession(mockEnrolmentId);
      const second = await createPaymentSession(mockEnrolmentId);

      expect(first).toEqual(mockPaymentSessionResponse);
      expect(second).toEqual(mockPaymentSessionResponse);
      expect(apiRequest).toHaveBeenCalledTimes(2);
    });

    it('returns a new checkout session when backend replaces an expired session', async () => {
      const refreshedSession = {
        ...mockPaymentSessionResponse,
        checkoutSessionId: 'cs_test_new_session',
        clientSecret: 'cs_secret_new_session',
      };
      (apiRequest as any).mockResolvedValueOnce({
        data: refreshedSession,
        status: 200,
        statusText: 'OK',
      });

      const result = await createPaymentSession(mockEnrolmentId);

      expect(result).toEqual(refreshedSession);
      expect(apiRequest).toHaveBeenCalledWith(
        `/test-takers/v1/me/enrolments/${mockEnrolmentId}/payments`,
        'POST',
        undefined
      );
    });

    it('should return null when no data is returned', async () => {
      (apiRequest as any).mockResolvedValue({
        data: null,
        status: 200,
        statusText: 'OK',
      });

      const result = await createPaymentSession(mockEnrolmentId);

      expect(result).toBeNull();
    });

    it('should throw error on 400 Bad Request', async () => {
      (apiRequest as any).mockRejectedValue(new Error('Bad Request'));

      await expect(createPaymentSession(mockEnrolmentId)).rejects.toThrow('Bad Request');
    });

    it('should throw error on 401 Unauthorized', async () => {
      (apiRequest as any).mockRejectedValue(new Error('Unauthorized'));

      await expect(createPaymentSession(mockEnrolmentId)).rejects.toThrow('Unauthorized');
    });

    it('should throw error on 404 Not Found (enrolment not found)', async () => {
      (apiRequest as any).mockRejectedValue(new Error('Not Found'));

      await expect(createPaymentSession(mockEnrolmentId)).rejects.toThrow('Not Found');
    });

    it('should throw error on 409 Conflict (already paid)', async () => {
      (apiRequest as any).mockRejectedValue(new Error('Conflict'));

      await expect(createPaymentSession(mockEnrolmentId)).rejects.toThrow('Conflict');
    });

    it('should handle error with status code in error object', async () => {
      const error = {
        status: 409,
        message: 'The enrolment is already paid',
      };

      (apiRequest as any).mockRejectedValue(error);

      // The rejection is a plain object, not an Error. Jest's rejects.toThrow only matches
      // Error instances (Vitest also matched plain objects), so assert on the same message.
      await expect(createPaymentSession(mockEnrolmentId)).rejects.toMatchObject({
        message: 'The enrolment is already paid',
      });
    });
  });

  describe('payment recovery service (MSP-332)', () => {
    const mockEnrolmentId = '550e8400-e29b-41d4-a716-446655440000';
    const mockRetrySession = {
      enrolmentId: mockEnrolmentId,
      checkoutSessionId: 'cs_retry_xyz',
      clientSecret: 'cs_secret_retry',
      publishableKey: 'pk_test_retry',
      status: 'PENDING',
    };

    it('retryFailedPayment calls POST /payments for the existing enrolment when retrying same card', async () => {
      (apiRequest as any).mockResolvedValue({
        data: mockRetrySession,
        status: 200,
        statusText: 'OK',
      });

      const result = await retryFailedPayment(
        mockEnrolmentId,
        'retry-same-card',
        PaymentStatus.FAILED
      );

      expect(apiRequest).toHaveBeenCalledWith(
        `/test-takers/v1/me/enrolments/${mockEnrolmentId}/payments`,
        'POST',
        undefined
      );
      expect(result).toEqual(mockRetrySession);
    });

    it('retryFailedPayment calls POST /payments for the same enrolment when using a different card', async () => {
      (apiRequest as any).mockResolvedValue({
        data: mockRetrySession,
        status: 200,
        statusText: 'OK',
      });

      const result = await retryFailedPayment(
        mockEnrolmentId,
        'different-card',
        PaymentStatus.FAILED
      );

      expect(apiRequest).toHaveBeenCalledWith(
        `/test-takers/v1/me/enrolments/${mockEnrolmentId}/payments`,
        'POST',
        undefined
      );
      expect(result).toEqual(mockRetrySession);
    });

    it.each([PaymentStatus.COMPLETED, PaymentStatus.EXPIRED, PaymentStatus.PENDING])(
      'retryFailedPayment blocks payment call when payment status is %s',
      async (status) => {
        await expect(
          retryFailedPayment(mockEnrolmentId, 'retry-same-card', status)
        ).rejects.toThrow(/only available for failed payments/i);

        expect(apiRequest).not.toHaveBeenCalled();
      }
    );

    it('resumePendingPayment remains disabled without calling POST /payments', async () => {
      const result = await resumePendingPayment(mockEnrolmentId);

      expect(result).toMatchObject({
        enrolmentId: mockEnrolmentId,
        action: 'resume-pending',
        supported: false,
      });
      expect(apiRequest).not.toHaveBeenCalled();
    });
  });
});
