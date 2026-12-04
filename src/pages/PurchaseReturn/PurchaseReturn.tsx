import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@components/common/Button';
import { Card } from '@components/common/Card';
import PaymentErrorActions from '@components/PaymentErrorActions';
import PaymentFailureCard from '@components/PaymentFailureCard';
import { EnrolmentService } from '@services';
import type { Enrolment } from '@services/enrolment';
import { PENDING_ENROLMENT_KEY } from '../Checkout/Checkout';
import { startCheckIn } from '@utils/checkIn';
import {
  formatDisplayDate,
  formatDisplayTime,
  getPaymentErrorGuidance,
  getTestWindowStatus,
  isPaymentCompleted,
  mapPaymentApiError,
  type PaymentErrorKind,
} from '@utils/paymentErrors';

// Stripe redirects before its webhook marks the payment COMPLETED, so poll while PENDING.
const POLL_INTERVAL_MS = 2500;
const MAX_POLL_ATTEMPTS = 12;

type ErrorMode = 'pending' | 'expired' | 'generic';

export default function PurchaseReturn() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [errorTitle, setErrorTitle] = useState<string>('Payment verification failed');
  const [errorMode, setErrorMode] = useState<ErrorMode>('generic');
  const [errorKind, setErrorKind] = useState<PaymentErrorKind | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [failedEnrolment, setFailedEnrolment] = useState<Enrolment | null>(null);
  const [success, setSuccess] = useState<boolean>(false);
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const errorRef = useRef<HTMLDivElement>(null);
  const failureRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handleFailedCardAlreadyPaid = async (enrolmentId: string): Promise<boolean> => {
    if (sessionStorage.getItem(PENDING_ENROLMENT_KEY) === enrolmentId) {
      sessionStorage.removeItem(PENDING_ENROLMENT_KEY);
    }

    try {
      const refreshed = (await EnrolmentService.getEnrolments()) ?? [];
      if (!isMountedRef.current) {
        return false;
      }

      const refreshedEnrolment = refreshed.find((e: Enrolment) => e.id === enrolmentId);
      if (refreshedEnrolment && isPaymentCompleted(refreshedEnrolment)) {
        setFailedEnrolment(null);
        setError(null);
        setEnrolment(refreshedEnrolment);
        setSuccess(true);
        setLoading(false);
        return true;
      }
    } catch {
      if (!isMountedRef.current) {
        return false;
      }
    }

    return false;
  };

  useEffect(() => {
    if (error) {
      errorRef.current?.focus();
    } else if (failedEnrolment) {
      failureRef.current?.focus();
    } else if (success && enrolment) {
      successRef.current?.focus();
    }
  }, [error, failedEnrolment, success, enrolment]);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const fail = (
      message: string,
      title = 'Payment problem',
      mode: ErrorMode = 'generic',
      kind: PaymentErrorKind | null = null
    ) => {
      if (cancelled) return;
      setErrorMode(mode);
      setErrorKind(kind);
      setErrorTitle(title);
      setError(message);
      setLoading(false);
    };

    const checkoutSessionId = searchParams.get('session_id');

    // Retry until attempts run out; otherwise show the given final message.
    const retryOr = (
      attempt: number,
      message: string,
      title = 'Payment problem',
      mode: ErrorMode = 'generic',
      kind: PaymentErrorKind | null = null
    ) => {
      if (cancelled) return;
      if (attempt + 1 >= MAX_POLL_ATTEMPTS) {
        fail(message, title, mode, kind);
        return;
      }
      timer = setTimeout(() => verifyPayment(attempt + 1), POLL_INTERVAL_MS);
    };

    const verifyPayment = async (attempt: number) => {
      if (!checkoutSessionId) {
        fail('Payment session ID not found. Please check your dashboard.');
        return;
      }

      let enrolments: Enrolment[];
      try {
        enrolments = await EnrolmentService.getEnrolments();
      } catch (err) {
        const mapped = mapPaymentApiError(err);
        // Fail fast on non-transient auth/duplicate-account/not-found/validation errors; poll transient errors.
        if (
          mapped.kind === 'unauthorized' ||
          mapped.kind === 'duplicate-account' ||
          mapped.kind === 'not-found' ||
          mapped.kind === 'validation'
        ) {
          fail(mapped.message, mapped.title, 'generic', mapped.kind);
          return;
        }
        // Right after the Stripe redirect the session/response may settle briefly.
        retryOr(attempt, mapped.message, mapped.title, 'generic', mapped.kind);
        return;
      }
      if (cancelled) return;

      // Match by Stripe session id, falling back to the enrolment id saved by Checkout.
      const pendingEnrolmentId = sessionStorage.getItem(PENDING_ENROLMENT_KEY);
      const matchedEnrolment =
        enrolments.find((e: Enrolment) => e.payment?.checkoutSessionId === checkoutSessionId) ??
        enrolments.find((e: Enrolment) => pendingEnrolmentId !== null && e.id === pendingEnrolmentId);

      if (!matchedEnrolment) {
        // The backend may not have linked the checkout session to the enrolment yet.
        retryOr(attempt, 'Could not find your payment. Please check your dashboard.');
        return;
      }

      if (isPaymentCompleted(matchedEnrolment)) {
        sessionStorage.removeItem(PENDING_ENROLMENT_KEY);
        setEnrolment(matchedEnrolment);
        setSuccess(true);
        setLoading(false);
        return;
      }

      const status = matchedEnrolment.payment?.status;

      if (status === 'PENDING') {
        retryOr(
          attempt,
          'Your payment is still being confirmed. Check your dashboard in a few minutes.',
          'Still processing',
          'pending'
        );
      } else if (status === 'FAILED') {
        setFailedEnrolment(matchedEnrolment);
        setLoading(false);
      } else if (status === 'EXPIRED') {
        sessionStorage.removeItem(PENDING_ENROLMENT_KEY);
        fail(
          'Your payment session expired before payment was completed. Please start a new purchase to book your test.',
          'Payment session expired',
          'expired'
        );
      } else {
        fail('We could not verify your payment status. Please check your dashboard.');
      }
    };

    verifyPayment(0);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [searchParams, retryNonce]);

  // Loading state
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div role="status" aria-live="polite" aria-busy="true" className="text-center">
          <div
            aria-hidden="true"
            className="inline-flex items-center justify-center w-12 h-12 rounded-full border-4 border-brand-primary border-t-transparent animate-spin mb-3"
          ></div>
          <p className="text-[13px] text-slate">Verifying payment...</p>
        </div>
      </div>
    );
  }

  // Dedicated Payment Failure state (FAILED)
  if (failedEnrolment) {
    const failureHeadingId = `payment-failure-heading-${failedEnrolment.id}`;
    return (
      <div
        ref={failureRef}
        tabIndex={-1}
        aria-labelledby={failureHeadingId}
        className="flex items-center justify-center min-h-screen px-4 py-6 outline-none"
      >
        <PaymentFailureCard
          enrolmentId={failedEnrolment.id}
          paymentReference={failedEnrolment.id}
          headingId={failureHeadingId}
          product={failedEnrolment.product}
          payment={failedEnrolment.payment}
          paymentStatus={failedEnrolment.payment?.status}
          onGoToDashboard={() => navigate('/dashboard', { replace: true })}
          onAlreadyPaid={handleFailedCardAlreadyPaid}
        />
      </div>
    );
  }

  // Error state (EXPIRED / PENDING timeout / generic verification issue)
  if (error) {
    const checkoutSessionId = searchParams.get('session_id');
    const isAlreadyPaidError = errorKind === 'already-paid';
    const errorGuidance = getPaymentErrorGuidance(
      errorKind ? { kind: errorKind } : null
    );
    const canRecheckStatus =
      Boolean(checkoutSessionId) &&
      (errorMode === 'pending' ||
        errorKind === 'network' ||
        errorKind === 'server' ||
        errorKind === 'rate-limit');
    const hasCustomActions = errorKind === 'unauthorized' || errorKind === 'duplicate-account';

    return (
      <div className="flex items-center justify-center min-h-screen px-4 py-6">
        <div
          ref={errorRef}
          role="alert"
          aria-labelledby="purchase-return-error-heading"
          tabIndex={-1}
          className="w-full max-w-[550px] bg-white rounded-xl border border-border-subtle shadow-sm p-7 md:p-8 outline-none"
        >
          <div className="flex flex-col items-center text-center">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center mb-4 ${
                isAlreadyPaidError ? 'bg-surface-brand text-brand-primary' : 'bg-surface-error-light text-brand-red'
              }`}
              aria-hidden="true"
            >
              <svg focusable="false" className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            
            <h1
              id="purchase-return-error-heading"
              className={`text-[20px] font-black mb-2 ${isAlreadyPaidError ? 'text-ink' : 'text-brand-red'}`}
            >
              {errorTitle}
            </h1>
            <p className={`text-[13px] text-slate ${errorGuidance ? 'mb-2' : 'mb-6'}`}>{error}</p>
            {errorGuidance && <p className="text-[12px] text-slate mb-6">{errorGuidance}</p>}

            <div className="w-full flex flex-col gap-2.5">
              {errorMode === 'expired' && (
                <Button
                  variant="primary"
                  size="medium"
                  fullWidth
                  onClick={() => navigate('/book', { replace: true })}
                >
                  Start a new purchase
                </Button>
              )}
              {hasCustomActions && errorKind && (
                <PaymentErrorActions
                  kind={errorKind}
                  showSupportLink={errorKind === 'duplicate-account'}
                  buttonFullWidth
                  className="w-full flex flex-col items-center gap-2.5"
                />
              )}
              {canRecheckStatus && (
                <Button
                  variant="primary"
                  size="medium"
                  fullWidth
                  onClick={() => {
                    setError(null);
                    setErrorKind(null);
                    setErrorMode('generic');
                    setLoading(true);
                    setRetryNonce((prev) => prev + 1);
                  }}
                >
                  Check payment status
                </Button>
              )}
              <Button
                variant={errorMode === 'expired' || canRecheckStatus || hasCustomActions ? 'secondary' : 'primary'}
                size="medium"
                fullWidth
                onClick={() => navigate('/dashboard', { replace: true })}
              >
                Dashboard
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Success state (preserves payment confirmation without inventing an unopened or invalid test window)
  if (success && enrolment) {
    const windowStatus = getTestWindowStatus(enrolment.testWindow, enrolment.status);
    const formattedCloseDate = windowStatus.isOpened
      ? formatDisplayDate(windowStatus.closeDate)
      : null;
    const formattedCloseTime = windowStatus.isOpened
      ? formatDisplayTime(windowStatus.closeDate)
      : null;
    const closesOnLabel = !windowStatus.isExpired ? formattedCloseDate : null;
    const closesOnTimeLabel = !windowStatus.isExpired ? formattedCloseTime : null;
    const expiredOnLabel = windowStatus.isExpired ? formattedCloseDate : null;
    const isWindowNotOpenedYet = !enrolment.testWindow && enrolment.status !== 'CONFIRMED';
    const hasInvalidOrMissingExpiry = windowStatus.hasInvalidOrMissingExpiry;
    const fullName = enrolment.userProfile
      ? `${enrolment.userProfile.givenName} ${enrolment.userProfile.familyName}`
      : 'your ID profile';

    const nextSteps = [
      {
        title: 'Verify your ID',
        duration: 'About 5 min',
        description: `A photo of you and your passport or national ID. The name must match ${fullName}.`,
      },
      {
        title: 'Get your computer ready',
        duration: 'About 10 min',
        description:
          "Install the Talview Secure Browser and run a system check on the computer you'll test on. Do this before test day.",
      },
      {
        title: 'Take your test',
        duration: 'About 90 min',
        description:
          'Up to 80 minutes in a quiet, private room, plus about 10 minutes of security checks. Results within 48 hours.',
      },
    ];

    return (
      <div
        ref={successRef}
        tabIndex={-1}
        aria-labelledby="purchase-confirmed-heading"
        className="flex justify-center w-full px-4 outline-none"
      >
        <Card bordered={false} padding="lg" className="w-full max-w-2xl shadow-card!">
          <div role="status" className="flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-full bg-surface-success-light flex items-center justify-center mb-3">
              <svg
                className="w-6 h-6 text-success"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>

            <span className="text-xs font-bold text-success uppercase tracking-wider mb-1">
              Payment confirmed
            </span>

            <h1 id="purchase-confirmed-heading" className="text-2xl font-black text-ink mb-1">You&apos;ve got your IDP English Test</h1>

            <p className="text-sm text-slate mb-4">
              {closesOnLabel ? (
                <>
                  Take it any time before <strong className="text-ink">{closesOnLabel}</strong>
                  {closesOnTimeLabel ? ` (${closesOnTimeLabel})` : ''}.{' '}
                </>
              ) : expiredOnLabel ? (
                <>
                  Your 21-day test window expired on{' '}
                  <strong className="text-ink">{expiredOnLabel}</strong>.{' '}
                </>
              ) : isWindowNotOpenedYet ? (
                <>Your 21-day test window will open once your test registration is confirmed. </>
              ) : hasInvalidOrMissingExpiry ? (
                <>
                  Expiry unavailable — we could not confirm the expiry date for this test. Please
                  check your dashboard shortly or contact support.{' '}
                </>
              ) : isWindowNotOpenedYet ? (
                <>Your 21-day test window will open once your test registration is confirmed. </>
              ) : null}
              Here&apos;s what happens next.
            </p>
          </div>

          <ol className="divide-y divide-border-subtle mb-6">
            {nextSteps.map((step, index) => (
              <li key={step.title} className="flex gap-3 py-3 text-left">
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-full bg-surface-brand text-brand-primary text-xs font-bold flex items-center justify-center shrink-0"
                >
                  {index + 1}
                </span>
                <div className="flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold text-ink">{step.title}</span>
                    <span className="text-xs text-slate shrink-0">{step.duration}</span>
                  </div>
                  <p className="text-xs text-slate mt-1">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="flex justify-center gap-3">
            <Button
              variant="primary"
              size="medium"
              onClick={() => {
                startCheckIn(enrolment.id);
                navigate('/check-in/about');
              }}
            >
              Verify your ID now
            </Button>
            <Button
              variant="secondary"
              size="medium"
              className="font-medium! border! border-solid! border-brand-primary! bg-surface! text-brand-primary! hover:bg-surface-brand!"
              onClick={() => navigate('/dashboard', { replace: true })}
            >
              Go to dashboard
            </Button>
          </div>

        </Card>
      </div>
    );
  }

  return null;
}
