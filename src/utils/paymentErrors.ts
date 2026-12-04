import { ApiError } from '@services/apiClient';
import type { Enrolment } from '@services/enrolment';
import type { Product } from '@types';

export const PURCHASE_LIMIT_REACHED_CODE = 'PURCHASE_LIMIT_REACHED';
export const DUPLICATE_ACCOUNT_CODE = 'DUPLICATE_ACCOUNT';
export const PENDING_ENROLMENT_KEY = 'pendingEnrolmentId';
export const SUPPORT_EMAIL = 'support@idpenglishtest.com';
const ALREADY_PAID_MESSAGE = 'the enrolment is already paid';

export const COMMON_PAYMENT_FAILURE_REASONS = [
  'Card details entered incorrectly.',
  'Not enough funds or card limit reached.',
  'Bank blocked an online or international payment.',
  "Bank security check wasn't completed.",
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

function parseValidDate(isoDateTime?: string | null): Date | null {
  if (!isoDateTime) {
    return null;
  }
  const parsedMs = Date.parse(isoDateTime);
  return Number.isNaN(parsedMs) ? null : new Date(parsedMs);
}

function toValidDate(value: Date | string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  return value instanceof Date
    ? Number.isNaN(value.getTime())
      ? null
      : value
    : parseValidDate(value);
}

/**
 * Format a valid Date or ISO date-time string for display in the user's local timezone (e.g. "24 Dec 2026").
 * Returns null if the input is missing or invalid so callers never render "Invalid Date".
 */
export function formatDisplayDate(value: Date | string | null | undefined): string | null {
  const date = toValidDate(value);
  if (!date) {
    return null;
  }

  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Format a valid Date or ISO date-time string's local time (e.g. "2:00 pm") in the user's timezone.
 * Returns null if the input is missing or invalid.
 */
export function formatDisplayTime(value: Date | string | null | undefined): string | null {
  const date = toValidDate(value);
  if (!date) {
    return null;
  }

  return date.toLocaleTimeString('en-GB', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Resolve the last payment attempt date using payment.receivedOn ?? payment.createdOn,
 * falling back to the enrolment timestamp when payment timestamps are absent or invalid.
 */
export function resolveLastAttemptDate(
  payment?: Pick<NonNullable<Enrolment['payment']>, 'receivedOn' | 'createdOn'>,
  fallbackDateTime?: string
): Date | null {
  return (
    parseValidDate(payment?.receivedOn) ??
    parseValidDate(payment?.createdOn) ??
    parseValidDate(fallbackDateTime)
  );
}

/**
 * Resolve the authoritative test window close date from backend `testWindow.closesOn`.
 * Never calculates or invents a window start/close date when the backend has not opened one.
 */
export function resolveTestWindowCloseDate(
  testWindowClosesOn: string | null | undefined
): Date | null {
  return parseValidDate(testWindowClosesOn);
}

export interface TestWindowStatus {
  closeDate: Date | null;
  daysLeft: number;
  isOpened: boolean;
  isExpired: boolean;
  hasInvalidOrMissingExpiry: boolean;
}

function startOfLocalCalendarDayUtcMs(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Evaluate the backend-opened test validity window (`enrolment.testWindow`) using
 * exact timestamp expiry (`now >= closesOn`) and local calendar-day difference for `daysLeft`.
 * When `testWindow` is omitted on a non-CONFIRMED enrolment (`isOpened: false`), never
 * invents a start or close date from payment/enrolment timestamps.
 * Requires the authoritative backend `closesOn` timestamp whenever `testWindow` is present,
 * and flags missing windows on CONFIRMED enrolments or malformed window timestamps cleanly.
 */
export function getTestWindowStatus(
  testWindow: Pick<NonNullable<Enrolment['testWindow']>, 'opensOn' | 'closesOn'> | null | undefined,
  enrolmentStatus?: string,
  now: Date = new Date()
): TestWindowStatus {
  if (!testWindow) {
    return {
      closeDate: null,
      daysLeft: 0,
      isOpened: false,
      isExpired: false,
      hasInvalidOrMissingExpiry: enrolmentStatus === 'CONFIRMED',
    };
  }

  const opensOnDate = parseValidDate(testWindow.opensOn);
  const closeDate = resolveTestWindowCloseDate(testWindow.closesOn);
  const opensOnValid = opensOnDate !== null || testWindow.opensOn === undefined;

  if (!closeDate || !opensOnValid) {
    return {
      closeDate: null,
      daysLeft: 0,
      isOpened: false,
      isExpired: false,
      hasInvalidOrMissingExpiry: true,
    };
  }

  const remainingMs = closeDate.getTime() - now.getTime();
  if (remainingMs <= 0) {
    return {
      closeDate,
      daysLeft: 0,
      isOpened: true,
      isExpired: true,
      hasInvalidOrMissingExpiry: false,
    };
  }

  const calendarDaysLeft = Math.round(
    (startOfLocalCalendarDayUtcMs(closeDate) - startOfLocalCalendarDayUtcMs(now)) / DAY_MS
  );

  return {
    closeDate,
    daysLeft: Math.max(0, calendarDaysLeft),
    isOpened: true,
    isExpired: false,
    hasInvalidOrMissingExpiry: false,
  };
}

/**
 * Format a remaining-day count with correct singular/plural wording and non-negative guard.
 */
export function formatRemainingDaysLabel(daysLeft: number): string {
  const safeDays = Math.max(0, daysLeft);
  return safeDays === 1 ? '1 day left' : `${safeDays} days left`;
}

/**
 * Build a safe mailto support link referencing the enrolment identifier without card or PII data.
 */
export function buildSupportMailtoHref(reference?: string): string {
  if (!reference) {
    return `mailto:${SUPPORT_EMAIL}`;
  }
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Payment support (Ref: ${reference})`)}`;
}

/**
 * Convert an enrolment ProductSnapshot (or fallback payment metadata) into a Product shape
 * compatible with Checkout's order summary display without modifying Checkout UI.
 */
export function toCheckoutProduct(
  product?: Product | Enrolment['product'],
  payment?: Pick<NonNullable<Enrolment['payment']>, 'amount' | 'currency'>
): Product {
  if (product && 'fees' in product) {
    return product;
  }

  return {
    id: product?.id ?? '',
    name: product?.name ?? 'IDP English Test',
    description: '',
    status: 'ACTIVE',
    fees: [
      product?.fee ?? {
        country: 'AUS',
        currency: payment?.currency ?? 'AUD',
        basePrice: payment?.amount ?? 89,
      },
    ],
  };
}

export type PaymentErrorKind =
  | 'purchase-limit'
  | 'duplicate-account'
  | 'already-paid'
  | 'rate-limit'
  | 'unauthorized'
  | 'not-found'
  | 'validation'
  | 'network'
  | 'stripe-load'
  | 'server'
  | 'unknown';

export interface PaymentUiError {
  kind: PaymentErrorKind;
  title: string;
  message: string;
  nextEligibleDateLabel?: string;
  canStartNewPurchase: boolean;
}

interface ExtractedErrorFields {
  status?: number;
  code?: string;
  title?: string;
  nextEligibleAt?: string;
  rawMessage?: string;
}

/**
 * Treat only payment.status === 'COMPLETED' as proof of payment per backend contract.
 * Enrolment statuses (IN_PROGRESS, CONFIRMED, COMPLETED) do not confirm payment on their own.
 */
export function isPaymentCompleted(enrolment: Pick<Enrolment, 'payment'> | null | undefined): boolean {
  return enrolment?.payment?.status === 'COMPLETED';
}

function resolveUnpaidInitiationMs(enrolment: Enrolment): number {
  const candidates = [
    enrolment.payment?.createdOn,
    enrolment.enrolmentDateTime,
    enrolment.createdOn,
  ];
  let latestMs = 0;
  for (const candidate of candidates) {
    const parsed = parseValidDate(candidate);
    if (parsed && parsed.getTime() > latestMs) {
      latestMs = parsed.getTime();
    }
  }
  return latestMs;
}

function resolveUnpaidModificationMs(enrolment: Enrolment): number {
  const candidates = [enrolment.modifiedOn, enrolment.payment?.receivedOn];
  let latestMs = 0;
  for (const candidate of candidates) {
    const parsed = parseValidDate(candidate);
    if (parsed && parsed.getTime() > latestMs) {
      latestMs = parsed.getTime();
    }
  }
  return latestMs;
}

function getUnpaidStatusRank(status?: string): number {
  switch (status) {
    case 'PENDING':
      return 3;
    case 'FAILED':
      return 2;
    case 'EXPIRED':
      return 1;
    default:
      return 0;
  }
}

/**
 * Deterministically select the best unpaid enrolment matching `productId` (or any
 * unpaid enrolment when `productId` is omitted), independent of API array ordering.
 * Uses only fields present in Enrolment/Payment: latest initiation timestamp
 * (`payment.createdOn`, `enrolmentDateTime`, `createdOn`), recoverable status rank
 * (`PENDING > FAILED > EXPIRED`), latest update timestamp (`modifiedOn`, `payment.receivedOn`),
 * and `id` tie-breaker.
 */
export function findExistingUnpaidEnrolmentForProduct(
  enrolments: Enrolment[],
  productId?: string
): Enrolment | null {
  const candidates = enrolments.filter(
    (enrolment) =>
      !isPaymentCompleted(enrolment) && (!productId || enrolment.product?.id === productId)
  );
  if (candidates.length === 0) {
    return null;
  }

  return [...candidates].sort((a, b) => {
    const byInitiation = resolveUnpaidInitiationMs(b) - resolveUnpaidInitiationMs(a);
    if (byInitiation !== 0) return byInitiation;

    const byStatus =
      getUnpaidStatusRank(b.payment?.status) - getUnpaidStatusRank(a.payment?.status);
    if (byStatus !== 0) return byStatus;

    const byModified = resolveUnpaidModificationMs(b) - resolveUnpaidModificationMs(a);
    if (byModified !== 0) return byModified;

    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  })[0];
}

/**
 * Format an ISO timestamp as DD/MM/YYYY in the user's local timezone.
 * Returns null if the input is missing or invalid.
 */
export function formatLocalDateDDMMYYYY(isoDateTime?: string): string | null {
  if (!isoDateTime) {
    return null;
  }

  const parsedMs = Date.parse(isoDateTime);
  if (Number.isNaN(parsedMs)) {
    return null;
  }

  const date = new Date(parsedMs);
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear());
  return `${day}/${month}/${year}`;
}

/**
 * Format the backend PURCHASE_LIMIT_REACHED message by substituting `{nextEligibleAt}`
 * with a DD/MM/YYYY date in the user's local timezone.
 */
export function formatPurchaseLimitMessage(rawMessage?: string, nextEligibleAt?: string): string {
  const formattedDate = formatLocalDateDDMMYYYY(nextEligibleAt);

  if (rawMessage && rawMessage.includes('{nextEligibleAt}')) {
    if (formattedDate) {
      return rawMessage.replace(/\{nextEligibleAt\}/g, formattedDate);
    }
    return rawMessage.replace(/\s*from \{nextEligibleAt\}\.?/i, ' once your current purchase window resets.');
  }

  if (rawMessage && rawMessage.trim().length > 0) {
    if (formattedDate && !rawMessage.includes(formattedDate)) {
      return `${rawMessage.trim().replace(/\.$/, '')}. You can purchase another test from ${formattedDate}.`;
    }
    return rawMessage;
  }

  if (formattedDate) {
    return `You've reached the limit of 5 test purchases within 30 days. You can purchase another test from ${formattedDate}.`;
  }

  return "You've reached the limit of 5 test purchases within 30 days. Please try again later.";
}

function extractErrorFields(error: unknown): ExtractedErrorFields {
  if (error instanceof ApiError) {
    const details =
      typeof error.details === 'object' && error.details !== null
        ? (error.details as Record<string, unknown>)
        : undefined;

    return {
      status: error.status,
      code: error.code ?? (typeof details?.code === 'string' ? details.code : undefined),
      title: error.title ?? (typeof details?.title === 'string' ? details.title : undefined),
      nextEligibleAt:
        error.nextEligibleAt ??
        (typeof details?.nextEligibleAt === 'string' ? details.nextEligibleAt : undefined),
      rawMessage: error.message,
    };
  }

  if (typeof error === 'object' && error !== null) {
    const obj = error as Record<string, unknown>;
    const details =
      typeof obj.details === 'object' && obj.details !== null
        ? (obj.details as Record<string, unknown>)
        : undefined;

    return {
      status: typeof obj.status === 'number' ? obj.status : undefined,
      code:
        typeof obj.code === 'string'
          ? obj.code
          : typeof details?.code === 'string'
            ? details.code
            : undefined,
      title:
        typeof obj.title === 'string'
          ? obj.title
          : typeof details?.title === 'string'
            ? details.title
            : undefined,
      nextEligibleAt:
        typeof obj.nextEligibleAt === 'string'
          ? obj.nextEligibleAt
          : typeof details?.nextEligibleAt === 'string'
            ? details.nextEligibleAt
            : undefined,
      rawMessage: typeof obj.message === 'string' ? obj.message : undefined,
    };
  }

  return {};
}

function buildDuplicateAccountError(): PaymentUiError {
  return {
    kind: 'duplicate-account',
    title: 'Purchase unavailable on this account',
    message: `You already have another verified account with the IDP English Test platform. Please sign in to your primary account to purchase a test, or contact ${SUPPORT_EMAIL} for assistance.`,
    canStartNewPurchase: false,
  };
}

/**
 * Map API and unknown errors during payment/checkout into safe user-facing messages.
 * Preserves structured business errors (such as PURCHASE_LIMIT_REACHED and DUPLICATE_ACCOUNT)
 * while sanitizing technical details.
 */
export function mapPaymentApiError(error: unknown): PaymentUiError {
  const { status, code, title, nextEligibleAt, rawMessage } = extractErrorFields(error);

  if (
    code === DUPLICATE_ACCOUNT_CODE &&
    (status === undefined || status === 403 || status === 409)
  ) {
    return buildDuplicateAccountError();
  }

  if (
    code === PURCHASE_LIMIT_REACHED_CODE &&
    (status === undefined || status === 409)
  ) {
    const nextEligibleDateLabel = formatLocalDateDDMMYYYY(nextEligibleAt) ?? undefined;
    return {
      kind: 'purchase-limit',
      title: title?.trim() || 'Test purchase limit reached',
      message: formatPurchaseLimitMessage(rawMessage, nextEligibleAt),
      nextEligibleDateLabel,
      canStartNewPurchase: false,
    };
  }

  if (status === 409) {
    const normalizedMessage = rawMessage?.trim().toLowerCase().replace(/\.$/, '');
    if (!code && normalizedMessage === ALREADY_PAID_MESSAGE) {
      return {
        kind: 'already-paid',
        title: 'Payment already completed',
        message: 'This enrolment has already been paid for. Go to your dashboard to view your test.',
        canStartNewPurchase: false,
      };
    }

    return {
      kind: 'unknown',
      title: 'Unable to complete purchase',
      message: `We could not complete your purchase right now. Please check your dashboard or contact ${SUPPORT_EMAIL} before trying again.`,
      canStartNewPurchase: false,
    };
  }

  if (status === 429) {
    return {
      kind: 'rate-limit',
      title: 'Too many payment attempts',
      message:
        'Too many payment attempts were made in a short time. Please wait a moment and check your dashboard before trying again.',
      canStartNewPurchase: false,
    };
  }

  if (status === 401) {
    return {
      kind: 'unauthorized',
      title: 'Session expired',
      message: 'Your session has expired. Please sign in again to check your payment.',
      canStartNewPurchase: false,
    };
  }

  if (status === 404) {
    return {
      kind: 'not-found',
      title: 'Test details not found',
      message: 'We could not find those test purchase details. Please return to your dashboard.',
      canStartNewPurchase: false,
    };
  }

  if (status === 400 || status === 422) {
    return {
      kind: 'validation',
      title: 'Unable to process request',
      message: 'We could not complete your payment request right now. Please check your dashboard or try again.',
      canStartNewPurchase: false,
    };
  }

  if (status === 0) {
    return {
      kind: 'network',
      title: 'Connection problem',
      message: 'We could not reach the payment service. Please check your internet connection and check your dashboard before trying again.',
      canStartNewPurchase: false,
    };
  }

  if (typeof status === 'number' && status >= 500) {
    return {
      kind: 'server',
      title: 'Payment service unavailable',
      message: 'We could not check or start your payment right now. Please wait a moment and check your dashboard.',
      canStartNewPurchase: false,
    };
  }

  return {
    kind: 'unknown',
    title: 'Unable to complete payment',
    message: 'Something went wrong while processing your payment. Please check your dashboard before trying again.',
    canStartNewPurchase: false,
  };
}

/**
 * Return true when repeating a payment attempt for the same enrolment or starting
 * another purchase cannot succeed (purchase limit, already paid, duplicate account,
 * expired session, or missing enrolment).
 */
export function isRetryDisabledForError(error: Pick<PaymentUiError, 'kind'> | null | undefined): boolean {
  if (!error) {
    return false;
  }

  return (
    error.kind === 'purchase-limit' ||
    error.kind === 'already-paid' ||
    error.kind === 'duplicate-account' ||
    error.kind === 'unauthorized' ||
    error.kind === 'not-found'
  );
}

/**
 * Return a concise secondary explanation and next-step instruction for structured
 * error states without duplicating existing message content.
 */
export function getPaymentErrorGuidance(error: Pick<PaymentUiError, 'kind'> | null | undefined): string | null {
  if (!error) {
    return null;
  }

  switch (error.kind) {
    case 'purchase-limit':
      return 'No further purchases or payment retries can be made until your limit resets.';
    case 'already-paid':
      return 'Check your dashboard for the latest payment status before attempting another payment.';
    case 'duplicate-account':
      return 'Sign out and sign in with your primary account to continue, or contact support for help.';
    case 'unauthorized':
      return 'Sign in again to refresh your session before checking or retrying your payment.';
    case 'rate-limit':
      return 'Please pause briefly before trying again so your payment attempts can clear.';
    default:
      return null;
  }
}

/**
 * Sanitized error mapping for Stripe.js script initialization or checkout loading failures.
 */
export function mapStripeLoadError(): PaymentUiError {
  return {
    kind: 'stripe-load',
    title: 'Failed to load checkout',
    message: 'We could not load the secure payment form right now. Please check your internet connection and view your dashboard before starting another payment.',
    canStartNewPurchase: false,
  };
}

/**
 * Validate a downstream test launch URL from enrolment acknowledgement.
 * Matches backend `testUrlSchema` (HTTPS URLs only) and rejects unsafe or malformed schemes.
 */
export function resolveSafeExternalTestUrl(testUrl?: string | null): string | null {
  if (typeof testUrl !== 'string') {
    return null;
  }

  const trimmed = testUrl.trim();
  if (!trimmed || !/^https:\/\//i.test(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}
