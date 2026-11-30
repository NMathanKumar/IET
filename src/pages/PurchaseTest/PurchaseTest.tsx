import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getProducts } from '@services/product';
import { getEnrolments } from '@services/enrolment';
import type { Product } from '@types';
import type { Enrolment } from '@services/enrolment';
import DuplicatePurchaseWarningModal from '@components/DuplicatePurchaseWarningModal/DuplicatePurchaseWarningModal';
import { getTestWindowStatus, isPaymentCompleted } from '@utils/paymentErrors';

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
  if (enrolment.status !== 'CONFIRMED') return false;
  if (!isPaymentCompleted(enrolment)) return false;
  const { closeDate, isExpired } = getTestWindowStatus(
    enrolment.testWindow?.closesOn,
    enrolment.enrolmentDateTime
  );
  return closeDate !== null && !isExpired;
}

export default function PurchaseTest() {
  const navigate = useNavigate();
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [existingEnrolment, setExistingEnrolment] = useState<Enrolment | null>(null);
  const [showDuplicateWarning, setShowDuplicateWarning] = useState(false);

  useEffect(() => {
    const fetchProducts = async () => {
      try {
        setLoading(true);
        const fetchedProducts = await getProducts();
        setProducts(fetchedProducts);
      } catch (err) {
        console.error('Failed to fetch products:', err);
        setError('Failed to load products. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    fetchProducts();
  }, []);

  // Check for an existing paid, untaken test so we can warn before checkout
  useEffect(() => {
    const checkExistingEnrolment = async () => {
      try {
        const enrolments = await getEnrolments();
        const paid = (enrolments ?? []).find(isPaidAndUntaken) ?? null;
        setExistingEnrolment(paid);
        if (paid) {
          setShowDuplicateWarning(true);
        }
      } catch {
        // Non-blocking — if the check fails (e.g. not yet logged in), proceed normally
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
        <p className="text-slate text-center py-8">Loading products...</p>
      </div>
    );
  }

  if (!displayProduct) {
    return (
      <div className="max-w-[900px] mx-auto pb-12">
        <p className="text-slate text-center py-8">No products available.</p>
      </div>
    );
  }

  // Get the fee for Australia (or first available fee)
  const ausFee = displayProduct.fees.find((f: { country: string }) => f.country === 'AUS') || displayProduct.fees[0];
  const price = ausFee?.basePrice ?? 89;
  const currency = ausFee?.currency ?? 'AUD';

  // Handle purchase button click - store product in navigation state
  const handlePurchaseClick = () => {
    console.log('🎯 [PurchaseTest] Navigating to checkout with product:', displayProduct.id);
  };

  return (
    <>
      {/* Duplicate purchase warning modal */}
      {existingEnrolment && (
        <DuplicatePurchaseWarningModal
          isOpen={showDuplicateWarning}
          enrolment={existingEnrolment}
          onGoToTest={() => navigate('/dashboard')}
          onBuyAnother={() => setShowDuplicateWarning(false)}
        />
      )}
      <div className="max-w-[900px] mx-auto pb-12">
        {/* Error State */}
        {error && (
          <div className="text-red-500 text-center py-4">
            {error}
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
            <Link
              to="/checkout"
              state={{ product: displayProduct }}
              className="block text-center w-full py-3 rounded-[10px] border-none bg-brand-primary text-white text-[14px] font-black no-underline hover:opacity-90 transition-opacity"
              onClick={handlePurchaseClick}
            >
              Purchase Test →
            </Link>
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
