import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { loadStripe } from '@stripe/stripe-js';
import { EmbeddedCheckoutProvider, EmbeddedCheckout } from '@stripe/react-stripe-js';
import { Button } from '@components/common/Button';
import { Card } from '@components/common/Card';
import { EnrolmentService } from '@services';
import type { PaymentSession } from '@services/enrolment';
import type { Product } from '@types';
import {
  PENDING_ENROLMENT_KEY,
  buildSupportMailtoHref,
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
  const hasInitializedCheckout = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const mountStripeCheckout = async (session: PaymentSession) => {
    try {
      const stripe = await loadStripe(session.publishableKey);
      if (!isMountedRef.current) {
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
        setError(mapPaymentApiError(null));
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

    let createdEnrolmentId: string;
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

      createdEnrolmentId = enrolment.id;
      setActiveEnrolmentId(createdEnrolmentId);
      // Record enrolment id so PurchaseReturn can verify it and page refresh avoids duplicate creation.
      sessionStorage.setItem(PENDING_ENROLMENT_KEY, createdEnrolmentId);
      navigate('/checkout', {
        replace: true,
        state: { product, enrolmentId: createdEnrolmentId },
      });
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }
      setError(mapPaymentApiError(err));
      setLoading(false);
      return;
    }

    try {
      const session = await EnrolmentService.createPaymentSession(createdEnrolmentId);

      if (!isMountedRef.current) {
        return;
      }

      if (!session) {
        setError(mapPaymentApiError(null));
        setLoading(false);
        return;
      }

      await mountStripeCheckout(session);
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }
      const mapped = mapPaymentApiError(err);
      if (mapped.kind === 'already-paid') {
        sessionStorage.removeItem(PENDING_ENROLMENT_KEY);
      }
      setError(mapped);
      setLoading(false);
    }
  };

  // Show loading state
  if (loading && !error) {
    return (
      <div className="max-w-[900px] mx-auto pb-12 px-4 sm:px-6 md:px-4">
        <div className="max-w-[600px]">
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-brand-primary border-t-transparent mb-4"></div>
            <p className="text-[14px] text-slate">Setting up your test purchase...</p>
            <p className="text-[12px] text-slate mt-2">Please wait while we create your enrolment and payment session</p>
          </div>
        </div>
      </div>
    );
  }

  // Show error state
  if (error) {
    return (
      <div className="max-w-[900px] mx-auto pb-12 px-4 sm:px-6 md:px-4">
        <div className="max-w-[600px]">
          <div className="bg-surface-error-light border-2 border-surface-error-light rounded-2xl p-6 md:p-8 mb-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-surface-error-light flex items-center justify-center flex-shrink-0 text-brand-red">
                <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
              </div>
              <div className="flex-1">
                <h2 className="text-[18px] font-black text-brand-red mb-2">
                  {error.title}
                </h2>
                <p className="text-[14px] text-brand-red mb-4">
                  {error.message}
                </p>
                {missingProduct ? (
                  <button
                    onClick={() => navigate('/book', { replace: true })}
                    className="inline-block px-6 py-2 rounded-lg bg-brand-primary text-white text-[13px] font-black no-underline hover:opacity-90 transition"
                  >
                    Back to test selection
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      onClick={() => navigate('/dashboard', { replace: true })}
                      className="inline-block px-6 py-2 rounded-lg bg-brand-primary text-white text-[13px] font-black no-underline hover:opacity-90 transition"
                    >
                      Go to Dashboard
                    </button>
                    {error.kind === 'duplicate-account' && (
                      <a
                        href={buildSupportMailtoHref(
                          activeEnrolmentId ??
                            (location.state as CheckoutLocationState | null)?.enrolmentId
                        )}
                        className="text-[13px] font-bold text-brand-primary underline hover:text-brand-primary-hover"
                      >
                        Contact support
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Use selectedProduct state for pricing display
  if (!selectedProduct) {
    return (
      <div className="max-w-[900px] mx-auto pb-12 px-4 sm:px-6 md:px-4">
        <div className="max-w-[600px]">
          <p className="text-slate text-center py-8">Loading...</p>
        </div>
      </div>
    );
  }

  // Get the fee for Australia (or first available fee)
  const ausFee = selectedProduct.fees.find((f: { country: string }) => f.country === 'AUS') || selectedProduct.fees[0];
  const price = ausFee?.basePrice ?? 89;
  const currency = ausFee?.currency ?? 'AUD';

  return (
    <>
      <div className="max-w-[900px] mx-auto pb-12 px-4 sm:px-6 md:px-4">
        <div className="max-w-[600px]">

          {/* Order Summary Card */}
          <Card 
            bordered={true}
            padding="lg"
            shadow="sm"
            className="bg-surface-brand border-accent-yellow mb-8"
          >
            <div className="flex items-start justify-between mb-2">
              <div>
                <span className="text-[15px] font-bold text-ink">
                  {selectedProduct.name}
                </span>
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
                    <span className="text-brand-primary font-black">✓</span>
                    <span>{f}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          {/* Payment Form Section */}
          <div className="mb-8">
            <h2 className="text-[16px] font-black text-ink mb-6">
              Payment information
            </h2>

            {/* Stripe Embedded Checkout */}
            {paymentReady && stripePromise && clientSecret ? (
              <EmbeddedCheckoutProvider stripe={stripePromise} options={{ clientSecret }}>
                <EmbeddedCheckout />
              </EmbeddedCheckoutProvider>
            ) : (
              <div className="text-center py-8">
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
