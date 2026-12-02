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
  const purchaseDate =
    formatDisplayDate(enrolment.enrolmentDateTime) ??
    formatDisplayDate(enrolment.payment?.receivedOn);
  const windowStatus = getTestWindowStatus(enrolment.testWindow, enrolment.status);
  const expiryDate = windowStatus.isOpened ? formatDisplayDate(windowStatus.closeDate) : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onGoToTest}
      title="You already have an active test"
      closeOnBackdrop={false}
    >
      <div className="flex flex-col gap-4">
        <p className="text-[14px] text-slate leading-[1.6]">
          {purchaseDate ? (
            <>
              You purchased a test on <strong className="text-ink">{purchaseDate}</strong>
            </>
          ) : (
            <>You already have a purchased test</>
          )}
          {expiryDate ? (
            <>
              {' '}that is valid until{' '}
              <strong className="text-ink">{expiryDate}</strong>
            </>
          ) : (
            <> that is awaiting testing platform confirmation</>
          )}
          .
        </p>

        <div className="bg-surface-light rounded-[10px] p-4 flex flex-col gap-2">
          <div className="flex items-start gap-2 text-[13px] text-slate">
            <span className="text-brand-primary font-black mt-0.5">→</span>
            <span>Your test is valid for <strong className="text-ink">21 days</strong> once your registration is confirmed.</span>
          </div>
          <div className="flex items-start gap-2 text-[13px] text-slate">
            <span className="text-brand-primary font-black mt-0.5">→</span>
            <span>Each purchase gives you <strong className="text-ink">one test attempt</strong>.</span>
          </div>
          <div className="flex items-start gap-2 text-[13px] text-slate">
            <span className="text-brand-primary font-black mt-0.5">→</span>
            <span>Your ID verification and computer setup carry over to your next test if you buy again.</span>
          </div>
        </div>

        <p className="text-[13px] text-slate leading-[1.6]">
          You can still buy another test — it will be a separate purchase with its own 21-day window.
        </p>

        <div className="flex flex-col gap-2 mt-1">
          <Button
            variant="primary"
            fullWidth
            onClick={onGoToTest}
          >
            Go to my test
          </Button>
          <Button
            variant="outline"
            fullWidth
            onClick={onBuyAnother}
          >
            Buy another test
          </Button>
        </div>
      </div>
    </Modal>
  );
}
