import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import PurchaseReturn from '@pages/PurchaseReturn/PurchaseReturn';
import { PENDING_ENROLMENT_KEY } from '@pages/Checkout/Checkout';
import { ApiError } from '@services/apiClient';

const mockNavigate = jest.fn();
const mockGetEnrolments = jest.fn();
const mockRetryFailedPayment = jest.fn();
const mockCreatePaymentSession = jest.fn();
const mockCreateEnrolment = jest.fn();
let mockSearchParams = new URLSearchParams('?session_id=cs_test_123');

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams],
}));

jest.mock('@services', () => ({
  EnrolmentService: {
    get getEnrolments() {
      return mockGetEnrolments;
    },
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

function makeEnrolment(
  paymentStatus?: string,
  enrolmentStatus = 'IN_PROGRESS',
  checkoutSessionId = 'cs_test_123'
) {
  return {
    id: 'enrol-123',
    status: enrolmentStatus,
    enrolmentDateTime: '2025-01-15T10:00:00Z',
    userProfile: { givenName: 'Jane', familyName: 'Doe' },
    product: { id: 'p1', name: 'HST', fee: { country: 'AUS', currency: 'AUD', basePrice: 89 } },
    payment: paymentStatus
      ? {
          checkoutSessionId,
          status: paymentStatus,
          amount: 89,
          currency: 'AUD',
          provider: 'STRIPE',
        }
      : undefined,
  };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/purchase/return']}>
      <PurchaseReturn />
    </MemoryRouter>
  );
}

describe('PurchaseReturn payment status handling (MSP-332)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    mockSearchParams = new URLSearchParams('?session_id=cs_test_123');
    mockRetryFailedPayment.mockResolvedValue({
      enrolmentId: 'enrol-123',
      checkoutSessionId: 'cs_retry_456',
      clientSecret: 'cs_secret_retry',
      publishableKey: 'pk_test_retry',
      status: 'PENDING',
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('COMPLETED payment shows success immediately without triggering another payment', async () => {
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-123');
    mockGetEnrolments.mockResolvedValue([makeEnrolment('COMPLETED', 'IN_PROGRESS')]);

    renderPage();

    expect(await screen.findByText(/payment confirmed/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /you've got your idp english test/i })).toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();
    expect(mockRetryFailedPayment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('COMPLETED payment with amount = 0 (100% Promotion Code discount) confirms purchase without requiring positive payment', async () => {
    jest.useFakeTimers({ advanceTimers: true });
    jest.setSystemTime(new Date('2026-11-01T10:00:00.000Z'));
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-zero');
    mockSearchParams = new URLSearchParams('?session_id=cs_promo_zero');
    mockGetEnrolments.mockResolvedValue([
      {
        id: 'enrol-zero',
        status: 'IN_PROGRESS',
        enrolmentDateTime: '2026-11-01T10:00:00.000Z',
        userProfile: { givenName: 'Jane', familyName: 'Doe' },
        product: { id: 'p1', name: 'HST', fee: { country: 'AUS', currency: 'AUD', basePrice: 89 } },
        testWindow: {
          opensOn: '2026-11-01T10:00:00.000Z',
          closesOn: '2026-11-22T10:00:00.000Z',
        },
        payment: {
          checkoutSessionId: 'cs_promo_zero',
          status: 'COMPLETED',
          amount: 0,
          currency: 'AUD',
          provider: 'STRIPE',
        },
      },
    ]);

    renderPage();

    expect(await screen.findByText(/payment confirmed/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /you've got your idp english test/i })).toBeInTheDocument();
    expect(screen.getByText('22 Nov 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /verify your id now/i })).toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();
    expect(mockRetryFailedPayment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('FAILED payment displays reassurance, reasons, reference, support link, Back to dashboard, and retries without creating an enrolment', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('FAILED', 'IN_PROGRESS')]);

    renderPage();

    expect(await screen.findByRole('heading', { name: /payment failed/i })).toBeInTheDocument();
    expect(screen.getByText(/you haven't been charged\./i)).toBeInTheDocument();
    expect(screen.getByText(/card details entered incorrectly\./i)).toBeInTheDocument();
    expect(screen.getByText(/enrol-123/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /contact support/i })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:support@idpenglishtest.com')
    );

    await userEvent.click(screen.getByRole('button', { name: /back to dashboard/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });

    await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));
    expect(mockRetryFailedPayment).toHaveBeenCalledWith('enrol-123', 'retry-same-card', 'FAILED');
    expect(mockNavigate).toHaveBeenCalledWith('/checkout', {
      state: expect.objectContaining({
        enrolmentId: 'enrol-123',
        isRecovery: true,
        paymentSession: expect.objectContaining({
          checkoutSessionId: 'cs_retry_456',
          clientSecret: 'cs_secret_retry',
          publishableKey: 'pk_test_retry',
        }),
      }),
    });
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBe('enrol-123');

    await userEvent.click(
      screen.getByRole('button', { name: /use a different payment method/i })
    );
    expect(mockRetryFailedPayment).toHaveBeenCalledWith('enrol-123', 'different-card', 'FAILED');
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalledWith('/book', expect.anything());
  });

  it('shows sanitized inline error when FAILED payment retry returns an API error', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('FAILED', 'IN_PROGRESS')]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(500, 'Internal Server Error', 'DynamoDB arn:aws:table/enrolments')
    );

    renderPage();

    expect(await screen.findByRole('heading', { name: /payment failed/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));

    expect(await screen.findByText(/payment service unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/dynamodb|arn:aws/i)).not.toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalledWith('/checkout', expect.anything());
  });

  it('follows existing payment-success flow when a retried session completes', async () => {
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-123');
    mockSearchParams = new URLSearchParams('?session_id=cs_retry_456');
    mockGetEnrolments.mockResolvedValue([makeEnrolment('COMPLETED', 'IN_PROGRESS', 'cs_retry_456')]);

    renderPage();

    expect(await screen.findByText(/payment confirmed/i)).toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('EXPIRED payment guides user to start a new purchase at /book without calling payment endpoint', async () => {
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-123');
    mockGetEnrolments.mockResolvedValue([makeEnrolment('EXPIRED', 'IN_PROGRESS')]);

    renderPage();

    expect(
      await screen.findByRole('heading', { name: /payment session expired/i })
    ).toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: /start a new purchase/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/book', { replace: true });
    expect(mockRetryFailedPayment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
  });

  it('fails immediately on 401 unauthorized without polling 12 times or leaking raw error text', async () => {
    mockGetEnrolments.mockRejectedValue(new ApiError(401, 'Unauthorized', 'Invalid JWT secret xyz'));

    renderPage();

    expect(await screen.findByRole('heading', { name: /session expired/i })).toBeInTheDocument();
    expect(screen.queryByText(/jwt secret/i)).not.toBeInTheDocument();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(1);
  });

  it('continues polling on generic 403 without stopping immediately and confirms payment once polling succeeds', async () => {
    jest.useFakeTimers();
    mockGetEnrolments
      .mockRejectedValueOnce(new ApiError(403, 'Forbidden', 'Temporary edge block sub-999'))
      .mockResolvedValueOnce([makeEnrolment('COMPLETED', 'IN_PROGRESS')]);

    renderPage();

    await waitFor(() => {
      expect(mockGetEnrolments).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('heading', { name: /purchase unavailable/i })).not.toBeInTheDocument();

    await act(async () => {
      await jest.advanceTimersByTimeAsync(2500);
    });

    expect(await screen.findByText(/payment confirmed/i)).toBeInTheDocument();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(2);
  });

  it('shows sanitized duplicate-account error when FAILED payment retry hits DUPLICATE_ACCOUNT', async () => {
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-123');
    mockGetEnrolments.mockResolvedValue([makeEnrolment('FAILED', 'IN_PROGRESS')]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(403, 'Forbidden', 'Secondary identity check failed', {
        code: 'DUPLICATE_ACCOUNT',
      })
    );

    renderPage();

    expect(await screen.findByRole('heading', { name: /payment failed/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));

    expect(
      await screen.findByText(/purchase unavailable on this account/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/you haven't been charged\./i)).not.toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBe('enrol-123');
    expect(mockNavigate).not.toHaveBeenCalledWith('/checkout', expect.anything());
  });

  it('handles CONFIRMED enrolment without completed payment as unverified rather than success', async () => {
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-123');
    mockGetEnrolments.mockResolvedValue([makeEnrolment(undefined, 'CONFIRMED')]);

    renderPage();

    expect(await screen.findByRole('heading', { name: /payment problem/i })).toBeInTheDocument();
    expect(screen.queryByText(/payment confirmed/i)).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /dashboard/i })).toBeInTheDocument();
    });
  });

  it('exposes accessible loading status and focuses FAILED payment announcement', async () => {
    let resolveEnrolments: ((value: unknown[]) => void) | undefined;
    mockGetEnrolments.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveEnrolments = resolve;
        })
    );

    renderPage();

    const loadingStatus = screen.getByRole('status');
    expect(loadingStatus).toHaveAttribute('aria-live', 'polite');
    expect(loadingStatus).toHaveAttribute('aria-busy', 'true');
    expect(loadingStatus).toHaveTextContent(/verifying payment/i);

    resolveEnrolments?.([makeEnrolment('FAILED', 'IN_PROGRESS')]);
    const failureAlert = await screen.findByRole('alert');
    expect(failureAlert).toHaveTextContent(/payment failed/i);
    const failureRegion = failureAlert.closest('[tabindex="-1"]') as HTMLElement;
    expect(failureRegion).toHaveAccessibleName(/payment failed/i);
    expect(failureRegion).toHaveFocus();
  });

  it('focuses role="alert" when verification error state is displayed', async () => {
    mockSearchParams = new URLSearchParams('');
    renderPage();

    const errorAlert = await screen.findByRole('alert');
    expect(errorAlert).toHaveTextContent(/payment session id not found/i);
    expect(errorAlert).toHaveAttribute('aria-labelledby', 'purchase-return-error-heading');
    expect(document.getElementById('purchase-return-error-heading')).toBeInTheDocument();
    expect(errorAlert).toHaveFocus();
  });

  it('announces COMPLETED payment with role="status" and focuses confirmation container', async () => {
    mockSearchParams = new URLSearchParams('?session_id=cs_test_123');
    mockGetEnrolments.mockResolvedValueOnce([makeEnrolment('COMPLETED', 'IN_PROGRESS')]);

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/payment confirmed/i);
    });
    expect(screen.getByRole('status').closest('[tabindex="-1"]')).toHaveFocus();
  });

  it('refreshes enrolments on 409 already-paid during FAILED card retry and transitions to Payment confirmed ($0 promo included)', async () => {
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-123');
    mockSearchParams = new URLSearchParams('?session_id=cs_test_123');
    mockGetEnrolments
      .mockResolvedValueOnce([makeEnrolment('FAILED', 'IN_PROGRESS')])
      .mockResolvedValueOnce([
        {
          ...makeEnrolment('COMPLETED', 'IN_PROGRESS'),
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'COMPLETED',
            amount: 0,
            currency: 'AUD',
            provider: 'STRIPE',
          },
        },
      ]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: /^try again$/i }));

    expect(await screen.findByText(/payment confirmed/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /you've got your idp english test/i })).toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(2);
    expect(mockRetryFailedPayment).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('shows Payment already completed inline on PurchaseReturn when 409 refresh still shows FAILED', async () => {
    mockSearchParams = new URLSearchParams('?session_id=cs_test_123');
    mockGetEnrolments
      .mockResolvedValueOnce([makeEnrolment('FAILED', 'IN_PROGRESS')])
      .mockResolvedValueOnce([makeEnrolment('FAILED', 'IN_PROGRESS')]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: /^try again$/i }));

    expect(await screen.findByText(/payment already completed/i)).toBeInTheDocument();
    expect(screen.getByTestId('alert-info')).toHaveAttribute('role', 'alert');
    expect(screen.getByRole('button', { name: /^try again$/i })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /use a different payment method/i })
    ).toBeDisabled();
    expect(screen.queryByText(/payment confirmed/i)).not.toBeInTheDocument();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(2);
    expect(mockRetryFailedPayment).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('offers Sign in again on 401 unauthorized and Check payment status on retryable polling errors', async () => {
    mockSearchParams = new URLSearchParams('?session_id=cs_test_123');
    mockGetEnrolments.mockRejectedValueOnce(new ApiError(401, 'Unauthorized', 'Expired token'));

    const unauthRun = renderPage();

    expect(await screen.findByRole('heading', { name: /session expired/i })).toBeInTheDocument();
    const signInBtn = screen.getByRole('button', { name: /sign in again/i });
    await userEvent.click(signInBtn);
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/signin', { replace: true });
    });
    unauthRun.unmount();

    mockNavigate.mockClear();
    mockGetEnrolments.mockClear();
    mockGetEnrolments.mockRejectedValue(new ApiError(500, 'Server Error', 'Gateway timeout'));
    jest.useFakeTimers();

    const retryRun = renderPage();
    await waitFor(() => {
      expect(mockGetEnrolments).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      for (let i = 0; i < 12; i += 1) {
        await jest.advanceTimersByTimeAsync(2500);
      }
    });
    jest.useRealTimers();

    expect(
      await screen.findByRole('heading', { name: /payment service unavailable/i })
    ).toBeInTheDocument();
    const recheckBtn = screen.getByRole('button', { name: /check payment status/i });

    mockGetEnrolments.mockResolvedValueOnce([makeEnrolment('COMPLETED', 'IN_PROGRESS')]);
    await userEvent.click(recheckBtn);

    expect(await screen.findByText(/payment confirmed/i)).toBeInTheDocument();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    retryRun.unmount();
  });

  it('does not show remaining-validity copy when testWindow is already expired', async () => {
    const pastOpensOn = '2024-01-01T10:00:00.000Z';
    const pastClosesOn = '2024-01-22T10:00:00.000Z';
    const expectedExpiredDate = new Date(pastClosesOn).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    mockGetEnrolments.mockResolvedValue([
      {
        ...makeEnrolment('COMPLETED', 'CONFIRMED'),
        testWindow: {
          opensOn: pastOpensOn,
          closesOn: pastClosesOn,
        },
      },
    ]);

    renderPage();

    expect(await screen.findByText(/payment confirmed/i)).toBeInTheDocument();
    expect(screen.getByText(/your 21-day test window expired on/i)).toBeInTheDocument();
    expect(screen.getByText(expectedExpiredDate)).toBeInTheDocument();
    expect(screen.queryByText(/take it any time before/i)).not.toBeInTheDocument();
  });
});
