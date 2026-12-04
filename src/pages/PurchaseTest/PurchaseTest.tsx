import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getProducts } from '@services/product';
import { createPaymentSession, getEnrolments, retryFailedPayment } from '@services/enrolment';
import { PaymentStatus } from '@services/enrolment/types/shared.types';
import type { Product } from '@types';
import type { Enrolment } from '@services/enrolment';
import { Alert } from '@components/common/Alert';
import { Button } from '@components/common/Button';
import DuplicatePurchaseWarningModal from '@components/DuplicatePurchaseWarningModal/DuplicatePurchaseWarningModal';
import PaymentErrorActions from '@components/PaymentErrorActions';
import PaymentFailureCard from '@components/PaymentFailureCard';
import {
  PENDING_ENROLMENT_KEY,
  findExistingUnpaidEnrolmentForProduct,
  formatDisplayDate,
  getPaymentErrorGuidance,
  getTestWindowStatus,
  isPaymentCompleted,
  isRetryDisabledForError,
  mapPaymentApiError,
  resolveLastAttemptDate,
  toCheckoutProduct,
  type PaymentUiError,
} from '@utils/paymentErrors';

const faqs = [
  { q: 'How long is the test?', a: '~80 minutes, uninterrupted. Four skills: Reading, Listening, Writing, and Speaking in one sitting.' },
  { q: 'When do I get my results?', a: 'Results are ready within 48 hours, reviewed by certified human assessors.' },
  { q: 'How many times can I take the test?', a: 'You can only take this test once per purchase. Practice tests are available for free.' },
  { q: 'Where is the test accepted?', a: 'Over 2,000 institutions and organisations worldwide.' },
];

const TEST_FEATURES = ['Four skills, one sitting', 'Results in 48 hours', 'Certified in days', 'Recognised worldwide'];
const PRACTICE_FEATURES = [
  'Practise all four skills',
  'Get an estimated score',
  'Complete the test in your own time',
  'Feel more confident on test day',
];

/** Returns true when the enrolment is paid and the test has not yet been taken / window not expired. */
function isPaidAndUntaken(enrolment: Enrolment): boolean {
  if (!isPaymentCompleted(enrolment)) return false;
  if (enrolment.status === 'COMPLETED') return false;
  const { isExpired, hasInvalidOrMissingExpiry } = getTestWindowStatus(
    enrolment.testWindow,
    enrolment.status,
    new Date()
  );
  return !isExpired && !hasInvalidOrMissingExpiry;
}

export default function PurchaseTest() {
  const navigate = useNavigate();
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [productsError, setProductsError] = useState<PaymentUiError | null>(null);
  const [enrolments, setEnrolments] = useState<Enrolment[]>([]);
  const [existingEnrolment, setExistingEnrolment] = useState<Enrolment | null>(null);
  const [showDuplicateWarning, setShowDuplicateWarning] = useState(false);
  const [enrolmentCheckDone, setEnrolmentCheckDone] = useState(false);
  const [ctaSubmitting, setCtaSubmitting] = useState(false);
  const [recoveryCardBusy, setRecoveryCardBusy] = useState(false);
  const [ctaError, setCtaError] = useState<PaymentUiError | null>(null);
  const [terminalCardError, setTerminalCardError] = useState<PaymentUiError | null>(null);
  const [purchaseBlockedByLimit, setPurchaseBlockedByLimit] = useState(false);
  const [paidRecoveryEnrolment, setPaidRecoveryEnrolment] = useState<Enrolment | null>(null);
  const isMountedRef = useRef(true);
  const ctaInFlightRef = useRef(false);
  const ctaErrorRef = useRef<HTMLDivElement>(null);
  const paidRecoveryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (ctaError) {
      ctaErrorRef.current?.focus();
    }
  }, [ctaError]);

  useEffect(() => {
    if (paidRecoveryEnrolment) {
      paidRecoveryRef.current?.focus();
    }
  }, [paidRecoveryEnrolment]);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      setProductsError(null);
      const fetchedProducts = await getProducts();
      if (isMountedRef.current) {
        setProducts(fetchedProducts);
      }
    } catch (err) {
      console.error('Failed to fetch products:', err);
      if (isMountedRef.current) {
        setProductsError(mapPaymentApiError(err));
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void fetchProducts();
  }, []);

  // Check for existing paid untaken tests (MSP-2860) and unpaid enrolments (T23 / R4.1)
  useEffect(() => {
    const checkExistingEnrolment = async () => {
      try {
        const fetched = (await getEnrolments()) ?? [];
        if (!isMountedRef.current) {
          return;
        }

        setEnrolments(fetched);
        const paid = fetched.find(isPaidAndUntaken) ?? null;
        setExistingEnrolment(paid);
        if (paid) {
          setShowDuplicateWarning(true);
        }

        setEnrolments(fetched);
        const paid = fetched.find(isPaidAndUntaken) ?? null;
        setExistingEnrolment(paid);
      } catch {
        // Non-blocking — if the check fails (e.g. not yet logged in), proceed normally
      } finally {
        if (isMountedRef.current) {
          setEnrolmentCheckDone(true);
        }
      }
    };

    checkExistingEnrolment();
  }, []);

  // Filter only active products
  const activeProducts = products.filter((p: Product) => p.status === 'ACTIVE');

  // Use first active product for pricing display (error if no products)
  const displayProduct = activeProducts[0];

  if (loading) {
    return (
      <div className="max-w-[900px] mx-auto pb-12">
        <p role="status" aria-live="polite" className="text-slate text-center py-8">Loading products...</p>
      </div>
    );
  }

  if (productsError) {
    const productGuidance = getPaymentErrorGuidance(productsError);
    return (
      <div className="max-w-[900px] mx-auto pb-12">
        <div
          role="alert"
          className="bg-surface-error-light border-2 border-surface-error-light rounded-2xl p-6 md:p-8"
        >
          <h2 className="text-[18px] font-black text-brand-red mb-2">{productsError.title}</h2>
          <p className={`text-[14px] text-brand-red ${productGuidance ? 'mb-2' : 'mb-4'}`}>
            {productsError.message}
          </p>
          {productGuidance && <p className="text-[13px] text-slate mb-4">{productGuidance}</p>}
          <div className="flex flex-wrap items-center gap-3">
            {!isRetryDisabledForError(productsError) && (
              <Button variant="primary" size="medium" onClick={() => void fetchProducts()}>
                Try again
              </Button>
            )}
            <PaymentErrorActions
              kind={productsError.kind}
              showDashboardLink
              showSupportLink={productsError.kind === 'duplicate-account'}
              className="flex flex-wrap items-center gap-3"
            />
          </div>
        </div>
      </div>
    );
  }

  if (!displayProduct) {
    return (
      <div className="max-w-[900px] mx-auto pb-12">
        <p role="status" aria-live="polite" className="text-slate text-center py-8">No products available.</p>
      </div>
    );
  }

  // Get the fee for Australia (or first available fee)
  const ausFee = displayProduct.fees.find((f: { country: string }) => f.country === 'AUS') || displayProduct.fees[0];
  const price = ausFee?.basePrice ?? 89;
  const currency = ausFee?.currency ?? 'AUD';

  const handleAlreadyPaidRecovery = async (
    enrolmentId: string,
    fallbackError?: PaymentUiError
  ): Promise<boolean> => {
    if (sessionStorage.getItem(PENDING_ENROLMENT_KEY) === enrolmentId) {
      sessionStorage.removeItem(PENDING_ENROLMENT_KEY);
    }

    try {
      const refreshed = (await getEnrolments()) ?? [];
      if (!isMountedRef.current) {
        return false;
      }

      setEnrolments(refreshed);
      setExistingEnrolment(refreshed.find(isPaidAndUntaken) ?? null);

      const refreshedEnrolment = refreshed.find((e) => e.id === enrolmentId) ?? null;
      if (refreshedEnrolment && isPaymentCompleted(refreshedEnrolment)) {
        setCtaError(null);
        setPaidRecoveryEnrolment(refreshedEnrolment);
        return true;
      }
    } catch {
      if (!isMountedRef.current) {
        return false;
      }
    }

    if (fallbackError) {
      setCtaError(fallbackError);
    }
    return false;
  };

  const handleAlreadyPaidRecovery = async (
    enrolmentId: string,
    fallbackError?: PaymentUiError
  ): Promise<boolean> => {
    if (sessionStorage.getItem(PENDING_ENROLMENT_KEY) === enrolmentId) {
      sessionStorage.removeItem(PENDING_ENROLMENT_KEY);
    }

    try {
      const refreshed = (await getEnrolments()) ?? [];
      if (!isMountedRef.current) {
        return false;
      }

      setEnrolments(refreshed);
      setExistingEnrolment(refreshed.find(isPaidAndUntaken) ?? null);

      const refreshedEnrolment = refreshed.find((e) => e.id === enrolmentId) ?? null;
      if (refreshedEnrolment && isPaymentCompleted(refreshedEnrolment)) {
        setCtaError(null);
        setPaidRecoveryEnrolment(refreshedEnrolment);
        return true;
      }
    } catch {
      if (!isMountedRef.current) {
        return false;
      }
    }

    if (fallbackError) {
      setCtaError(fallbackError);
    }
    return false;
  };

  const handleContinueUnpaidEnrolment = async (enrolment: Enrolment) => {
    if (
      ctaInFlightRef.current ||
      recoveryCardBusy ||
      isPurchaseBlocked ||
      isRetryDisabledForError(ctaError) ||
      isRetryDisabledForError(terminalCardError)
    ) {
      return;
    }

    if (isPaymentCompleted(enrolment)) {
      setPaidRecoveryEnrolment(enrolment);
      return;
    }

    const currentStatus = enrolment.payment?.status;
    // Decision 2: never call /payments or resume a PENDING session from /book.
    if (currentStatus === PaymentStatus.PENDING) {
      return;
    }

    ctaInFlightRef.current = true;
    setCtaSubmitting(true);
    setCtaError(null);
    setPaidRecoveryEnrolment(null);

    try {
      const session =
        currentStatus === PaymentStatus.FAILED
          ? await retryFailedPayment(enrolment.id, 'retry-same-card', currentStatus)
          : await createPaymentSession(enrolment.id);

      if (!isMountedRef.current) {
        return;
      }

      if (!session?.clientSecret || !session?.publishableKey) {
        setCtaError(mapPaymentApiError(null));
        return;
      }

      const targetEnrolmentId = session.enrolmentId || enrolment.id;
      sessionStorage.setItem(PENDING_ENROLMENT_KEY, targetEnrolmentId);
      navigate('/checkout', {
        state: {
          enrolmentId: targetEnrolmentId,
          paymentSession: session,
          product: toCheckoutProduct(enrolment.product ?? displayProduct, enrolment.payment),
          isRecovery: true,
        },
      });
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }

      const mapped = mapPaymentApiError(err);
      if (mapped.kind === 'already-paid') {
        await handleAlreadyPaidRecovery(enrolment.id, mapped);
        return;
      }
      setCtaError(mapped);
    } finally {
      ctaInFlightRef.current = false;
      if (isMountedRef.current) {
        setCtaSubmitting(false);
      }
    }
  };

  const unpaidEnrolment = findExistingUnpaidEnrolmentForProduct(enrolments, displayProduct.id);
  const unpaidStatus = unpaidEnrolment?.payment?.status;
  const isUnpaidFailed = unpaidStatus === PaymentStatus.FAILED;
  const isUnpaidPending = unpaidStatus === PaymentStatus.PENDING;
  const isUnpaidExpired = unpaidStatus === PaymentStatus.EXPIRED;
  const unpaidLastAttemptLabel = unpaidEnrolment
    ? formatDisplayDate(
        resolveLastAttemptDate(unpaidEnrolment.payment, unpaidEnrolment.enrolmentDateTime)
      )
    : null;
  const isPurchaseBlocked = ctaError?.kind === 'purchase-limit' || purchaseBlockedByLimit;
  const isDuplicateAccountBlocked =
    ctaError?.kind === 'duplicate-account' ||
    terminalCardError?.kind === 'duplicate-account';
  const isCtaRetryDisabled =
    ctaSubmitting ||
    recoveryCardBusy ||
    isPurchaseBlocked ||
    isRetryDisabledForError(ctaError) ||
    isRetryDisabledForError(terminalCardError);
  const ctaGuidance = getPaymentErrorGuidance(ctaError);

  return (
    <>
      {/* Duplicate purchase warning modal - only show when user clicked purchase button */}
      {existingEnrolment && hasClickedPurchaseButtonRef.current && (
        <DuplicatePurchaseWarningModal
          isOpen={showDuplicateWarning}
          enrolment={existingEnrolment}
          onGoToTest={() => {
            setShowDuplicateWarning(false);
            navigate('/dashboard');
          }}
          onBuyAnother={() => {
            setShowDuplicateWarning(false);
            navigate('/checkout', { state: { product: displayProduct } });
          }}
        />
      )}
      <div className="max-w-[900px] mx-auto pb-12">
        {/* Paid confirmation after 409 refresh */}
        {paidRecoveryEnrolment && (
          <div ref={paidRecoveryRef} tabIndex={-1} className="mb-6 outline-none">
            <Alert variant="success" title="Payment already completed" closeable={false}>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className="m-0">
                  Your payment for this test has already been confirmed. No duplicate charge or new enrolment was created.
                </p>
                <Link
                  to="/dashboard"
                  className="inline-flex items-center justify-center min-h-10 px-4 py-2 rounded-lg bg-brand-primary text-white text-xs font-bold leading-5 no-underline whitespace-nowrap shrink-0 self-start sm:self-center transition-colors hover:bg-brand-primary-hover"
                >
                  Go to dashboard →
                </Link>
              </div>
            </Alert>
          </div>
        )}

        {/* Unpaid enrolment banners (FAILED / PENDING / EXPIRED / unstarted payment) */}
        {unpaidEnrolment && isUnpaidFailed && (
          <div className="bg-white rounded-lg border border-brand-primary/40 px-7 py-5 mb-6">
            <div>
              <h2 className="text-lg font-bold text-text-primary leading-7">
                {unpaidEnrolment.product?.name || displayProduct.name}
              </h2>
              <p className="text-sm text-text-secondary leading-5 pt-1 mb-0">
                {unpaidLastAttemptLabel ? `Last attempt ${unpaidLastAttemptLabel} · ` : ''}
                Payment failed
              </p>
            </div>
            <PaymentFailureCard
              enrolmentId={unpaidEnrolment.id}
              paymentReference={unpaidEnrolment.id}
              product={unpaidEnrolment.product ?? displayProduct}
              payment={unpaidEnrolment.payment}
              paymentStatus={unpaidEnrolment.payment?.status}
              onAlreadyPaid={(enrolmentId) => handleAlreadyPaidRecovery(enrolmentId)}
              onPurchaseLimitReached={() => setPurchaseBlockedByLimit(true)}
              onSubmittingChange={setRecoveryCardBusy}
              onTerminalError={setTerminalCardError}
              externalDisabled={
                ctaSubmitting || isPurchaseBlocked || isRetryDisabledForError(ctaError)
              }
              embedded
            />
          </div>
        )}

        {unpaidEnrolment && isUnpaidPending && (
          <div
            role="status"
            aria-live="polite"
            className="bg-white rounded-lg border border-brand-primary/40 px-7 py-5 mb-6"
          >
            <div>
              <h2 className="text-lg font-bold text-text-primary leading-7">
                {unpaidEnrolment.product?.name || displayProduct.name}
              </h2>
              <p className="text-sm text-text-secondary leading-5 pt-1 mb-0">
                {unpaidLastAttemptLabel ? `Last attempt ${unpaidLastAttemptLabel} · ` : ''}
                Payment pending
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5 p-4 mt-3 bg-surface-warning-light border border-accent-yellow rounded-md">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-text-primary mb-1">
                  Your previous payment is still pending
                </p>
                <p className="text-xs text-text-secondary mb-0">
                  Your previous test payment hasn&apos;t finished processing yet. Check your Dashboard for the latest status, or start a separate purchase below.
                </p>
              </div>
              <Link
                to="/dashboard"
                className="inline-flex items-center justify-center min-h-10 px-4 py-2 rounded-lg bg-brand-primary text-white text-xs font-bold leading-5 no-underline whitespace-nowrap shrink-0 self-start sm:self-center transition-colors hover:bg-brand-primary-hover"
              >
                Check on dashboard →
              </Link>
            </div>
          </div>
        )}

        {unpaidEnrolment && !isUnpaidFailed && !isUnpaidPending && (
          <div className="bg-white rounded-lg border border-brand-primary/40 px-7 py-5 mb-6">
            <div>
              <h2 className="text-lg font-bold text-text-primary leading-7">
                {unpaidEnrolment.product?.name || displayProduct.name}
              </h2>
              <p className="text-sm text-text-secondary leading-5 pt-1 mb-0">
                {unpaidLastAttemptLabel ? `Last attempt ${unpaidLastAttemptLabel} · ` : ''}
                {isUnpaidExpired ? 'Payment session expired' : 'Payment not completed'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-5 p-4 mt-3 bg-surface-warning-light border border-accent-yellow rounded-md">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-text-primary mb-1">
                  {isUnpaidExpired
                    ? 'Your previous checkout session expired'
                    : 'Complete your test purchase'}
                </p>
                <p className="text-xs text-text-secondary mb-0">
                  {isUnpaidExpired
                    ? 'Start a new Stripe checkout session using your existing test purchase without creating a duplicate enrolment, or start a separate purchase below.'
                    : 'Continue to Stripe Checkout using your existing test purchase without creating a duplicate enrolment, or start a separate purchase below.'}
                </p>
              </div>
              <Button
                variant="primary"
                size="medium"
                className="shrink-0 whitespace-nowrap self-start sm:self-center"
                disabled={isCtaRetryDisabled}
                aria-busy={ctaSubmitting}
                aria-describedby={ctaError ? 'book-cta-error' : undefined}
                onClick={() => handleContinueUnpaidEnrolment(unpaidEnrolment)}
              >
                {isUnpaidExpired ? 'Restart payment →' : 'Complete payment →'}
              </Button>
            </div>
          </div>
        )}

        {ctaError && (
          <div ref={ctaErrorRef} tabIndex={-1} className="mb-6 outline-none">
            <Alert
              id="book-cta-error"
              variant={ctaError.kind === 'already-paid' ? 'info' : 'error'}
              role="alert"
              title={ctaError.title}
              closeable={false}
            >
              <>
                <p className={ctaGuidance ? 'm-0 mb-1.5 text-current' : 'm-0 text-current'}>
                  {ctaError.message}
                </p>
                {ctaGuidance && <p className="m-0 text-xs text-slate">{ctaGuidance}</p>}
                <PaymentErrorActions
                  kind={ctaError.kind}
                  reference={unpaidEnrolment?.id}
                  showDashboardLink
                  showSupportLink={ctaError.kind === 'duplicate-account'}
                />
              </>
            </Alert>
          </div>
        )}

        {/* Hero Pricing Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-7">
          {/* Test Card */}
          <div className="bg-surface-brand rounded-[16px] px-8 py-7 text-ink border border-accent-yellow shadow-[0_4px_16px_rgba(0,0,0,0.08)] flex flex-col">
            <p className="text-[11px] font-bold text-ink uppercase tracking-[0.1em] mb-3">
              {displayProduct.name}
            </p>
            <div className="flex items-end gap-2 mb-1">
              <span className="text-[48px] font-black leading-[1] text-brand-primary">
                ${price}
              </span>
              <span className="text-[16px] text-slate pb-1.5">
                {currency}
              </span>
            </div>
            {displayProduct.description && (
              <p className="text-[13px] text-slate mb-6 leading-[1.6]">
                {displayProduct.description}
              </p>
            )}
            <div className="flex flex-col gap-2 mb-6 flex-1">
              {TEST_FEATURES.map((f) => (
                <div
                  key={f}
                  className="flex items-center gap-2 text-[13px] text-slate"
                >
                  <span className="text-brand-primary font-black">✓</span>
                  {f}
                </div>
              ))}
            </div>
            {!enrolmentCheckDone ? (
              <button
                type="button"
                disabled
                aria-busy="true"
                className="block text-center w-full py-3 rounded-[10px] border-none bg-brand-primary text-white text-[14px] font-black opacity-60 cursor-not-allowed"
              >
                Checking existing purchases...
              </button>
            ) : paidRecoveryEnrolment ? (
              <Link
                to="/dashboard"
                className="block text-center w-full py-3 rounded-[10px] border-none bg-brand-primary text-white text-[14px] font-black no-underline hover:opacity-90 transition-opacity"
              >
                Go to dashboard →
              </Link>
            ) : isPurchaseBlocked || isDuplicateAccountBlocked ? (
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled
                  className="block text-center w-full py-3 rounded-[10px] border-none bg-brand-primary text-white text-[14px] font-black opacity-60 cursor-not-allowed"
                >
                  {isPurchaseBlocked ? 'Purchase limit reached' : 'Purchase unavailable'}
                </button>
                <Link
                  to="/dashboard"
                  className="block text-center w-full py-2.5 rounded-[10px] border-[1.5px] border-brand-primary bg-white text-brand-primary text-[14px] font-bold no-underline hover:bg-surface-brand transition-colors"
                >
                  View your tests on Dashboard →
                </Link>
              </div>
            ) : unpaidEnrolment && !isUnpaidPending ? (
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={isCtaRetryDisabled}
                  aria-busy={ctaSubmitting}
                  aria-describedby={ctaError ? 'book-cta-error' : undefined}
                  onClick={() => handleContinueUnpaidEnrolment(unpaidEnrolment)}
                  className="block text-center w-full py-3 rounded-[10px] border-none bg-brand-primary text-white text-[14px] font-black cursor-pointer hover:opacity-90 transition-opacity disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  Continue payment →
                </button>
                <Link
                  to="/checkout"
                  state={{ product: displayProduct }}
                  className="block text-center w-full py-2.5 rounded-[10px] border-[1.5px] border-brand-primary bg-white text-brand-primary text-[14px] font-bold no-underline hover:bg-surface-brand transition-colors"
                  onClick={handlePurchaseClick}
                >
                  Buy another test →
                </Link>
              </div>
            ) : (
              <Link
                to="/checkout"
                state={{ product: displayProduct }}
                className="block text-center w-full py-3 rounded-[10px] border-none bg-brand-primary text-white text-[14px] font-black no-underline hover:opacity-90 transition-opacity"
                onClick={handlePurchaseClick}
              >
                Purchase Test →
              </Link>
            )}
          </div>

          {/* Practice Card */}
          <div className="bg-surface-light rounded-[16px] px-8 py-7 border border-border-alt flex flex-col">
            <p className="text-[22px] font-black text-ink mb-1">
              Practice for free
            </p>
            <p className="text-[13px] text-slate mb-5 leading-[1.6]">
              See what the test is like before test day. Take a full practice test, receive an
              estimated score, and go at your own pace.
            </p>
            <p className="text-[11px] font-bold text-ink uppercase tracking-[0.08em] mb-2.5">
              What&apos;s included
            </p>
            <div className="flex flex-col gap-2 mb-6 flex-1">
              {PRACTICE_FEATURES.map((f) => (
                <div
                  key={f}
                  className="flex items-center gap-2 text-[12px] text-slate"
                >
                  <span className="text-brand-primary">→</span>
                  {f}
                </div>
              ))}
            </div>
            <Link
              to="/practice"
              className="block text-center py-3 rounded-[10px] border-[1.5px] border-border-alt bg-white text-ink text-[14px] font-bold no-underline hover:bg-[#f9f9f9] transition-colors"
            >
              Start free practice →
            </Link>
          </div>
        </div>

        {/* FAQ Section */}
        <div className="bg-white rounded-[16px] border border-border-alt px-7 py-6">
          <h2 className="text-[16px] font-black text-ink mb-4">
            Frequently asked questions
          </h2>
          <div className="flex flex-col gap-0">
            {faqs.map((faq, i) => {
              const isOpen = openFaq === i;
              return (
                <div
                  key={faq.q}
                  className={i < faqs.length - 1 ? 'border-b border-border-alt' : ''}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-answer-${i}`}
                    onClick={() => setOpenFaq(isOpen ? null : i)}
                    className="w-full text-left py-4 bg-none border-none text-[14px] font-bold text-ink cursor-pointer flex items-center justify-between outline-none hover:text-brand-primary transition-colors"
                  >
                    {faq.q}
                    <span aria-hidden="true" className="text-slate text-[16px]">
                      {isOpen ? '−' : '+'}
                    </span>
                  </button>
                  {isOpen && (
                    <p
                      id={`faq-answer-${i}`}
                      className="text-[13px] text-slate leading-[1.7] pb-4"
                    >
                      {faq.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}
