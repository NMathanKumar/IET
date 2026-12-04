import { ApiError } from '@services/apiClient';
import { EnrolmentStatus, PaymentStatus } from '@services/enrolment/types/shared.types';
import {
  buildSupportMailtoHref,
  DUPLICATE_ACCOUNT_CODE,
  findExistingUnpaidEnrolmentForProduct,
  formatDisplayDate,
  formatDisplayTime,
  formatLocalDateDDMMYYYY,
  formatPurchaseLimitMessage,
  formatRemainingDaysLabel,
  getPaymentErrorGuidance,
  getTestWindowStatus,
  isPaymentCompleted,
  isRetryDisabledForError,
  mapPaymentApiError,
  mapStripeLoadError,
  PURCHASE_LIMIT_REACHED_CODE,
  resolveLastAttemptDate,
  resolveSafeExternalTestUrl,
  resolveTestWindowCloseDate,
  SUPPORT_EMAIL,
  toCheckoutProduct,
} from '@utils/paymentErrors';

describe('paymentErrors', () => {
  describe('isPaymentCompleted', () => {
    it('returns true only when payment.status is COMPLETED (even if enrolment is IN_PROGRESS)', () => {
      expect(
        isPaymentCompleted({
          payment: {
            provider: 'STRIPE',
            status: PaymentStatus.COMPLETED,
            amount: 89,
            currency: 'AUD',
          },
        })
      ).toBe(true);
    });

    it('returns true for a zero-total COMPLETED payment (100% Promotion Code discount)', () => {
      expect(
        isPaymentCompleted({
          payment: {
            provider: 'STRIPE',
            status: PaymentStatus.COMPLETED,
            amount: 0,
            currency: 'AUD',
          },
        })
      ).toBe(true);
    });

    it.each([
      ['missing payment', undefined],
      ['PENDING', { provider: 'STRIPE' as const, status: PaymentStatus.PENDING, amount: 89, currency: 'AUD' }],
      ['FAILED', { provider: 'STRIPE' as const, status: PaymentStatus.FAILED, amount: 89, currency: 'AUD' }],
      ['EXPIRED', { provider: 'STRIPE' as const, status: PaymentStatus.EXPIRED, amount: 89, currency: 'AUD' }],
    ])('returns false when payment is %s', (_label, payment) => {
      expect(isPaymentCompleted({ payment })).toBe(false);
    });

    it('does not treat CONFIRMED or COMPLETED enrolment without completed payment as paid', () => {
      const confirmedWithoutPayment = {
        status: EnrolmentStatus.CONFIRMED,
        payment: undefined,
      };
      const completedWithoutCompletedPayment = {
        status: EnrolmentStatus.COMPLETED,
        payment: {
          provider: 'STRIPE' as const,
          status: PaymentStatus.PENDING,
          amount: 89,
          currency: 'AUD',
        },
      };

      expect(isPaymentCompleted(confirmedWithoutPayment)).toBe(false);
      expect(isPaymentCompleted(completedWithoutCompletedPayment)).toBe(false);
    });
  });

  describe('formatLocalDateDDMMYYYY', () => {
    it('formats ISO date strings as DD/MM/YYYY in local timezone', () => {
      const target = new Date(2026, 11, 27, 15, 30, 0); // 27 Dec 2026 local
      expect(formatLocalDateDDMMYYYY(target.toISOString())).toBe('27/12/2026');

      const singleDigit = new Date(2026, 0, 5, 9, 0, 0); // 05 Jan 2026 local
      expect(formatLocalDateDDMMYYYY(singleDigit.toISOString())).toBe('05/01/2026');
    });

    it('returns null for missing or invalid date strings', () => {
      expect(formatLocalDateDDMMYYYY(undefined)).toBeNull();
      expect(formatLocalDateDDMMYYYY('not-a-date')).toBeNull();
    });
  });

  describe('formatPurchaseLimitMessage', () => {
    it('replaces {nextEligibleAt} placeholder with DD/MM/YYYY local date', () => {
      const target = new Date(2026, 6, 4, 12, 0, 0); // 04/07/2026 local
      const result = formatPurchaseLimitMessage(
        "You've reached the limit of 5 test purchases within 30 days. You can purchase another test from {nextEligibleAt}.",
        target.toISOString()
      );
      expect(result).toBe(
        "You've reached the limit of 5 test purchases within 30 days. You can purchase another test from 04/07/2026."
      );
    });

    it('falls back cleanly when nextEligibleAt is invalid', () => {
      const result = formatPurchaseLimitMessage(
        "You've reached the limit of 5 test purchases within 30 days. You can purchase another test from {nextEligibleAt}.",
        'invalid'
      );
      expect(result).not.toContain('{nextEligibleAt}');
      expect(result).toMatch(/5 test purchases within 30 days/i);
    });

    it('handles messages without placeholders and missing raw messages', () => {
      const target = new Date(2026, 4, 20, 12, 0, 0); // 20/05/2026
      expect(formatPurchaseLimitMessage('Purchase limit reached.', target.toISOString())).toBe(
        'Purchase limit reached. You can purchase another test from 20/05/2026.'
      );
      expect(formatPurchaseLimitMessage('Purchase limit reached.', undefined)).toBe(
        'Purchase limit reached.'
      );
      expect(formatPurchaseLimitMessage(undefined, target.toISOString())).toMatch(/20\/05\/2026/);
      expect(formatPurchaseLimitMessage(undefined, undefined)).toMatch(/please try again later/i);
    });
  });

  describe('mapPaymentApiError', () => {
    it('preserves 409 PURCHASE_LIMIT_REACHED title, message, and local DD/MM/YYYY date', () => {
      const target = new Date(2026, 2, 9, 10, 0, 0); // 09/03/2026 local
      const err = new ApiError(
        409,
        'Conflict',
        "You've reached the limit of 5 test purchases within 30 days. You can purchase another test from {nextEligibleAt}.",
        {
          title: 'Test purchase limit reached',
          code: PURCHASE_LIMIT_REACHED_CODE,
          nextEligibleAt: target.toISOString(),
        }
      );

      const mapped = mapPaymentApiError(err);
      expect(mapped.kind).toBe('purchase-limit');
      expect(mapped.title).toBe('Test purchase limit reached');
      expect(mapped.nextEligibleDateLabel).toBe('09/03/2026');
      expect(mapped.message).toContain('09/03/2026');
      expect(mapped.message).not.toContain('{nextEligibleAt}');
      expect(mapped.canStartNewPurchase).toBe(false);
    });

    it('maps already-paid 409 conflict without allowing new purchase', () => {
      const err = new ApiError(409, 'Conflict', 'The enrolment is already paid', {
        message: 'The enrolment is already paid',
      });

      const mapped = mapPaymentApiError(err);
      expect(mapped.kind).toBe('already-paid');
      expect(mapped.title).toMatch(/already completed/i);
      expect(mapped.message).toMatch(/already been paid/i);
      expect(mapped.canStartNewPurchase).toBe(false);

      const trailingPeriod = mapPaymentApiError({
        status: 409,
        message: '  The enrolment is already paid. ',
      });
      expect(trailingPeriod.kind).toBe('already-paid');
    });

    it('does not misclassify unrelated un-coded 409 errors as already-paid', () => {
      const concurrentErr = new ApiError(409, 'Conflict', 'Concurrent state transition conflict');
      const genericConflict = { status: 409, message: 'Resource conflict' };

      for (const err of [concurrentErr, genericConflict]) {
        const mapped = mapPaymentApiError(err);
        expect(mapped.kind).toBe('unknown');
        expect(mapped.title).toBe('Unable to complete purchase');
        expect(mapped.message).not.toMatch(/already been paid/i);
        expect(mapped.message).toContain(SUPPORT_EMAIL);
        expect(mapped.canStartNewPurchase).toBe(false);
      }
    });

    it.each([
      ['409 DUPLICATE_ACCOUNT', new ApiError(409, 'Conflict', 'DynamoDB primary exists', { code: DUPLICATE_ACCOUNT_CODE })],
      ['403 DUPLICATE_ACCOUNT', new ApiError(403, 'Forbidden', 'Secondary profile sub-123 blocked', { code: DUPLICATE_ACCOUNT_CODE })],
      ['plain DUPLICATE_ACCOUNT', { code: DUPLICATE_ACCOUNT_CODE, message: 'Raw internal detail' }],
    ])('maps %s to duplicate-account without misclassifying as already-paid or leaking internals', (_label, err) => {
      const mapped = mapPaymentApiError(err);
      expect(mapped.kind).toBe('duplicate-account');
      expect(mapped.title).toBe('Purchase unavailable on this account');
      expect(mapped.message).toContain(SUPPORT_EMAIL);
      expect(mapped.message).not.toMatch(/dynamodb|sub-123|raw internal|already been paid/i);
      expect(mapped.canStartNewPurchase).toBe(false);
    });

    it('does not treat coded 409 errors outside PURCHASE_LIMIT_REACHED as already-paid', () => {
      const err = new ApiError(409, 'Conflict', 'Account restricted in region', {
        code: 'ACCOUNT_RESTRICTED',
      });

      const mapped = mapPaymentApiError(err);
      expect(mapped.kind).toBe('unknown');
      expect(mapped.title).toBe('Unable to complete purchase');
      expect(mapped.message).not.toMatch(/already been paid/i);
      expect(mapped.message).toContain(SUPPORT_EMAIL);
      expect(mapped.canStartNewPurchase).toBe(false);
    });

    it('does not classify generic 403 without DUPLICATE_ACCOUNT as duplicate-account or purchase restriction', () => {
      const err = new ApiError(403, 'Forbidden', 'WAF ACL rule blocked caller');

      const mapped = mapPaymentApiError(err);
      expect(mapped.kind).toBe('unknown');
      expect(mapped.title).toBe('Unable to complete payment');
      expect(mapped.message).not.toMatch(/waf acl|duplicate|already been paid|not permitted/i);
      expect(mapped.canStartNewPurchase).toBe(false);
    });

    it('sanitizes 5xx, network, and raw technical errors', () => {
      const serverErr = new ApiError(500, 'Internal Server Error', 'DynamoDB timeout arn:aws:xyz');
      const netErr = new ApiError(0, 'Network Error', 'Failed to fetch https://internal');
      const rawErr = new Error('Unexpected SQL syntax near SELECT *');

      for (const candidate of [serverErr, netErr, rawErr]) {
        const mapped = mapPaymentApiError(candidate);
        expect(mapped.message).not.toMatch(/dynamodb|arn:aws|https:\/\/internal|sql/i);
        expect(mapped.canStartNewPurchase).toBe(false);
      }
    });

    it('maps 401 unauthorized cleanly', () => {
      const err = new ApiError(401, 'Unauthorized', 'Invalid JWT token');
      const mapped = mapPaymentApiError(err);
      expect(mapped.kind).toBe('unauthorized');
      expect(mapped.message).not.toContain('JWT');
    });

    it('maps 429 rate-limit responses safely without exposing raw provider error codes', () => {
      const err = new ApiError(429, 'Too Many Requests', 'stripe_rate_limit_exceeded: card_velocity', {
        code: 'RATE_LIMIT_EXCEEDED',
      });

      const mapped = mapPaymentApiError(err);
      expect(mapped.kind).toBe('rate-limit');
      expect(mapped.title).toMatch(/too many payment attempts/i);
      expect(mapped.message).toMatch(/wait a moment/i);
      expect(mapped.message).not.toMatch(/stripe_rate_limit|card_velocity/i);
      expect(mapped.canStartNewPurchase).toBe(false);
    });

    it('maps 404, 400/422, plain error objects, and non-object errors cleanly', () => {
      expect(mapPaymentApiError(new ApiError(404, 'Not Found', 'missing')).kind).toBe('not-found');
      expect(mapPaymentApiError(new ApiError(400, 'Bad Request', 'invalid')).kind).toBe('validation');
      expect(mapPaymentApiError(new ApiError(422, 'Unprocessable', 'invalid json')).kind).toBe(
        'validation'
      );

      const plainLimitErr = mapPaymentApiError({
        status: 409,
        details: {
          code: PURCHASE_LIMIT_REACHED_CODE,
          title: 'Limit hit',
          nextEligibleAt: new Date(2026, 7, 1, 10, 0, 0).toISOString(),
        },
        message: 'Limit hit until {nextEligibleAt}.',
      });
      expect(plainLimitErr.kind).toBe('purchase-limit');
      expect(plainLimitErr.title).toBe('Limit hit');
      expect(plainLimitErr.nextEligibleDateLabel).toBe('01/08/2026');

      const directFieldsErr = mapPaymentApiError({
        status: 409,
        code: PURCHASE_LIMIT_REACHED_CODE,
        title: 'Custom direct title',
        nextEligibleAt: new Date(2026, 8, 2, 10, 0, 0).toISOString(),
      });
      expect(directFieldsErr.kind).toBe('purchase-limit');
      expect(directFieldsErr.nextEligibleDateLabel).toBe('02/09/2026');

      const whitespaceAndStatuslessLimit = mapPaymentApiError({
        code: PURCHASE_LIMIT_REACHED_CODE,
        title: '   ',
        message: 'Next eligible date: {nextEligibleAt}',
        nextEligibleAt: new Date(2026, 9, 3, 10, 0, 0).toISOString(),
      });
      expect(whitespaceAndStatuslessLimit).toEqual({
        kind: 'purchase-limit',
        title: 'Test purchase limit reached',
        message: 'Next eligible date: 03/10/2026',
        nextEligibleDateLabel: '03/10/2026',
        canStartNewPurchase: false,
      });

      expect(mapPaymentApiError('primitive error').kind).toBe('unknown');
      expect(mapPaymentApiError(null).kind).toBe('unknown');
    });
  });

  describe('mapStripeLoadError', () => {
    it('returns sanitized stripe-load UI error', () => {
      const mapped = mapStripeLoadError();
      expect(mapped.kind).toBe('stripe-load');
      expect(mapped.title).toBe('Failed to load checkout');
      expect(mapped.message).toMatch(/could not load the secure payment form/i);
    });
  });

  describe('resolveLastAttemptDate', () => {
    it('prefers payment.receivedOn over payment.createdOn and enrolmentDateTime', () => {
      const resolved = resolveLastAttemptDate(
        {
          receivedOn: '2026-11-27T12:00:00Z',
          createdOn: '2026-11-26T12:00:00Z',
        },
        '2026-11-25T12:00:00Z'
      );

      expect(resolved?.toISOString()).toBe('2026-11-27T12:00:00.000Z');
    });

    it('falls back to payment.createdOn and then enrolmentDateTime', () => {
      expect(
        resolveLastAttemptDate({ createdOn: '2026-11-26T12:00:00Z' }, '2026-11-25T12:00:00Z')?.toISOString()
      ).toBe('2026-11-26T12:00:00.000Z');
      expect(resolveLastAttemptDate(undefined, '2026-11-25T12:00:00Z')?.toISOString()).toBe(
        '2026-11-25T12:00:00.000Z'
      );
      expect(resolveLastAttemptDate({ receivedOn: 'invalid' }, 'invalid')).toBeNull();
    });
  });

  describe('resolveTestWindowCloseDate', () => {
    it('returns the authoritative close date only when testWindow.closesOn is valid and never invents one', () => {
      expect(resolveTestWindowCloseDate('2026-12-10T00:00:00.000Z')?.toISOString()).toBe(
        '2026-12-10T00:00:00.000Z'
      );
      expect(resolveTestWindowCloseDate(undefined)).toBeNull();
      expect(resolveTestWindowCloseDate(null)).toBeNull();
      expect(resolveTestWindowCloseDate('')).toBeNull();
      expect(resolveTestWindowCloseDate('not-a-date')).toBeNull();
    });
  });

  describe('getTestWindowStatus & formatRemainingDaysLabel', () => {
    const opensOn = '2026-11-01T10:00:00.000Z';
    const closesOn = '2026-11-22T10:00:00.000Z';

    it('treats omitted testWindow on IN_PROGRESS enrolment as not yet opened without inventing an expiry', () => {
      expect(
        getTestWindowStatus(undefined, EnrolmentStatus.IN_PROGRESS, new Date('2026-11-27T10:00:00.000Z'))
      ).toEqual({
        closeDate: null,
        daysLeft: 0,
        isOpened: false,
        isExpired: false,
        hasInvalidOrMissingExpiry: false,
      });
    });

    it('opens the 21-day window for paid IN_PROGRESS enrolments once backend provides testWindow (MSP-2774)', () => {
      expect(
        getTestWindowStatus(
          { opensOn, closesOn },
          EnrolmentStatus.IN_PROGRESS,
          new Date('2026-11-01T10:00:00.000Z')
        )
      ).toEqual({
        closeDate: new Date(closesOn),
        daysLeft: 21,
        isOpened: true,
        isExpired: false,
        hasInvalidOrMissingExpiry: false,
      });

      expect(
        getTestWindowStatus(
          { opensOn, closesOn: undefined as unknown as string },
          EnrolmentStatus.IN_PROGRESS,
          new Date('2026-11-02T10:00:00.000Z')
        )
      ).toEqual({
        closeDate: null,
        daysLeft: 0,
        isOpened: false,
        isExpired: false,
        hasInvalidOrMissingExpiry: true,
      });
    });

    it('computes 21 days left from backend testWindow and decrements deterministically across logins', () => {
      expect(
        getTestWindowStatus(
          { opensOn, closesOn },
          EnrolmentStatus.CONFIRMED,
          new Date('2026-11-01T10:00:00.000Z')
        )
      ).toEqual({
        closeDate: new Date(closesOn),
        daysLeft: 21,
        isOpened: true,
        isExpired: false,
        hasInvalidOrMissingExpiry: false,
      });

      expect(
        getTestWindowStatus(
          { opensOn, closesOn },
          EnrolmentStatus.CONFIRMED,
          new Date('2026-11-02T10:00:00.000Z')
        ).daysLeft
      ).toBe(20);
      expect(
        getTestWindowStatus(
          { opensOn, closesOn },
          EnrolmentStatus.CONFIRMED,
          new Date('2026-11-06T10:00:00.000Z')
        ).daysLeft
      ).toBe(16);
      expect(
        getTestWindowStatus(
          { opensOn, closesOn },
          EnrolmentStatus.CONFIRMED,
          new Date('2026-11-11T10:00:00.000Z')
        ).daysLeft
      ).toBe(11);
    });

    it('treats same-day active window as 0 days left and exact deadline / past dates as expired with 0 days left (never negative)', () => {
      expect(
        getTestWindowStatus(
          { opensOn, closesOn },
          EnrolmentStatus.CONFIRMED,
          new Date('2026-11-21T10:00:00.000Z')
        )
      ).toEqual({
        closeDate: new Date(closesOn),
        daysLeft: 1,
        isOpened: true,
        isExpired: false,
        hasInvalidOrMissingExpiry: false,
      });

      expect(
        getTestWindowStatus(
          { opensOn, closesOn },
          EnrolmentStatus.CONFIRMED,
          new Date('2026-11-22T09:59:59.999Z')
        )
      ).toEqual({
        closeDate: new Date(closesOn),
        daysLeft: 0,
        isOpened: true,
        isExpired: false,
        hasInvalidOrMissingExpiry: false,
      });

      expect(
        getTestWindowStatus({ opensOn, closesOn }, EnrolmentStatus.CONFIRMED, new Date(closesOn))
      ).toEqual({
        closeDate: new Date(closesOn),
        daysLeft: 0,
        isOpened: true,
        isExpired: true,
        hasInvalidOrMissingExpiry: false,
      });

      expect(
        getTestWindowStatus(
          { opensOn, closesOn },
          EnrolmentStatus.CONFIRMED,
          new Date('2026-11-25T10:00:00.000Z')
        )
      ).toEqual({
        closeDate: new Date(closesOn),
        daysLeft: 0,
        isOpened: true,
        isExpired: true,
        hasInvalidOrMissingExpiry: false,
      });
    });

    it('gives two tests with the same local calendar expiry date the same daysLeft regardless of expiry time while preserving exact expiry timestamps', () => {
      const currentLocal = new Date(2026, 11, 4, 14, 21, 0);
      const testAOpen = new Date(2026, 11, 3, 14, 0, 0).toISOString();
      const testAClose = new Date(2026, 11, 24, 14, 0, 0).toISOString();
      const testBOpen = new Date(2026, 11, 3, 22, 6, 0).toISOString();
      const testBClose = new Date(2026, 11, 24, 22, 6, 0).toISOString();

      const statusA = getTestWindowStatus(
        { opensOn: testAOpen, closesOn: testAClose },
        EnrolmentStatus.IN_PROGRESS,
        currentLocal
      );
      const statusB = getTestWindowStatus(
        { opensOn: testBOpen, closesOn: testBClose },
        EnrolmentStatus.IN_PROGRESS,
        currentLocal
      );

      expect(statusA.daysLeft).toBe(20);
      expect(statusB.daysLeft).toBe(20);
      expect(statusA.isExpired).toBe(false);
      expect(statusB.isExpired).toBe(false);

      // At Test A's exact expiry timestamp on 24 Dec, Test A expires while Test B remains active today (0 days left)
      const atTestAExpiry = new Date(2026, 11, 24, 14, 0, 0);
      expect(
        getTestWindowStatus(
          { opensOn: testAOpen, closesOn: testAClose },
          EnrolmentStatus.IN_PROGRESS,
          atTestAExpiry
        )
      ).toMatchObject({ isExpired: true, daysLeft: 0 });
      expect(
        getTestWindowStatus(
          { opensOn: testBOpen, closesOn: testBClose },
          EnrolmentStatus.IN_PROGRESS,
          atTestAExpiry
        )
      ).toMatchObject({ isExpired: false, daysLeft: 0 });
    });

    it('flags invalid testWindow timestamps or CONFIRMED missing testWindow without inventing a date', () => {
      expect(
        getTestWindowStatus(
          { opensOn, closesOn: 'invalid-date' },
          EnrolmentStatus.IN_PROGRESS,
          new Date('2026-11-05T10:00:00.000Z')
        )
      ).toEqual({
        closeDate: null,
        daysLeft: 0,
        isOpened: false,
        isExpired: false,
        hasInvalidOrMissingExpiry: true,
      });

      expect(
        getTestWindowStatus(
          { opensOn: 'not-a-date', closesOn },
          EnrolmentStatus.CONFIRMED,
          new Date('2026-11-05T10:00:00.000Z')
        )
      ).toEqual({
        closeDate: null,
        daysLeft: 0,
        isOpened: false,
        isExpired: false,
        hasInvalidOrMissingExpiry: true,
      });

      expect(
        getTestWindowStatus(undefined, EnrolmentStatus.CONFIRMED, new Date('2026-11-05T10:00:00.000Z'))
      ).toEqual({
        closeDate: null,
        daysLeft: 0,
        isOpened: false,
        isExpired: false,
        hasInvalidOrMissingExpiry: true,
      });
    });

    it('formats singular/plural remaining days cleanly and clamps negatives', () => {
      expect(formatRemainingDaysLabel(1)).toBe('1 day left');
      expect(formatRemainingDaysLabel(2)).toBe('2 days left');
      expect(formatRemainingDaysLabel(21)).toBe('21 days left');
      expect(formatRemainingDaysLabel(0)).toBe('0 days left');
      expect(formatRemainingDaysLabel(-5)).toBe('0 days left');
    });

    it('formats valid display dates in the user local timezone without forcing UTC and rejects invalid ones safely', () => {
      const toLocaleSpy = jest.spyOn(Date.prototype, 'toLocaleDateString');
      const lateUtc = '2026-12-24T23:59:59.999Z';
      const expectedLocalLate = new Date(lateUtc).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      toLocaleSpy.mockClear();

      expect(formatDisplayDate('2026-11-01T10:00:00.000Z')).toMatch(/1 Nov 2026/i);
      expect(formatDisplayDate('2026-12-24T06:00:00.000Z')).toBe(
        new Date('2026-12-24T06:00:00.000Z').toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      );
      expect(formatDisplayDate(lateUtc)).toBe(expectedLocalLate);
      expect(toLocaleSpy).toHaveBeenCalledWith('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      toLocaleSpy.mockRestore();

      expect(formatDisplayDate(new Date('invalid'))).toBeNull();
      expect(formatDisplayDate('not-a-date')).toBeNull();
      expect(formatDisplayDate(null)).toBeNull();
    });

    it('formats valid display times in the user local timezone and rejects invalid ones safely', () => {
      const sampleIso = '2026-12-24T08:30:04.846Z';
      const expectedLocalTime = new Date(sampleIso).toLocaleTimeString('en-GB', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });

      expect(formatDisplayTime(sampleIso)).toBe(expectedLocalTime);
      expect(formatDisplayTime(new Date(sampleIso))).toBe(expectedLocalTime);
      expect(formatDisplayTime(new Date('invalid'))).toBeNull();
      expect(formatDisplayTime('not-a-date')).toBeNull();
      expect(formatDisplayTime(null)).toBeNull();
    });

    it('uses authoritative closesOn across late-UTC boundaries and flags missing closesOn without inventing a date', () => {
      const opensAtLateUtc = '2026-12-03T23:30:00.000Z';
      const closesAtLateUtc = '2026-12-24T23:30:00.000Z';

      const explicitStatus = getTestWindowStatus(
        { opensOn: opensAtLateUtc, closesOn: closesAtLateUtc },
        EnrolmentStatus.IN_PROGRESS,
        new Date('2026-12-03T23:30:00.000Z')
      );
      expect(explicitStatus.daysLeft).toBe(21);
      expect(explicitStatus.closeDate).toEqual(new Date(closesAtLateUtc));
      expect(formatDisplayDate(explicitStatus.closeDate)).toBe(
        new Date(closesAtLateUtc).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
      );

      const missingClosesOnStatus = getTestWindowStatus(
        { opensOn: opensAtLateUtc, closesOn: undefined as unknown as string },
        EnrolmentStatus.IN_PROGRESS,
        new Date('2026-12-24T23:29:59.999Z')
      );
      expect(missingClosesOnStatus).toEqual({
        closeDate: null,
        daysLeft: 0,
        isOpened: false,
        isExpired: false,
        hasInvalidOrMissingExpiry: true,
      });
    });
  });

  describe('buildSupportMailtoHref', () => {
    it('builds support mailto href with payment reference', () => {
      expect(buildSupportMailtoHref('enrol-123')).toContain(`mailto:${SUPPORT_EMAIL}?subject=`);
      expect(buildSupportMailtoHref('enrol-123')).toContain('enrol-123');
      expect(buildSupportMailtoHref()).toBe(`mailto:${SUPPORT_EMAIL}`);
    });
  });

  describe('toCheckoutProduct', () => {
    it('returns full Product unchanged when fees array is already present', () => {
      const fullProduct = {
        id: 'prod-1',
        name: 'HST',
        description: 'Academic test',
        status: 'ACTIVE' as const,
        fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }],
      };

      expect(toCheckoutProduct(fullProduct)).toBe(fullProduct);
    });

    it('normalizes ProductSnapshot from an enrolment into Product shape', () => {
      const snapshot = {
        id: 'prod-snap',
        name: 'HST',
        fee: { country: 'IND', currency: 'INR', basePrice: 4500 },
      };

      expect(toCheckoutProduct(snapshot)).toEqual({
        id: 'prod-snap',
        name: 'HST',
        description: '',
        status: 'ACTIVE',
        fees: [{ country: 'IND', currency: 'INR', basePrice: 4500 }],
      });
    });

    it('falls back safely when product snapshot is missing', () => {
      expect(toCheckoutProduct(undefined, { amount: 95, currency: 'USD' })).toEqual({
        id: '',
        name: 'IDP English Test',
        description: '',
        status: 'ACTIVE',
        fees: [{ country: 'AUS', currency: 'USD', basePrice: 95 }],
      });
    });

    it('preserves zero amount when converting a 100%-discounted payment snapshot', () => {
      expect(toCheckoutProduct(undefined, { amount: 0, currency: 'AUD' })).toEqual({
        id: '',
        name: 'IDP English Test',
        description: '',
        status: 'ACTIVE',
        fees: [{ country: 'AUS', currency: 'AUD', basePrice: 0 }],
      });
    });
  });

  describe('findExistingUnpaidEnrolmentForProduct', () => {
    const baseEnrolment = (id: string, productId: string, status?: PaymentStatus, amount = 89) =>
      ({
        id,
        userProfileId: 'profile-1',
        userProfile: {
          id: 'profile-1',
          sub: 'sub-1',
          givenName: 'Jane',
          familyName: 'Doe',
          email: 'jane@example.com',
          dateOfBirth: '1990-01-01',
        },
        product: {
          id: productId,
          name: 'IDP English Test',
          fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
        },
        status: EnrolmentStatus.IN_PROGRESS,
        enrolmentDateTime: '2026-11-10T10:00:00.000Z',
        createdOn: '2026-11-10T10:00:00.000Z',
        modifiedOn: '2026-11-10T10:00:00.000Z',
        createdBy: 'system',
        modifiedBy: 'system',
        payment: status
          ? {
              provider: 'STRIPE' as const,
              status,
              amount,
              currency: 'AUD',
            }
          : undefined,
      });

    it.each([
      PaymentStatus.PENDING,
      PaymentStatus.FAILED,
      PaymentStatus.EXPIRED,
      undefined,
    ])('matches unpaid enrolment with status %s and same product.id', (status) => {
      const enrolments = [
        baseEnrolment('enrol-paid', 'prod-1', PaymentStatus.COMPLETED),
        baseEnrolment('enrol-other-prod', 'prod-2', PaymentStatus.PENDING),
        baseEnrolment('enrol-target', 'prod-1', status),
      ];

      expect(findExistingUnpaidEnrolmentForProduct(enrolments, 'prod-1')?.id).toBe('enrol-target');
    });

    it('ignores COMPLETED payments including $0 promotion-code checkouts', () => {
      const enrolments = [
        baseEnrolment('enrol-zero', 'prod-1', PaymentStatus.COMPLETED, 0),
        baseEnrolment('enrol-paid', 'prod-1', PaymentStatus.COMPLETED, 89),
      ];

      expect(findExistingUnpaidEnrolmentForProduct(enrolments, 'prod-1')).toBeNull();
    });

    it('selects deterministically independent of GET /enrolments array order using API timestamps and status rank', () => {
      const olderExpiredWithLateWebhook = {
        ...baseEnrolment('enrol-older-expired', 'prod-1', PaymentStatus.EXPIRED),
        enrolmentDateTime: '2026-11-01T10:00:00.000Z',
        createdOn: '2026-11-01T10:00:00.000Z',
        modifiedOn: '2026-11-20T10:35:00.000Z',
        payment: {
          provider: 'STRIPE' as const,
          status: PaymentStatus.EXPIRED,
          amount: 89,
          currency: 'AUD',
          createdOn: '2026-11-01T10:00:00.000Z',
          receivedOn: '2026-11-20T10:35:00.000Z',
        },
      };
      const newerPending = {
        ...baseEnrolment('enrol-newer-pending', 'prod-1', PaymentStatus.PENDING),
        enrolmentDateTime: '2026-11-15T10:00:00.000Z',
        createdOn: '2026-11-15T10:00:00.000Z',
        modifiedOn: '2026-11-15T10:00:00.000Z',
        payment: {
          provider: 'STRIPE' as const,
          status: PaymentStatus.PENDING,
          amount: 89,
          currency: 'AUD',
          createdOn: '2026-11-15T10:00:00.000Z',
        },
      };
      const olderFailedWithLaterPaymentAttempt = {
        ...baseEnrolment('enrol-retried-latest', 'prod-1', PaymentStatus.FAILED),
        enrolmentDateTime: '2026-11-05T10:00:00.000Z',
        createdOn: '2026-11-05T10:00:00.000Z',
        modifiedOn: '2026-11-18T12:00:00.000Z',
        payment: {
          provider: 'STRIPE' as const,
          status: PaymentStatus.FAILED,
          amount: 89,
          currency: 'AUD',
          createdOn: '2026-11-18T12:00:00.000Z',
        },
      };

      expect(
        findExistingUnpaidEnrolmentForProduct(
          [olderExpiredWithLateWebhook, newerPending],
          'prod-1'
        )?.id
      ).toBe('enrol-newer-pending');
      expect(
        findExistingUnpaidEnrolmentForProduct(
          [newerPending, olderExpiredWithLateWebhook],
          'prod-1'
        )?.id
      ).toBe('enrol-newer-pending');

      expect(
        findExistingUnpaidEnrolmentForProduct(
          [newerPending, olderFailedWithLaterPaymentAttempt],
          'prod-1'
        )?.id
      ).toBe('enrol-retried-latest');

      // Equal timestamps tie-break deterministically by status rank (PENDING > FAILED > EXPIRED)
      const sameTimeExpired = baseEnrolment('enrol-z', 'prod-1', PaymentStatus.EXPIRED);
      const sameTimePending = baseEnrolment('enrol-a', 'prod-1', PaymentStatus.PENDING);
      expect(
        findExistingUnpaidEnrolmentForProduct([sameTimeExpired, sameTimePending], 'prod-1')?.id
      ).toBe('enrol-a');

      // Omitted productId searches across products; equal initiation+status tie-break by modifiedOn/receivedOn then id
      const crossProductEarlierMod = {
        ...baseEnrolment('enrol-b', 'prod-2', PaymentStatus.FAILED),
        modifiedOn: '2026-11-11T09:00:00.000Z',
      };
      const crossProductLaterMod = {
        ...baseEnrolment('enrol-c', 'prod-1', PaymentStatus.FAILED),
        modifiedOn: '2026-11-12T09:00:00.000Z',
      };
      expect(
        findExistingUnpaidEnrolmentForProduct([crossProductEarlierMod, crossProductLaterMod])?.id
      ).toBe('enrol-c');

      const tieIdB = baseEnrolment('enrol-b', 'prod-1', PaymentStatus.PENDING);
      const tieIdA = baseEnrolment('enrol-a', 'prod-1', PaymentStatus.PENDING);
      expect(findExistingUnpaidEnrolmentForProduct([tieIdB, tieIdA], 'prod-1')?.id).toBe('enrol-a');
    });
  });

  describe('isRetryDisabledForError & getPaymentErrorGuidance', () => {
    it('disables retries for terminal business/session errors while preserving retryability for transient errors', () => {
      expect(isRetryDisabledForError(null)).toBe(false);
      expect(
        isRetryDisabledForError(
          mapPaymentApiError(
            new ApiError(409, 'Conflict', 'Limit', { code: PURCHASE_LIMIT_REACHED_CODE })
          )
        )
      ).toBe(true);
      expect(
        isRetryDisabledForError(
          mapPaymentApiError(new ApiError(409, 'Conflict', 'The enrolment is already paid'))
        )
      ).toBe(true);
      expect(
        isRetryDisabledForError(
          mapPaymentApiError(new ApiError(403, 'Forbidden', 'Blocked', { code: DUPLICATE_ACCOUNT_CODE }))
        )
      ).toBe(true);
      expect(isRetryDisabledForError(mapPaymentApiError(new ApiError(401, 'Unauthorized', 'JWT')))).toBe(
        true
      );
      expect(isRetryDisabledForError(mapPaymentApiError(new ApiError(404, 'Not Found', 'missing')))).toBe(
        true
      );

      expect(isRetryDisabledForError(mapPaymentApiError(new ApiError(500, 'Error', 'Down')))).toBe(
        false
      );
      expect(isRetryDisabledForError(mapPaymentApiError(new ApiError(0, 'Network', 'Offline')))).toBe(
        false
      );
      expect(isRetryDisabledForError(mapPaymentApiError(new ApiError(429, 'Slow down', 'rate')))).toBe(
        false
      );
      expect(isRetryDisabledForError(mapPaymentApiError(new ApiError(409, 'Conflict', 'Other')))).toBe(
        false
      );
      expect(isRetryDisabledForError(mapStripeLoadError())).toBe(false);
    });

    it('provides concise non-leaking recovery guidance for structured errors', () => {
      expect(
        getPaymentErrorGuidance(
          mapPaymentApiError(new ApiError(409, 'Conflict', 'Limit', { code: PURCHASE_LIMIT_REACHED_CODE }))
        )
      ).toMatch(/until your limit resets/i);
      expect(
        getPaymentErrorGuidance(
          mapPaymentApiError(new ApiError(409, 'Conflict', 'The enrolment is already paid'))
        )
      ).toMatch(/check your dashboard/i);
      expect(
        getPaymentErrorGuidance(
          mapPaymentApiError(new ApiError(409, 'Conflict', 'Internal text', { code: DUPLICATE_ACCOUNT_CODE }))
        )
      ).toMatch(/primary account/i);
      expect(getPaymentErrorGuidance(mapPaymentApiError(new ApiError(401, 'Unauthorized', 'jwt')))).toMatch(
        /sign in again/i
      );
      expect(
        getPaymentErrorGuidance(mapPaymentApiError(new ApiError(429, 'Too Many Requests', 'slow')))
      ).toMatch(/pause briefly/i);
      expect(getPaymentErrorGuidance(mapPaymentApiError(new ApiError(500, 'Error', 'boom')))).toBeNull();
    });
  });

  describe('resolveSafeExternalTestUrl', () => {
    it('returns trimmed URL for valid https URLs and rejects unsafe or malformed URLs', () => {
      expect(resolveSafeExternalTestUrl('https://speaknow.example.com/start?token=abc')).toBe(
        'https://speaknow.example.com/start?token=abc'
      );
      expect(resolveSafeExternalTestUrl('  https://speaknow.example.com/launch  ')).toBe(
        'https://speaknow.example.com/launch'
      );
      expect(resolveSafeExternalTestUrl('HTTPS://speaknow.example.com/launch')).toBe(
        'HTTPS://speaknow.example.com/launch'
      );

      expect(resolveSafeExternalTestUrl('http://speaknow.example.com/start')).toBeNull();
      expect(resolveSafeExternalTestUrl('//speaknow.example.com/start')).toBeNull();
      expect(resolveSafeExternalTestUrl('ftp://speaknow.example.com/start')).toBeNull();
      expect(resolveSafeExternalTestUrl('mailto:support@idpenglishtest.com')).toBeNull();
      expect(resolveSafeExternalTestUrl('https://[invalid-host')).toBeNull();
      expect(resolveSafeExternalTestUrl('javascript:alert(1)')).toBeNull();
      expect(resolveSafeExternalTestUrl('data:text/html,test')).toBeNull();
      expect(resolveSafeExternalTestUrl('/check-in/start')).toBeNull();
      expect(resolveSafeExternalTestUrl('')).toBeNull();
      expect(resolveSafeExternalTestUrl('   ')).toBeNull();
      expect(resolveSafeExternalTestUrl(undefined)).toBeNull();
      expect(resolveSafeExternalTestUrl(null)).toBeNull();
    });
  });
});
