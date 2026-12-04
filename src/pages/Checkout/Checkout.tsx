import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { loadStripe } from '@stripe/stripe-js';
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from '@stripe/react-stripe-js';
import { Button } from '@components/common/Button';
import { Card } from '@components/common/Card';
import PaymentErrorActions from '@components/PaymentErrorActions';
import { EnrolmentService } from '@services';
import type { Enrolment, PaymentSession } from '@services/enrolment';
import type { Product } from '@types';
import {
  PENDING_ENROLMENT_KEY,
  getPaymentErrorGuidance,
  isPaymentCompleted,
  mapPaymentApiError,
  mapStripeLoadError,
  toCheckoutProduct,
  type PaymentUiError,
} from '@utils/paymentErrors';

const CHECKOUT_FEATURES = [
  'A clear score, mapped to CEFR',
  'Reviewed by certified assessors',
  'Accepted by institutions around the globe',
  'Certified in days',
];

function getCheckoutErrorEyebrow(kind: PaymentUiError['kind']): string {
  switch (kind) {
    case 'purchase-limit':
      return '30-day purchase limit';
    case 'already-paid':
      return 'Payment status';
    case 'duplicate-account':
      return 'Account verification';
    case 'unauthorized':
      return 'Session expired';
    case 'rate-limit':
      return 'Too many attempts';
    case 'network':
      return 'Connection issue';
    default:
      return 'Checkout notice';
  }
}

export { PENDING_ENROLMENT_KEY };

interface CheckoutLocationState {
  product?: Product;
  enrolmentId?: string;
  paymentSession?: PaymentSession;
  isRecovery?: boolean;
}

export default function Checkout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<PaymentUiError | null>(null);
  const [missingProduct, setMissingProduct] = useState<boolean>(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [stripePromise, setStripePromise] = useState<Awaited<ReturnType<typeof loadStripe>> | null>(null);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [paymentReady, setPaymentReady] = useState<boolean>(false);
  const [activeEnrolmentId, setActiveEnrolmentId] = useState<string | undefined>(undefined);
  const [paidSuccessEnrolment, setPaidSuccessEnrolment] = useState<Enrolment | null>(null);
  const hasInitializedCheckout = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);
  const errorRef = useRef<HTMLDivElement>(null);
  const paidSuccessRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (error) {
      errorRef.current?.focus();
    } else if (paidSuccessEnrolment) {
      paidSuccessRef.current?.focus();
    }
  }, [error, paidSuccessEnrolment]);

  const mountStripeCheckout = async (session: PaymentSession) => {
    try {
      const stripe = await loadStripe(session.publishableKey);
      if (!isMountedRef.current) {
        return;
      }
      if (!stripe) {
        setError(mapStripeLoadError());
        setLoading(false);
        return;
      }
      setStripePromise(stripe);
      setClientSecret(session.clientSecret);
      setPaymentReady(true);
      setLoading(false);
    } catch {
      if (!isMountedRef.current) {
        return;
      }
      setError(mapStripeLoadError());
      setLoading(false);
    }
  };

  useEffect(() => {
    if (hasInitializedCheckout.current) {
      return;
    }

    const state = location.state as CheckoutLocationState | null;
    const product = state?.product;

    // Recovery flow: mount Stripe Embedded Checkout using the session created for an existing
    // enrolment, then strip the secret from history state so page refresh cannot create another session.
    if (state?.paymentSession) {
      const session = state.paymentSession;
      const recoveryEnrolmentId = state.enrolmentId || session.enrolmentId;
      if (!recoveryEnrolmentId || !session.clientSecret || !session.publishableKey) {
        setLoading(false);
        setError({
          kind: 'validation',
          title: 'Unable to complete payment',
          message: 'Failed to load checkout. The payment session is incomplete. Please check your dashboard before trying again.',
          canStartNewPurchase: false,
        });
        return;
      }

      hasInitializedCheckout.current = true;
      const resolvedProduct = product ?? toCheckoutProduct();
      setActiveEnrolmentId(recoveryEnrolmentId);
      setSelectedProduct(resolvedProduct);
      setLoading(true);
      setError(null);
      setMissingProduct(false);
      sessionStorage.setItem(PENDING_ENROLMENT_KEY, recoveryEnrolmentId);
      navigate('/checkout', {
        replace: true,
        state: {
          product: resolvedProduct,
          enrolmentId: recoveryEnrolmentId,
          isRecovery: true,
        },
      });
      void mountStripeCheckout(session);
      return;
    }

    // Prevent creating duplicate enrolments or payment sessions if the page is refreshed.
    if (state?.enrolmentId) {
      setActiveEnrolmentId(state.enrolmentId);
      if (product) {
        setSelectedProduct(product);
      }
      setError(
        state.isRecovery
          ? {
              kind: 'unknown',
              title: 'Payment attempt already started',
              message:
                'Your payment retry session cannot be resumed after refreshing this page. Please check your dashboard before trying again.',
              canStartNewPurchase: false,
            }
          : {
              kind: 'unknown',
              title: 'Checkout already started',
              message:
                'You have already started payment for this test. Please check your dashboard before attempting another purchase.',
              canStartNewPurchase: false,
            }
      );
      return;
    }

    if (!product) {
      setMissingProduct(true);
      setError({
        kind: 'validation',
        title: 'Failed to load checkout',
        message: 'No product selected for purchase',
        canStartNewPurchase: true,
      });
      return;
    }

    setSelectedProduct(product);
    hasInitializedCheckout.current = true;
    void startCheckout(product);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const startCheckout = async (product: Product) => {
    setLoading(true);
    setError(null);
    setMissingProduct(false);
    setPaidSuccessEnrolment(null);

    let resolvedEnrolmentId: string;

    try {
      const enrolment = await EnrolmentService.createEnrolment({
        productId: product.id,
      });

      if (!isMountedRef.current) {
        return;
      }

      if (!enrolment) {
        setError(mapPaymentApiError(null));
        setLoading(false);
        return;
      }

      resolvedEnrolmentId = enrolment.id;
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }
      setError(mapPaymentApiError(err));
      setLoading(false);
      return;
    }

    setActiveEnrolmentId(resolvedEnrolmentId);
    // Record enrolment id so PurchaseReturn can verify it and page refresh avoids duplicate creation.
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, resolvedEnrolmentId);
    navigate('/checkout', {
      replace: true,
      state: { product, enrolmentId: resolvedEnrolmentId },
    });

    try {
      const session = await EnrolmentService.createPaymentSession(resolvedEnrolmentId);

      if (!isMountedRef.current) {
        return;
      }

      if (!session) {
        setError(mapPaymentApiError(null));
        setLoading(false);
        return;
      }

      if (!session.clientSecret || !session.publishableKey) {
        setError({
          kind: 'validation',
          title: 'Unable to start checkout',
          message: 'Initializing payment form. The payment service did not return the information required to open checkout.',
          canStartNewPurchase: true,
        });
        setLoading(false);
        return;
      }

      await mountStripeCheckout(session);
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }
      const mapped = mapPaymentApiError(err);
      const errorStatus = (err as { status?: number } | null)?.status;
      if (mapped.kind === 'already-paid' || errorStatus === 409) {
        sessionStorage.removeItem(PENDING_ENROLMENT_KEY);
        if (typeof EnrolmentService.getEnrolments === 'function') {
          try {
            const refreshed = (await EnrolmentService.getEnrolments()) ?? [];
            if (!isMountedRef.current) {
              return;
            }
            const paidMatch = refreshed.find(
              (e) => e.id === resolvedEnrolmentId && isPaymentCompleted(e)
            );
            if (paidMatch) {
              setPaidSuccessEnrolment(paidMatch);
              setLoading(false);
              return;
            }
          } catch {
            if (!isMountedRef.current) {
              return;
            }
          }
        }
      }
      setError(mapped);
      setLoading(false);
    }
  };

  // Show loading state
  if (loading && !error && !paidSuccessEnrolment) {
    return (
      <div className="max-w-[900px] mx-auto pb-12 px-4 sm:px-6 md:px-0">
        <div
          role="status"
          aria-live="polite"
          aria-busy="true"
          className="bg-white border-[1.5px] border-border-default rounded-[20px] shadow-[0_12px_32px_rgba(35,45,63,0.06)] text-center py-14 px-6"
        >
          <div
            aria-hidden="true"
            className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-brand-primary border-t-transparent mb-4"
          ></div>
          <p className="text-[15px] font-bold text-ink m-0">Setting up your test purchase...</p>
          <p className="text-[13px] text-slate mt-2 mb-0">
            Please wait while we create your enrolment and payment session
          </p>
        </div>
      </div>
    );
  }

  // Show paid/success state when 409 refresh confirms payment.status === COMPLETED
  if (paidSuccessEnrolment) {
    return (
      <div className="max-w-[900px] mx-auto pb-12 px-4 sm:px-6 md:px-0">
        <div
          ref={paidSuccessRef}
          role="status"
          aria-live="polite"
          aria-labelledby="checkout-paid-heading"
          tabIndex={-1}
          className="bg-white border-[1.5px] border-border-default border-t-4 border-t-success rounded-[20px] shadow-[0_14px_38px_rgba(35,45,63,0.08)] overflow-hidden outline-none"
        >
          <div className="p-6 sm:p-8 lg:p-10 flex flex-col sm:flex-row sm:items-start gap-5">
            <div className="w-14 h-14 rounded-2xl bg-surface-success-light border border-success/20 flex items-center justify-center flex-shrink-0 text-success">
              <svg
                aria-hidden="true"
                focusable="false"
                className="w-7 h-7"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.09em] text-success mb-1.5 m-0">
                Payment confirmed
              </p>
              <h2
                id="checkout-paid-heading"
                className="text-[clamp(21px,2.5vw,26px)] font-bold leading-[1.2] text-ink mb-2.5 font-['Farro',sans-serif]"
              >
                Payment already completed
              </h2>
              <p className="text-[15px] text-slate leading-[1.65] m-0">
                This enrolment has already been paid for and your payment is confirmed. No duplicate charge or new enrolment was created.
              </p>
            </div>
          </div>
          <div className="px-6 sm:px-8 lg:px-10 py-4.5 border-t border-border-subtle bg-[#fcfcfb] flex flex-wrap items-center justify-between gap-3">
            <p className="hidden sm:block text-[12px] text-slate m-0">
              View your confirmed test status and next steps on your dashboard.
            </p>
            <button
              type="button"
              onClick={() => navigate('/dashboard', { replace: true })}
              className="inline-flex items-center justify-center min-h-[42px] px-5 py-2.5 rounded-[10px] bg-brand-primary text-white text-[13px] font-bold hover:bg-brand-primary-hover transition-colors cursor-pointer sm:ml-auto"
            >
              Go to Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Show error state
  if (error) {
    const isAlreadyPaidError = error.kind === 'already-paid';
    const guidance = getPaymentErrorGuidance(error);
    const eyebrow = getCheckoutErrorEyebrow(error.kind);
    const errorReference =
      activeEnrolmentId ?? (location.state as CheckoutLocationState | null)?.enrolmentId;

    return (
      <div className="max-w-[900px] mx-auto pb-12 px-4 sm:px-6 md:px-0">
        <div
          ref={errorRef}
          role="alert"
          aria-labelledby="checkout-error-heading"
          tabIndex={-1}
          className={`bg-white border-[1.5px] ${
            isAlreadyPaidError
              ? 'border-accent-yellow border-t-4 border-t-brand-primary'
              : 'border-border-default border-t-4 border-t-brand-red'
          } rounded-[20px] shadow-[0_14px_38px_rgba(35,45,63,0.08)] overflow-hidden outline-none`}
        >
          <div className="p-6 sm:p-8 lg:p-10 flex flex-col sm:flex-row sm:items-start gap-5">
            <div
              className={`w-14 h-14 rounded-2xl border flex items-center justify-center flex-shrink-0 ${
                isAlreadyPaidError
                  ? 'bg-surface-brand border-accent-yellow text-brand-primary'
                  : 'bg-[#FEF2F2] border-brand-red/15 text-brand-red'
              }`}
            >
              {isAlreadyPaidError ? (
                <svg
                  aria-hidden="true"
                  focusable="false"
                  className="w-7 h-7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.5}
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              ) : (
                <svg
                  aria-hidden="true"
                  focusable="false"
                  className="w-7 h-7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  viewBox="0 0 24 24"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01" />
                </svg>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <p
                className={`text-[11px] font-bold uppercase tracking-[0.09em] mb-1.5 m-0 ${
                  isAlreadyPaidError ? 'text-brand-primary' : 'text-brand-red'
                }`}
              >
                {eyebrow}
              </p>
              <h2
                id="checkout-error-heading"
                className="text-[clamp(21px,2.5vw,26px)] font-bold leading-[1.2] text-ink mb-2.5 font-['Farro',sans-serif]"
              >
                {error.title}
              </h2>
              <p className="text-[15px] text-slate leading-[1.65] m-0">
                {error.message}
              </p>

              {guidance && (
                <div className="mt-4 rounded-[12px] bg-surface-subtle border border-border-subtle px-4 py-3 flex items-start gap-2.5">
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center justify-center w-[19px] h-[19px] flex-shrink-0 rounded-full bg-white border border-border-default text-slate text-[11px] font-black mt-0.5"
                  >
                    i
                  </span>
                  <p className="text-[13px] text-slate leading-[1.55] m-0">{guidance}</p>
                </div>
              )}
            </div>
          </div>

          <div className="px-6 sm:px-8 lg:px-10 py-4.5 border-t border-border-subtle bg-[#fcfcfb] flex flex-wrap items-center justify-between gap-3">
            {missingProduct ? (
              <button
                type="button"
                onClick={() => navigate('/book', { replace: true })}
                className="inline-flex items-center justify-center min-h-[42px] px-5 py-2.5 rounded-[10px] bg-brand-primary text-white text-[13px] font-bold hover:bg-brand-primary-hover transition-colors cursor-pointer"
              >
                Back to test selection
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => navigate('/dashboard', { replace: true })}
                  className="inline-flex items-center justify-center min-h-[42px] px-5 py-2.5 rounded-[10px] bg-brand-primary text-white text-[13px] font-bold hover:bg-brand-primary-hover transition-colors cursor-pointer"
                >
                  Go to Dashboard
                </button>
                <PaymentErrorActions
                  kind={error.kind}
                  reference={errorReference}
                  showSupportLink={error.kind === 'duplicate-account'}
                  className="flex flex-wrap items-center gap-3"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Use selectedProduct state for pricing display
  if (!selectedProduct) {
    return (
      <div className="max-w-[900px] mx-auto pb-12 px-4 sm:px-6 md:px-0">
        <div className="bg-white border-[1.5px] border-border-default rounded-[20px] py-12 px-6 text-center">
          <p role="status" aria-live="polite" aria-busy="true" className="text-slate m-0">
            Loading...
          </p>
        </div>
      </div>
    );
  }

  // Product name and fee come from the public products API or enrolment snapshot.
  const selectedFee =
    selectedProduct.fees.find((fee) => fee.country === 'AUS') ?? selectedProduct.fees[0];
  const price =
    selectedFee && Number.isFinite(selectedFee.basePrice)
      ? selectedFee.basePrice
      : null;
  const currency = selectedFee?.currency;
  const priceLabel = price !== null && currency ? `$${price} ${currency}` : 'Price unavailable';

  return (
    <>
      <div className="max-w-[900px] mx-auto pb-12 px-4 sm:px-6 md:px-0">
        <div className="max-w-[600px]">
          {/* Loading state while Stripe is initializing */}
          {!paymentReady && (
            <div role="status" aria-live="polite" aria-busy="true" className="text-center py-8">
              <div
                aria-hidden="true"
                className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-brand-primary border-t-transparent mb-4"
              ></div>
              <p className="text-[15px] font-bold text-ink m-0">Setting up your payment...</p>
              <p className="text-[13px] text-slate mt-2 mb-0">
                Please wait while we prepare your secure payment form
              </p>
            </div>
          )}

          {paymentReady && (
            <div
              data-testid="checkout-test-summary"
              className="mb-6 rounded-[15px] border border-[#F8D98B] bg-white px-8 py-6 shadow-[0_4px_16px_rgba(35,45,63,0.06)]"
            >
              <div className="flex items-start justify-between gap-4">
                <h2 className="m-0 text-[20px] font-black leading-7 text-ink">
                  {selectedProduct.name}
                </h2>
                <p className="m-0 whitespace-nowrap text-[20px] font-black leading-7 text-ink">
                  {priceLabel}
                </p>
              </div>
              <span className="text-[18px] font-black text-ink">${price} {currency}</span>
            </div>
            <div className="text-[13px] text-slate mb-4">
              ONE TIME TEST · UP TO 80 MINS · Results in 48 hours
            </div>
            <div className="border-t border-accent-yellow pt-4">
              <div className="text-[13px] text-slate flex flex-col gap-2.5">
                {CHECKOUT_FEATURES.map((f) => (
                  <div key={f} className="flex items-center gap-2.5">
                    <span aria-hidden="true" className="text-brand-primary font-black">✓</span>
                    <span>{f}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Payment Form Section */}
          <div className="mb-8">
            <h2 className="text-[16px] font-black text-ink mb-6">
              Payment information
            </h2>

            {/* Stripe Embedded Checkout */}
            {paymentReady && stripePromise && clientSecret ? (
              <EmbeddedCheckoutProvider
                key={clientSecret}
                stripe={stripePromise}
                options={{ clientSecret }}
              >
                <EmbeddedCheckout />
              </EmbeddedCheckoutProvider>
            ) : (
              <div role="status" aria-live="polite" aria-busy="true" className="text-center py-8">
                <p className="text-[13px] text-slate">Initializing payment form...</p>
              </div>
            )}
          </div>

          {/* Terms Checkbox */}
          <div className="flex items-center gap-3 mb-6">
            <input
              type="checkbox"
              id="terms"
              className="w-4 h-4 cursor-pointer"
            />
            <label htmlFor="terms" className="text-[13px] text-slate cursor-pointer">
              I agree to the{' '}
              <span className="text-brand-primary font-bold">
                Terms of Service and Privacy Policy
              </span>
            </label>
          </div>

          {/* Pay Button - Hidden when Stripe Embedded Checkout is active */}
          {!paymentReady && (
            <>
              <Button
                variant="primary"
                size="lg"
                fullWidth
                type="button"
                className="mb-3"
              >
                Pay ${price} {currency}
              </Button>
              <p className="text-[12px] text-slate text-center">
                CONDITIONS APPLY · Secure payment
              </p>
            </>
          )}
        </div>
      </div>
    </>
  );
}
