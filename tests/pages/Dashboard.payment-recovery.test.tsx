import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import Dashboard from '@pages/Dashboard/Dashboard';
import { ApiError } from '@services/apiClient';
import { hasSeenGuide } from '@utils/onboarding';

const mockGetEnrolments = jest.fn();
const mockGetTestTaker = jest.fn();
const mockResumePendingPayment = jest.fn();
const mockRetryFailedPayment = jest.fn();
const mockCreatePaymentSession = jest.fn();
const mockCreateEnrolment = jest.fn();

const mockUser = { given_name: 'Test' };

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false }),
}));

jest.mock('@utils/onboarding', () => ({
  hasSeenGuide: jest.fn().mockResolvedValue(true),
  markGuideSeen: jest.fn(),
}));

jest.mock('@utils/checkIn', () => ({
  isCheckInComplete: jest.fn(() => false),
  startCheckIn: jest.fn(),
}));

jest.mock('@pages/Onboarding/Onboarding', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@services', () => ({
  EnrolmentService: {
    get getEnrolments() {
      return mockGetEnrolments;
    },
    get getTestTaker() {
      return mockGetTestTaker;
    },
    get resumePendingPayment() {
      return mockResumePendingPayment;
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
  overrides: {
    enrolmentDateTime?: string;
    paymentReceivedOn?: string;
    paymentCreatedOn?: string;
    testWindowClosesOn?: string;
  } = {}
) {
  return {
    id: 'enrol-1',
    status: enrolmentStatus,
    enrolmentDateTime: overrides.enrolmentDateTime ?? new Date().toISOString(),
    product: { id: 'p1', name: 'IDP English Test', fee: { country: 'AUS', currency: 'AUD', basePrice: 89 } },
    testWindow: overrides.testWindowClosesOn
      ? { opensOn: new Date().toISOString(), closesOn: overrides.testWindowClosesOn }
      : undefined,
    payment: paymentStatus
      ? {
          provider: 'STRIPE',
          status: paymentStatus,
          amount: 89,
          currency: 'AUD',
          receivedOn: overrides.paymentReceivedOn,
          createdOn: overrides.paymentCreatedOn,
        }
      : undefined,
  };
}

function CheckoutSpy() {
  const location = useLocation();
  return <div data-testid="checkout-page">{JSON.stringify(location.state)}</div>;
}

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/book" element={<div data-testid="book-page">Book Page</div>} />
        <Route path="/checkout" element={<CheckoutSpy />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('Dashboard payment status & recovery (MSP-332)', () => {
  const recoverySession = {
    enrolmentId: 'enrol-1',
    checkoutSessionId: 'cs_retry_1',
    clientSecret: 'cs_secret_retry',
    publishableKey: 'pk_test_retry',
    status: 'PENDING',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    jest.mocked(hasSeenGuide).mockResolvedValue(true);
    mockGetTestTaker.mockResolvedValue({ givenName: 'Test' });
    mockResumePendingPayment.mockResolvedValue({
      enrolmentId: 'enrol-1',
      action: 'resume-pending',
      supported: false,
      title: 'Unable to resume payment online',
      message: 'Continuing a pending payment is awaiting backend confirmation.',
    });
    mockRetryFailedPayment.mockResolvedValue(recoverySession);
  });

  it('COMPLETED payment shows paid stepper and uses testWindow.closesOn for the 21-day window without triggering payment calls', async () => {
    const closesIn7Days = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment('COMPLETED', 'IN_PROGRESS', {
        enrolmentDateTime: '2026-10-01T00:00:00.000Z',
        testWindowClosesOn: closesIn7Days,
      }),
    ]);

    renderDashboard();

    expect(await screen.findByRole('link', { name: /verify your id/i })).toBeInTheDocument();
    expect(screen.getByText(/0 of 3 steps done/i)).toBeInTheDocument();
    expect(screen.getByText(/7 days left/i)).toBeInTheDocument();
    expect(mockRetryFailedPayment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('FAILED payment shows Last attempt date from payment.receivedOn ?? payment.createdOn, charge reassurance, reasons, reference, support link, and hides 21-day test window', async () => {
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment('FAILED', 'IN_PROGRESS', {
        enrolmentDateTime: '2026-10-01T12:00:00.000Z',
        paymentCreatedOn: '2026-10-10T12:00:00.000Z',
        paymentReceivedOn: '2026-10-15T12:00:00.000Z',
      }),
    ]);

    renderDashboard();

    expect(await screen.findByText(/last attempt 15 oct 2026 · payment failed/i)).toBeInTheDocument();
    expect(screen.getByText(/you haven't been charged\./i)).toBeInTheDocument();
    expect(screen.getByText(/card details entered incorrectly\./i)).toBeInTheDocument();
    expect(screen.getByText(/enrol-1/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /contact support/i })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:support@idpenglishtest.com')
    );
    expect(screen.queryByText(/take it by/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/days left/i)).not.toBeInTheDocument();
  });

  it('unpaid enrolment falls back to payment.createdOn then enrolmentDateTime for Last attempt', async () => {
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment('EXPIRED', 'IN_PROGRESS', {
        enrolmentDateTime: '2026-10-02T12:00:00.000Z',
        paymentCreatedOn: '2026-10-08T12:00:00.000Z',
      }),
      {
        ...makeEnrolment('PENDING', 'IN_PROGRESS', {
          enrolmentDateTime: '2026-10-03T12:00:00.000Z',
        }),
        id: 'enrol-2',
      },
    ]);

    renderDashboard();

    expect(await screen.findByText(/last attempt 8 oct 2026 · payment expired/i)).toBeInTheDocument();
    expect(screen.getByText(/last attempt 3 oct 2026 · payment pending/i)).toBeInTheDocument();
    expect(screen.queryByText(/take it by/i)).not.toBeInTheDocument();
  });

  it('PENDING payment shows Complete payment button, hides stepper, and keeps recovery disabled without creating an enrolment', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('PENDING', 'IN_PROGRESS')]);

    renderDashboard();

    const completeBtn = await screen.findByRole('button', { name: /complete payment/i });
    expect(completeBtn).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /complete payment/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();

    await userEvent.click(completeBtn);

    expect(mockResumePendingPayment).toHaveBeenCalledWith('enrol-1');
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(screen.queryByTestId('book-page')).not.toBeInTheDocument();
    expect(screen.queryByTestId('checkout-page')).not.toBeInTheDocument();
    expect(await screen.findByText(/unable to resume payment online/i)).toBeInTheDocument();
  });

  it('FAILED payment retries on existing enrolmentId via Try again and opens /checkout without duplicate enrolment', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('FAILED', 'IN_PROGRESS')]);

    renderDashboard();

    expect(await screen.findByText(/^payment failed$/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^try again$/i }));

    expect(mockRetryFailedPayment).toHaveBeenCalledWith('enrol-1', 'retry-same-card', 'FAILED');
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    const checkoutPage = await screen.findByTestId('checkout-page');
    const navState = JSON.parse(checkoutPage.textContent || '{}');
    expect(navState.enrolmentId).toBe('enrol-1');
    expect(navState.isRecovery).toBe(true);
    expect(navState.paymentSession).toEqual(recoverySession);
    expect(navState.product).toMatchObject({ id: 'p1', name: 'IDP English Test' });
  });

  it('FAILED payment opens recovery checkout on same enrolmentId when Use a different payment method is clicked', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('FAILED', 'IN_PROGRESS')]);

    renderDashboard();

    expect(await screen.findByText(/^payment failed$/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /use a different payment method/i }));

    expect(mockRetryFailedPayment).toHaveBeenCalledWith('enrol-1', 'different-card', 'FAILED');
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    const checkoutPage = await screen.findByTestId('checkout-page');
    const navState = JSON.parse(checkoutPage.textContent || '{}');
    expect(navState.enrolmentId).toBe('enrol-1');
    expect(navState.isRecovery).toBe(true);
  });

  it('FAILED payment shows safe API error inline without navigating when retry fails', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('FAILED', 'IN_PROGRESS')]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderDashboard();

    await userEvent.click(await screen.findByRole('button', { name: /^try again$/i }));

    expect(await screen.findByText(/payment already completed/i)).toBeInTheDocument();
    expect(screen.queryByTestId('checkout-page')).not.toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('FAILED payment retry shows duplicate-account guidance inline for DUPLICATE_ACCOUNT without navigating', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('FAILED', 'IN_PROGRESS')]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'Secondary account prohibited', {
        code: 'DUPLICATE_ACCOUNT',
      })
    );

    renderDashboard();

    await userEvent.click(await screen.findByRole('button', { name: /^try again$/i }));

    expect(
      await screen.findByText(/purchase unavailable on this account/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/payment already completed/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('checkout-page')).not.toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('FAILED payment retry formats cross-account 409 PURCHASE_LIMIT_REACHED inline', async () => {
    const eligibleLocal = new Date(2026, 11, 14, 12, 0, 0); // 14/12/2026 local
    mockGetEnrolments.mockResolvedValue([makeEnrolment('FAILED', 'IN_PROGRESS')]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(
        409,
        'Conflict',
        "You've reached the limit of 5 test purchases within 30 days. You can purchase another test from {nextEligibleAt}.",
        {
          title: 'Test purchase limit reached',
          code: 'PURCHASE_LIMIT_REACHED',
          nextEligibleAt: eligibleLocal.toISOString(),
        }
      )
    );

    renderDashboard();

    await userEvent.click(
      await screen.findByRole('button', { name: /use a different payment method/i })
    );

    expect(await screen.findByText(/test purchase limit reached/i)).toBeInTheDocument();
    expect(screen.getByText(/14\/12\/2026/)).toBeInTheDocument();
    expect(screen.queryByTestId('checkout-page')).not.toBeInTheDocument();
  });

  it('EXPIRED payment hides stepper, links to /book for a new purchase, and never calls payment recovery', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('EXPIRED', 'IN_PROGRESS')]);

    renderDashboard();

    expect(await screen.findByText(/^payment session expired$/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();
    const newPurchaseLink = screen.getByRole('link', { name: /start a new purchase/i });
    expect(newPurchaseLink).toHaveAttribute('href', '/book');
    expect(mockRetryFailedPayment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
  });

  it.each([
    ['IN_PROGRESS with missing payment', makeEnrolment(undefined, 'IN_PROGRESS')],
    ['CONFIRMED without completed payment', makeEnrolment(undefined, 'CONFIRMED')],
    ['COMPLETED enrolment with PENDING payment', makeEnrolment('PENDING', 'COMPLETED')],
    ['Unknown payment status', makeEnrolment('UNKNOWN_STATUS', 'IN_PROGRESS')],
  ])('does not treat %s as paid and hides paid stepper', async (_label, enrolment) => {
    mockGetEnrolments.mockResolvedValue([enrolment]);

    renderDashboard();

    expect(
      await screen.findByRole('heading', { name: /idp english test/i })
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /get computer ready/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /view results/i })).not.toBeInTheDocument();
  });

  it('sanitizes technical error messages when loading enrolments fails', async () => {
    mockGetEnrolments.mockRejectedValue(new ApiError(500, 'Internal Server Error', 'DynamoDB arn:aws:xyz'));

    renderDashboard();

    expect(await screen.findByText(/unable to load your dashboard/i)).toBeInTheDocument();
    expect(screen.queryByText(/dynamodb|arn:aws/i)).not.toBeInTheDocument();
  });

  it('renders the empty-state welcome dashboard when the user has no enrolments', async () => {
    mockGetEnrolments.mockResolvedValue([]);
    jest.mocked(hasSeenGuide).mockRejectedValueOnce(new Error('Storage failed'));

    renderDashboard();

    expect(await screen.findByText(/what would you like to do first\?/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /purchase a test/i })).toHaveAttribute('href', '/book');
    expect(screen.getByRole('link', { name: /start practising/i })).toHaveAttribute(
      'href',
      '/practice'
    );
  });

  it('ignores duplicate pending resume clicks while a pending request is in flight', async () => {
    let resolvePending: ((value: unknown) => void) | undefined;
    mockResumePendingPayment.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        })
    );
    mockGetEnrolments.mockResolvedValue([makeEnrolment('PENDING', 'IN_PROGRESS')]);

    renderDashboard();

    const completeBtn = await screen.findByRole('button', { name: /complete payment/i });
    fireEvent.click(completeBtn);
    fireEvent.click(completeBtn);

    expect(mockResumePendingPayment).toHaveBeenCalledTimes(1);

    resolvePending?.({
      enrolmentId: 'enrol-1',
      action: 'resume-pending',
      supported: false,
      title: 'Unable to resume payment online',
      message: 'Continuing a pending payment is awaiting backend confirmation.',
    });
    expect(await screen.findByText(/unable to resume payment online/i)).toBeInTheDocument();
  });
});
