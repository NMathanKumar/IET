import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert } from '@components/common/Alert';
import { Button } from '@components/common/Button';
import { Card } from '@components/common/Card';
import PaymentErrorActions from '@components/PaymentErrorActions';
import { EnrolmentService } from '@services';
import type { Enrolment, PaymentRetryAction } from '@services/enrolment';
import { PaymentStatus } from '@services/enrolment/types/shared.types';
import type { Product } from '@types';
import {
  COMMON_PAYMENT_FAILURE_REASONS,
  PENDING_ENROLMENT_KEY,
  buildSupportMailtoHref,
  getPaymentErrorGuidance,
  isPaymentCompleted,
  isRetryDisabledForError,
  mapPaymentApiError,
  toCheckoutProduct,
  type PaymentUiError,
} from '@utils/paymentErrors';

export interface PaymentFailureCardProps {
  enrolmentId: string;
  paymentReference?: string;
  headingId?: string;
  product?: Product | Enrolment['product'];
  payment?: Pick<NonNullable<Enrolment['payment']>, 'status' | 'amount' | 'currency'>;
  paymentStatus?: PaymentStatus | string;
  onGoToDashboard?: () => void;
  onAlreadyPaid?: (enrolmentId: string) => boolean | void | Promise<boolean | void>;
  onPurchaseLimitReached?: (error: PaymentUiError) => void;
  onSubmittingChange?: (submitting: boolean) => void;
  onTerminalError?: (error: PaymentUiError) => void;
  externalDisabled?: boolean;
  title?: string;
  description?: string;
  embedded?: boolean;
}

/**
 * Dedicated card-only MVP recovery UI for failed payments.
 * Initiates a replacement checkout session on the existing enrolment ID via
 * `EnrolmentService.retryFailedPayment` (`POST /enrolments/{id}/payments`)
 * without creating a new enrolment or allowing calls on non-FAILED payments.
 */
export default function PaymentFailureCard({
  enrolmentId,
  paymentReference,
  headingId,
  product,
  payment,
  paymentStatus,
  onGoToDashboard,
  onAlreadyPaid,
  onPurchaseLimitReached,
  onSubmittingChange,
  onTerminalError,
  externalDisabled = false,
  title = 'Payment failed',
  description = 'Your card payment could not be completed. You can try your card again or use a different card without creating a new test purchase.',
  embedded = false,
}: PaymentFailureCardProps) {
  const navigate = useNavigate();
  const [error, setError] = useState<PaymentUiError | null>(null);
  const [confirmedPaid, setConfirmedPaid] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);
  const isMountedRef = useRef(true);

  const effectiveStatus = paymentStatus ?? payment?.status;
  const isConfirmedFailed = effectiveStatus === PaymentStatus.FAILED;
  const showNotChargedReassurance = isConfirmedFailed && error === null && !confirmedPaid;
  const displayReference = paymentReference || enrolmentId;
  const supportHref = buildSupportMailtoHref(displayReference);
  const resolvedHeadingId = headingId || `payment-failure-heading-${enrolmentId}`;
  const errorAlertId = `payment-failure-error-${enrolmentId}`;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (error || confirmedPaid) {
      feedbackRef.current?.focus();
    }
  }, [error, confirmedPaid]);

  const handleRecoveryAction = async (action: PaymentRetryAction) => {
    if (
      inFlightRef.current ||
      externalDisabled ||
      confirmedPaid ||
      isRetryDisabledForError(error)
    ) {
      return;
    }

    if (effectiveStatus !== PaymentStatus.FAILED) {
      setError(
        effectiveStatus === PaymentStatus.COMPLETED
          ? {
              kind: 'already-paid',
              title: 'Payment already completed',
              message:
                'This enrolment has already been paid for. Go to your dashboard to view your test.',
              canStartNewPurchase: false,
            }
          : {
              kind: 'unknown',
              title: 'Payment recovery unavailable',
              message:
                'This payment cannot be retried online. Please check your dashboard or start a new purchase if your session expired.',
              canStartNewPurchase: false,
            }
      );
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    onSubmittingChange?.(true);
    setError(null);

    try {
      const session = await EnrolmentService.retryFailedPayment(
        enrolmentId,
        action,
        effectiveStatus
      );

      if (!isMountedRef.current) {
        return;
      }

      if (!session?.clientSecret || !session?.publishableKey) {
        setError(mapPaymentApiError(null));
        return;
      }

      const targetEnrolmentId = session.enrolmentId || enrolmentId;
      sessionStorage.setItem(PENDING_ENROLMENT_KEY, targetEnrolmentId);
      navigate('/checkout', {
        state: {
          enrolmentId: targetEnrolmentId,
          paymentSession: session,
          product: toCheckoutProduct(product, payment),
          isRecovery: true,
        },
      });
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }

      const mapped = mapPaymentApiError(err);
      if (mapped.kind === 'already-paid') {
        if (sessionStorage.getItem(PENDING_ENROLMENT_KEY) === enrolmentId) {
          sessionStorage.removeItem(PENDING_ENROLMENT_KEY);
        }
        if (onAlreadyPaid) {
          const confirmed = await onAlreadyPaid(enrolmentId);
          if (!isMountedRef.current || confirmed === true) {
            return;
          }
        } else if (typeof EnrolmentService.getEnrolments === 'function') {
          try {
            const refreshed = (await EnrolmentService.getEnrolments()) ?? [];
            if (!isMountedRef.current) {
              return;
            }
            const paidMatch = refreshed.find(
              (e) => e.id === enrolmentId && isPaymentCompleted(e)
            );
            if (paidMatch) {
              setConfirmedPaid(true);
              return;
            }
          } catch {
            if (!isMountedRef.current) {
              return;
            }
          }
        }
      }
      if (isMountedRef.current) {
        if (mapped.kind === 'purchase-limit') {
          onPurchaseLimitReached?.(mapped);
        }
        if (isRetryDisabledForError(mapped)) {
          onTerminalError?.(mapped);
        }
        setError(mapped);
      }
    } finally {
      inFlightRef.current = false;
      onSubmittingChange?.(false);
      if (isMountedRef.current) {
        setSubmitting(false);
      }
    }
  };

  const recoveryDisabled =
    submitting || confirmedPaid || externalDisabled || isRetryDisabledForError(error);
  const isAlreadyPaidState = confirmedPaid || error?.kind === 'already-paid';

  const renderInlineFeedback = (wrapperClassName: string, alertClassName: string) => {
    if (!confirmedPaid && !error) {
      return null;
    }

    const guidance = getPaymentErrorGuidance(error);
    return (
      <div ref={feedbackRef} tabIndex={-1} className={wrapperClassName}>
        {confirmedPaid ? (
          <Alert
            variant="success"
            title="Payment already completed"
            closeable={false}
            className={alertClassName}
          >
            This enrolment has already been paid for and your payment is confirmed. Go to your dashboard to view your test.
          </Alert>
        ) : error ? (
          <Alert
            id={errorAlertId}
            variant={error.kind === 'already-paid' ? 'info' : 'error'}
            role="alert"
            title={error.title}
            closeable={false}
            className={alertClassName}
          >
            <>
              <p className={guidance ? 'm-0 mb-1.5 text-current' : 'm-0 text-current'}>
                {error.message}
              </p>
              {guidance && <p className="m-0 text-xs text-slate">{guidance}</p>}
              <PaymentErrorActions
                kind={error.kind}
                reference={displayReference}
                showDashboardLink={!onGoToDashboard}
                showSupportLink={false}
              />
            </>
          </Alert>
        ) : null}
      </div>
    );
  };

  const renderCommonReasons = (className: string) => (
    <div className={className}>
      <p className="text-xs font-semibold text-text-primary mb-1">
        Common reasons a card payment fails:
      </p>
      <ul className="list-disc pl-4 m-0 space-y-0.5 text-xs text-slate">
        {COMMON_PAYMENT_FAILURE_REASONS.map((reason) => (
          <li key={reason} className="mb-0">
            {reason}
          </li>
        ))}
      </ul>
    </div>
  );

  const renderReferenceAndSupport = (className: string) => (
    <div className={className}>
      <span className="text-xs text-slate">
        Payment reference: <span className="font-mono font-semibold text-text-primary">{displayReference}</span>
      </span>
      <a
        href={supportHref}
        className="text-xs font-semibold text-brand-primary underline hover:text-brand-primary-hover"
      >
        Contact support
      </a>
    </div>
  );

  if (embedded) {
    return (
      <div
        className={`flex flex-col gap-3 p-4 mt-3 rounded-md border ${
          isAlreadyPaidState
            ? 'bg-surface-light border-border-default'
            : 'bg-surface-error-light border-brand-red/30'
        }`}
      >
        <div>
          <div role={error || confirmedPaid ? undefined : 'alert'}>
            <p
              className={`text-sm font-bold mb-1 ${
                isAlreadyPaidState ? 'text-text-primary' : 'text-brand-red'
              }`}
            >
              {isAlreadyPaidState ? 'Payment status update' : title}
            </p>
            {showNotChargedReassurance && (
              <p className="text-xs font-semibold text-text-primary mb-1">
                You haven&apos;t been charged.
              </p>
            )}
            <p className="text-xs text-slate mb-3">{description}</p>
          </div>
          {renderCommonReasons('mb-3 text-left')}
          <div className="flex flex-wrap gap-2.5">
            <Button
              variant="primary"
              size="medium"
              disabled={recoveryDisabled}
              aria-busy={submitting}
              aria-describedby={error ? errorAlertId : undefined}
              onClick={() => handleRecoveryAction('retry-same-card')}
            >
              Try again
            </Button>
            <Button
              variant="outline"
              size="medium"
              disabled={recoveryDisabled}
              aria-busy={submitting}
              aria-describedby={error ? errorAlertId : undefined}
              onClick={() => handleRecoveryAction('different-card')}
            >
              Use a different payment method
            </Button>
          </div>
          <p className="text-xs text-slate mt-2.5 mb-2">
            Card payments only. Using a different payment method lets you retry with another card.
          </p>
          {renderReferenceAndSupport('flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-red/15')}
        </div>

        {renderInlineFeedback('outline-none', 'text-left')}
      </div>
    );
  }

  return (
    <Card bordered padding="lg" className="w-full max-w-[550px] border-border-subtle shadow-card!">
      <div className="flex flex-col items-center text-center">
        <div
          className={`w-12 h-12 rounded-full flex items-center justify-center mb-4 ${
            isAlreadyPaidState ? 'bg-surface-brand text-brand-primary' : 'bg-surface-error-light text-brand-red'
          }`}
          aria-hidden="true"
        >
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
              clipRule="evenodd"
            />
          </svg>
        </div>

        <div role={error || confirmedPaid ? undefined : 'alert'}>
          <span
            className={`text-xs font-bold uppercase tracking-wider mb-1 block ${
              isAlreadyPaidState ? 'text-brand-primary' : 'text-brand-red'
            }`}
          >
            {isAlreadyPaidState ? 'Payment status' : 'Payment unsuccessful'}
          </span>

          <h1
            id={resolvedHeadingId}
            className={`text-[20px] font-black mb-2 ${
              isAlreadyPaidState ? 'text-ink' : 'text-brand-red'
            }`}
          >
            {isAlreadyPaidState ? 'Payment status update' : title}
          </h1>
          {showNotChargedReassurance && (
            <p className="text-[13px] font-semibold text-text-primary mb-2">
              You haven&apos;t been charged.
            </p>
          )}
          <p className="text-[13px] text-slate mb-4">{description}</p>
        </div>

        {renderCommonReasons('w-full text-left bg-surface-light border border-border-subtle rounded-md p-3.5 mb-5')}

        <div className="w-full flex flex-col gap-2.5">
          <Button
            variant="primary"
            size="medium"
            fullWidth
            disabled={recoveryDisabled}
            aria-busy={submitting}
            aria-describedby={error ? errorAlertId : undefined}
            onClick={() => handleRecoveryAction('retry-same-card')}
          >
            Try again
          </Button>
          <Button
            variant="outline"
            size="medium"
            fullWidth
            disabled={recoveryDisabled}
            aria-busy={submitting}
            aria-describedby={error ? errorAlertId : undefined}
            onClick={() => handleRecoveryAction('different-card')}
          >
            Use a different payment method
          </Button>
          {onGoToDashboard && (
            <Button variant="secondary" size="medium" fullWidth onClick={onGoToDashboard}>
              Back to dashboard
            </Button>
          )}
        </div>

        <p className="text-xs text-slate mt-4 mb-3">
          Card payments only. Using a different payment method lets you retry with another card.
        </p>

        {renderReferenceAndSupport('w-full flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-border-subtle text-left')}

        {renderInlineFeedback('w-full outline-none', 'w-full text-left mt-4')}
      </div>
    </Card>
  );
}
