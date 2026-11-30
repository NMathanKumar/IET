import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import PaymentFailureCard, { type PaymentFailureCardProps } from '@components/PaymentFailureCard';
import { ApiError } from '@services/apiClient';
import { PaymentStatus } from '@services/enrolment/types/shared.types';
import { PENDING_ENROLMENT_KEY } from '@utils/paymentErrors';

const mockRetryFailedPayment = jest.fn();
const mockCreatePaymentSession = jest.fn();
const mockCreateEnrolment = jest.fn();

jest.mock('@services', () => ({
  EnrolmentService: {
    get retryFailedPayment() {
      return mockRetryFailedPayment;
    },
    get createPaymentSession() {
      return mockCreatePaymentSession;
    },
    get createEnrolment() {
      return mockCreateEnrolment;
    },
  },
}));

const PRODUCT_SNAPSHOT = {
  id: 'prod-1',
  name: 'IDP English Test',
  fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
};

const RECOVERY_SESSION = {
  enrolmentId: 'enrol-123',
  checkoutSessionId: 'cs_retry_456',
  clientSecret: 'cs_secret_retry',
  publishableKey: 'pk_test_retry',
  status: 'PENDING' as const,
};

function CheckoutRouteSpy() {
  const location = useLocation();
  return <div data-testid="checkout-route">{JSON.stringify(location.state)}</div>;
}

function renderCard(props: Partial<PaymentFailureCardProps> = {}) {
  return render(
    <MemoryRouter initialEntries={['/purchase/return']}>
      <Routes>
        <Route
          path="/purchase/return"
          element={
            <PaymentFailureCard
              enrolmentId="enrol-123"
              product={PRODUCT_SNAPSHOT}
              paymentStatus={PaymentStatus.FAILED}
              {...props}
            />
          }
        />
        <Route path="/checkout" element={<CheckoutRouteSpy />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('PaymentFailureCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    mockRetryFailedPayment.mockResolvedValue(RECOVERY_SESSION);
  });

  it('renders dedicated failure copy, charge reassurance, common reasons, reference, support link, and Back to dashboard on confirmed FAILED status', async () => {
    const onGoToDashboard = jest.fn();
    renderCard({ onGoToDashboard, paymentReference: 'ref-enrol-123' });

    expect(screen.getByRole('heading', { name: /payment failed/i })).toBeInTheDocument();
    expect(screen.getByText(/you haven't been charged\./i)).toBeInTheDocument();
    expect(screen.getByText(/card details entered incorrectly\./i)).toBeInTheDocument();
    expect(screen.getByText(/not enough funds or card limit reached\./i)).toBeInTheDocument();
    expect(screen.getByText(/bank blocked an online or international payment\./i)).toBeInTheDocument();
    expect(screen.getByText(/bank security check wasn't completed\./i)).toBeInTheDocument();
    expect(screen.getByText(/ref-enrol-123/i)).toBeInTheDocument();

    const supportLink = screen.getByRole('link', { name: /contact support/i });
    expect(supportLink).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:support@idpenglishtest.com')
    );

    expect(screen.getByRole('button', { name: /^try again$/i })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /use a different payment method/i })
    ).toBeInTheDocument();
    const backBtn = screen.getByRole('button', { name: /back to dashboard/i });
    expect(backBtn).toBeInTheDocument();
    await userEvent.click(backBtn);
    expect(onGoToDashboard).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/card payments only/i)).toBeInTheDocument();
  });

  it('hides charge reassurance for PENDING, COMPLETED, EXPIRED, and unknown statuses', () => {
    for (const status of [
      PaymentStatus.PENDING,
      PaymentStatus.COMPLETED,
      PaymentStatus.EXPIRED,
      'UNKNOWN_STATUS',
      undefined,
    ]) {
      const { unmount } = renderCard({ paymentStatus: status });
      expect(screen.queryByText(/you haven't been charged\./i)).not.toBeInTheDocument();
      unmount();
    }
  });

  it('retries failed payment using existing enrolmentId and navigates to /checkout without creating an enrolment', async () => {
    renderCard({ onGoToDashboard: jest.fn() });

    await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));

    expect(mockRetryFailedPayment).toHaveBeenCalledWith(
      'enrol-123',
      'retry-same-card',
      PaymentStatus.FAILED
    );
    expect(mockCreateEnrolment).not.toHaveBeenCalled();

    const checkoutSpy = await screen.findByTestId('checkout-route');
    const navState = JSON.parse(checkoutSpy.textContent || '{}');
    expect(navState.enrolmentId).toBe('enrol-123');
    expect(navState.paymentSession).toEqual(RECOVERY_SESSION);
    expect(navState.isRecovery).toBe(true);
    expect(navState.product).toMatchObject({
      id: 'prod-1',
      name: 'IDP English Test',
      fees: [PRODUCT_SNAPSHOT.fee],
    });
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBe('enrol-123');
  });

  it('opens checkout on the same enrolmentId when Use a different payment method is clicked', async () => {
    renderCard({ embedded: true });

    await userEvent.click(
      screen.getByRole('button', { name: /use a different payment method/i })
    );

    expect(mockRetryFailedPayment).toHaveBeenCalledWith(
      'enrol-123',
      'different-card',
      PaymentStatus.FAILED
    );
    expect(mockCreateEnrolment).not.toHaveBeenCalled();

    const checkoutSpy = await screen.findByTestId('checkout-route');
    const navState = JSON.parse(checkoutSpy.textContent || '{}');
    expect(navState.enrolmentId).toBe('enrol-123');
    expect(navState.paymentSession).toEqual(RECOVERY_SESSION);
    expect(screen.queryByRole('button', { name: /back to dashboard/i })).not.toBeInTheDocument();
  });

  it('prevents duplicate payment-session calls while a recovery request is in flight', async () => {
    let resolveSession: ((value: typeof RECOVERY_SESSION) => void) | undefined;
    mockRetryFailedPayment.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSession = resolve;
        })
    );

    renderCard({ embedded: true });

    const tryAgainBtn = screen.getByRole('button', { name: /^try again$/i });
    const diffMethodBtn = screen.getByRole('button', {
      name: /use a different payment method/i,
    });

    await userEvent.click(tryAgainBtn);
    await userEvent.click(tryAgainBtn);
    await userEvent.click(diffMethodBtn);

    expect(mockRetryFailedPayment).toHaveBeenCalledTimes(1);
    expect(tryAgainBtn).toBeDisabled();
    expect(diffMethodBtn).toBeDisabled();

    resolveSession?.(RECOVERY_SESSION);
    await waitFor(() => {
      expect(screen.getByTestId('checkout-route')).toBeInTheDocument();
    });
  });

  it('handles 409 already-paid API error cleanly, hides charge reassurance, and does not navigate', async () => {
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-123');
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderCard();

    await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));

    expect(await screen.findByText(/payment already completed/i)).toBeInTheDocument();
    expect(screen.queryByText(/you haven't been charged\./i)).not.toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();
    expect(screen.queryByTestId('checkout-route')).not.toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it.each([403, 409])(
    'handles HTTP %s DUPLICATE_ACCOUNT error cleanly without navigating, calling createEnrolment, or claiming already-paid',
    async (status) => {
      sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-123');
      mockRetryFailedPayment.mockRejectedValueOnce(
        new ApiError(status, 'Blocked', 'Account marked SECONDARY', {
          code: 'DUPLICATE_ACCOUNT',
        })
      );

      renderCard({ embedded: true });

      await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));

      expect(
        await screen.findByText(/purchase unavailable on this account/i)
      ).toBeInTheDocument();
      expect(screen.queryByText(/payment already completed/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/you haven't been charged\./i)).not.toBeInTheDocument();
      expect(screen.queryByText(/marked secondary/i)).not.toBeInTheDocument();
      expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBe('enrol-123');
      expect(screen.queryByTestId('checkout-route')).not.toBeInTheDocument();
      expect(mockCreateEnrolment).not.toHaveBeenCalled();
    }
  );

  it('handles 429 rate-limit API errors safely, hides charge reassurance, and strips raw provider codes', async () => {
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(429, 'Too Many Requests', 'stripe_rate_limit_exceeded')
    );

    renderCard({ embedded: true });

    await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));

    expect(
      await screen.findByRole('heading', { name: /too many payment attempts/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/please wait a moment/i)).toBeInTheDocument();
    expect(screen.queryByText(/you haven't been charged\./i)).not.toBeInTheDocument();
    expect(screen.queryByText(/stripe_rate_limit_exceeded/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('checkout-route')).not.toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('sanitizes unexpected API errors without navigating or creating enrolments', async () => {
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(500, 'Internal Server Error', 'DynamoDB arn:aws:secret')
    );

    renderCard({ embedded: true });

    await userEvent.click(
      screen.getByRole('button', { name: /use a different payment method/i })
    );

    expect(await screen.findByText(/payment service unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/you haven't been charged\./i)).not.toBeInTheDocument();
    expect(screen.queryByText(/dynamodb|arn:aws/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('checkout-route')).not.toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it.each([PaymentStatus.COMPLETED, PaymentStatus.EXPIRED, PaymentStatus.PENDING, undefined])(
    'never calls retry API when paymentStatus is %s',
    async (status) => {
      renderCard({ paymentStatus: status });

      await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));

      expect(mockRetryFailedPayment).not.toHaveBeenCalled();
      expect(mockCreatePaymentSession).not.toHaveBeenCalled();
      expect(mockCreateEnrolment).not.toHaveBeenCalled();
      expect(screen.queryByTestId('checkout-route')).not.toBeInTheDocument();
    }
  );

  it('handles missing recovery session credentials safely without navigating', async () => {
    mockRetryFailedPayment.mockResolvedValueOnce(null);

    renderCard({ embedded: true });

    await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));

    expect(await screen.findByText(/unable to complete payment/i)).toBeInTheDocument();
    expect(screen.queryByTestId('checkout-route')).not.toBeInTheDocument();
  });

  it('ignores async completion if unmounted mid-recovery request', async () => {
    let resolveSession: ((value: typeof RECOVERY_SESSION | null) => void) | undefined;
    mockRetryFailedPayment.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSession = resolve;
        })
    );

    const { unmount } = renderCard({ embedded: true });
    await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));
    unmount();
    resolveSession?.(RECOVERY_SESSION);

    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });
});
