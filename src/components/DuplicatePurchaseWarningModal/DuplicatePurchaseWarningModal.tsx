import { useId } from 'react';
import AppIcon from '@components/AppIcon';
import { Modal } from '@components/common/Modal';
import { Button } from '@components/common/Button';
import type { Enrolment } from '@services/enrolment';
import { formatDisplayDate, getTestWindowStatus } from '@utils/paymentErrors';

interface DuplicatePurchaseWarningModalProps {
  isOpen: boolean;
  enrolment: Enrolment;
  onGoToTest: () => void;
  onBuyAnother: () => void;
}

export default function DuplicatePurchaseWarningModal({
  isOpen,
  enrolment,
  onGoToTest,
  onBuyAnother,
}: DuplicatePurchaseWarningModalProps) {
  const headingId = useId();
  const purchaseDate =
    formatDisplayDate(enrolment.enrolmentDateTime) ??
    formatDisplayDate(enrolment.payment?.receivedOn);
  const windowStatus = getTestWindowStatus(enrolment.testWindow, enrolment.status);
  const expiryDate = windowStatus.isOpened ? formatDisplayDate(windowStatus.closeDate) : null;
  const isWindowNotOpenedYet = !enrolment.testWindow && enrolment.status !== 'CONFIRMED';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onGoToTest}
      ariaLabelledBy={headingId}
      closeOnBackdrop={false}
      size="wide"
      variant="editorial"
      contentClassName="flex flex-col flex-1 min-h-0 overflow-hidden p-0"
    >
      {/* Close button */}
      <button
        type="button"
        onClick={onGoToTest}
        aria-label="Close dialog"
        title="Close (Esc)"
        className="absolute top-4 right-4 z-10 inline-flex items-center justify-center w-9 h-9 rounded-lg border-none bg-transparent text-slate hover:text-ink hover:bg-surface-light transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-brand-primary focus-visible:outline-offset-2"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path
            d="M4 4l8 8M12 4l-8 8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>

      {/* Scrollable body + editorial split layout matching OnboardingModal */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_0.65fr] gap-8 lg:gap-11 p-6 sm:p-10 lg:px-12 lg:py-10 items-center">
          {/* Left: Details */}
          <div className="flex flex-col gap-4">
            <p className="text-[11px] font-bold uppercase tracking-[0.09em] text-brand-primary m-0">
              Active test purchase
            </p>
            <h2
              id={headingId}
              className="text-[clamp(24px,3.2vw,32px)] font-bold leading-[1.18] text-ink m-0 pr-8 lg:pr-0 font-['Farro',sans-serif]"
            >
              You already have an active test
            </h2>
            <p className="text-[15px] text-slate leading-[1.65] m-0">
              {purchaseDate ? (
                <>
                  You purchased a test on <strong className="text-ink">{purchaseDate}</strong>
                </>
              ) : (
                <>You already have a purchased test</>
              )}
              {expiryDate ? (
                <>
                  {' '}that {windowStatus.isExpired ? 'expired on' : 'is valid until'}{' '}
                  <strong className="text-ink">{expiryDate}</strong>
                </>
              ) : isWindowNotOpenedYet ? (
                <> that is awaiting testing platform confirmation</>
              ) : (
                <> with expiry unavailable</>
              )}
              .
            </p>

            <div className="bg-surface-subtle border border-border-subtle rounded-[14px] p-4 sm:p-5 flex flex-col gap-2.5">
              <div className="flex items-start gap-2.5 text-[13px] text-slate leading-[1.5]">
                <span
                  aria-hidden="true"
                  className="flex items-center justify-center w-[20px] h-[20px] flex-shrink-0 rounded-full bg-surface-brand text-brand-primary text-[11px] font-black mt-0.5"
                >
                  →
                </span>
                <span>
                  {expiryDate ? (
                    `Your 21-day test window ${windowStatus.isExpired ? 'has expired.' : 'is open.'}`
                  ) : isWindowNotOpenedYet ? (
                    <>Your 21-day test window will open once your registration is confirmed.</>
                  ) : (
                    <>
                      Expiry unavailable — we could not confirm the expiry date for this test.
                      Please check your dashboard shortly or contact support.
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-start gap-2.5 text-[13px] text-slate leading-[1.5]">
                <span
                  aria-hidden="true"
                  className="flex items-center justify-center w-[20px] h-[20px] flex-shrink-0 rounded-full bg-surface-brand text-brand-primary text-[11px] font-black mt-0.5"
                >
                  →
                </span>
                <span>
                  Each purchase gives you <strong className="text-ink">one test attempt</strong>.
                </span>
              </div>
              <div className="flex items-start gap-2.5 text-[13px] text-slate leading-[1.5]">
                <span
                  aria-hidden="true"
                  className="flex items-center justify-center w-[20px] h-[20px] flex-shrink-0 rounded-full bg-surface-brand text-brand-primary text-[11px] font-black mt-0.5"
                >
                  →
                </span>
                <span>
                  Your ID verification and computer setup carry over to your next test if you buy again.
                </span>
              </div>
            </div>

            <p className="text-[13px] text-slate leading-[1.6] m-0">
              You can still buy another test — it will be a separate purchase with its own 21-day window.
            </p>
          </div>

          {/* Right: Visual summary card */}
          <div
            className="hidden lg:flex flex-col items-center justify-center gap-3.5 min-h-[240px] p-6 border-[1.5px] border-brand-primary/20 rounded-[16px] bg-surface-brand text-brand-primary text-center"
            aria-hidden="true"
          >
            <div className="flex items-center justify-center w-[100px] h-[100px] border-2 border-brand-primary/22 rounded-full bg-white shadow-[0_10px_30px_rgba(235,121,0,0.12)]">
              <AppIcon name="purchase" size={44} />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[13px] font-bold text-ink">
                {expiryDate ? 'Active test ready' : 'Awaiting confirmation'}
              </span>
              <span className="text-[11px] text-slate leading-[1.5]">
                Launch from your dashboard or start a separate purchase.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Footer matching OnboardingModal */}
      <footer className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 px-6 sm:px-10 lg:px-12 py-4.5 border-t border-border-subtle bg-[#fcfcfb] flex-shrink-0">
        <p className="hidden sm:block text-[12px] text-slate m-0">
          Manage or launch your test anytime from your dashboard.
        </p>
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3 sm:ml-auto">
          <Button
            variant="outline"
            className="w-full sm:w-auto min-h-[42px] px-5 whitespace-nowrap"
            onClick={onBuyAnother}
          >
            Buy another test
          </Button>
          <Button
            variant="primary"
            className="w-full sm:w-auto min-h-[42px] px-6 whitespace-nowrap"
            onClick={onGoToTest}
          >
            Go to my test
          </Button>
        </div>
      </footer>
    </Modal>
  );
}
