import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
    id?: string;
    enrolmentDateTime?: string;
    paymentReceivedOn?: string;
    paymentCreatedOn?: string;
    testWindowClosesOn?: string;
    acknowledgement?: {
      externalSystemId?: string;
      testUrl: string;
      createdOn: string;
      modifiedOn: string;
    };
  } = {}
) {
  return {
    id: overrides.id ?? 'enrol-1',
    status: enrolmentStatus,
    enrolmentDateTime: overrides.enrolmentDateTime ?? new Date().toISOString(),
    product: { id: 'p1', name: 'IDP English Test', fee: { country: 'AUS', currency: 'AUD', basePrice: 89 } },
    testWindow: overrides.testWindowClosesOn
      ? { opensOn: new Date().toISOString(), closesOn: overrides.testWindowClosesOn }
      : undefined,
    acknowledgement: overrides.acknowledgement,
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

function resetDashboardServiceMocks() {
  mockGetEnrolments.mockReset();
  mockGetTestTaker.mockReset();
  mockResumePendingPayment.mockReset();
  mockRetryFailedPayment.mockReset();
  mockCreatePaymentSession.mockReset();
  mockCreateEnrolment.mockReset();
  jest.clearAllMocks();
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
    resetDashboardServiceMocks();
    sessionStorage.clear();
    jest.mocked(hasSeenGuide).mockResolvedValue(true);
    mockGetTestTaker.mockResolvedValue({ givenName: 'Test' });
    mockGetEnrolments.mockResolvedValue([]);
    mockResumePendingPayment.mockResolvedValue({
      enrolmentId: 'enrol-1',
      action: 'resume-pending',
      supported: false,
      title: 'Unable to resume payment online',
      message: 'Continuing a pending payment is awaiting backend confirmation.',
    });
    mockCreatePaymentSession.mockResolvedValue(recoverySession);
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

  it('COMPLETED payment with amount = 0 (100% Promotion Code discount) renders active paid test and 21-day window', async () => {
    const closesIn7Days = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments.mockResolvedValue([
      {
        ...makeEnrolment('COMPLETED', 'IN_PROGRESS', {
          enrolmentDateTime: '2026-10-01T00:00:00.000Z',
          testWindowClosesOn: closesIn7Days,
        }),
        payment: {
          provider: 'STRIPE',
          status: 'COMPLETED',
          amount: 0,
          currency: 'AUD',
        },
      },
    ]);

    renderDashboard();

    expect(await screen.findByRole('link', { name: /verify your id/i })).toBeInTheDocument();
    expect(screen.getByText(/0 of 3 steps done/i)).toBeInTheDocument();
    expect(screen.getByText(/7 days left/i)).toBeInTheDocument();
    expect(screen.queryByText(/payment not confirmed/i)).not.toBeInTheDocument();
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

  it('PENDING payment resumes Checkout on existing enrolmentId via Complete payment without creating a duplicate enrolment', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('PENDING', 'IN_PROGRESS')]);

    renderDashboard();

    const completeBtn = await screen.findByRole('button', { name: /complete payment/i });
    expect(completeBtn).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /complete payment/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();

    await userEvent.click(completeBtn);

    expect(mockCreatePaymentSession).toHaveBeenCalledWith('enrol-1');
    expect(mockResumePendingPayment).not.toHaveBeenCalled();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(screen.queryByTestId('book-page')).not.toBeInTheDocument();
    const checkoutPage = await screen.findByTestId('checkout-page');
    const navState = JSON.parse(checkoutPage.textContent || '{}');
    expect(navState.enrolmentId).toBe('enrol-1');
    expect(navState.isRecovery).toBe(true);
    expect(navState.paymentSession).toEqual(recoverySession);
    expect(navState.product).toMatchObject({ id: 'p1', name: 'IDP English Test' });
  });

  it('PENDING payment handles HTTP 409 already-paid by refreshing enrolments once and transitioning to paid stepper', async () => {
    const closesIn7Days = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments
      .mockResolvedValueOnce([makeEnrolment('PENDING', 'IN_PROGRESS')])
      .mockResolvedValueOnce([
        {
          ...makeEnrolment('COMPLETED', 'IN_PROGRESS', { testWindowClosesOn: closesIn7Days }),
          payment: {
            provider: 'STRIPE',
            status: 'COMPLETED',
            amount: 0,
            currency: 'AUD',
          },
        },
      ]);
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderDashboard();

    await userEvent.click(await screen.findByRole('button', { name: /complete payment/i }));

    expect(await screen.findByRole('link', { name: /verify your id/i })).toBeInTheDocument();
    const statusBanner = screen.getByRole('status');
    expect(statusBanner).toHaveTextContent(/payment already completed/i);
    await waitFor(() => {
      expect(statusBanner.closest('[tabindex="-1"]')).toHaveFocus();
    });
    expect(mockGetEnrolments).toHaveBeenCalledTimes(2);
    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('PENDING payment shows sanitized inline error without navigating when createPaymentSession fails', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('PENDING', 'IN_PROGRESS')]);
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(500, 'Internal Server Error', 'DynamoDB arn:aws:xyz')
    );

    renderDashboard();

    await userEvent.click(await screen.findByRole('button', { name: /complete payment/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/payment service unavailable/i);
    expect(screen.queryByText(/dynamodb|arn:aws/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('checkout-page')).not.toBeInTheDocument();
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

  it('FAILED payment card HTTP 409 already-paid refreshes enrolments once and reveals paid stepper without retry loop', async () => {
    const closesIn7Days = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments
      .mockResolvedValueOnce([makeEnrolment('FAILED', 'IN_PROGRESS')])
      .mockResolvedValueOnce([
        makeEnrolment('COMPLETED', 'IN_PROGRESS', { testWindowClosesOn: closesIn7Days }),
      ]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderDashboard();

    await userEvent.click(await screen.findByRole('button', { name: /^try again$/i }));

    expect(await screen.findByRole('link', { name: /verify your id/i })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/payment already completed/i);
    expect(screen.queryByText(/you haven't been charged\./i)).not.toBeInTheDocument();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(2);
    expect(mockRetryFailedPayment).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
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

  it('ignores duplicate pending Complete payment clicks while createPaymentSession is in flight', async () => {
    let resolvePending: ((value: typeof recoverySession) => void) | undefined;
    mockCreatePaymentSession.mockImplementationOnce(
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

    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
    expect(completeBtn).toBeDisabled();
    expect(completeBtn).toHaveAttribute('aria-busy', 'true');

    resolvePending?.(recoverySession);
    expect(await screen.findByTestId('checkout-page')).toBeInTheDocument();
  });

  it('announces loading skeleton politely and focuses role="alert" when enrolments fail to load', async () => {
    let rejectEnrolments: ((err: unknown) => void) | undefined;
    mockGetEnrolments.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectEnrolments = reject;
        })
    );

    renderDashboard();

    const loadingStatus = screen.getByRole('status');
    expect(loadingStatus).toHaveAttribute('aria-live', 'polite');
    expect(loadingStatus).toHaveAttribute('aria-busy', 'true');
    expect(loadingStatus).toHaveTextContent(/loading your dashboard/i);

    rejectEnrolments?.(new ApiError(500, 'Internal Server Error', 'DynamoDB arn:aws:xyz'));

    const errorAlert = await screen.findByRole('alert');
    expect(errorAlert).toHaveTextContent(/unable to load your dashboard/i);
    expect(errorAlert).toHaveFocus();
  });

  it('exposes FAILED payment notice via role="alert" on dashboard', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('FAILED', 'IN_PROGRESS')]);

    renderDashboard();

    const failureAlert = await screen.findByRole('alert');
    expect(failureAlert).toHaveTextContent(/payment failed/i);
    expect(failureAlert).toHaveTextContent(/you haven't been charged\./i);
  });

  it('exposes static expiry warning as a labelled region without colliding with FAILED role="alert", and associates/focuses pending retry errors', async () => {
    const expiringPaid = makeEnrolment('COMPLETED', 'IN_PROGRESS', {
      enrolmentDateTime: '2026-11-12T10:00:00.000Z',
      testWindowClosesOn: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const pendingEnrolment = {
      ...makeEnrolment('PENDING', 'IN_PROGRESS', {
        enrolmentDateTime: '2026-11-13T10:00:00.000Z',
      }),
      id: 'enrol-pending-err',
    };
    const failedEnrolment = {
      ...makeEnrolment('FAILED', 'IN_PROGRESS', {
        enrolmentDateTime: '2026-11-14T10:00:00.000Z',
      }),
      id: 'enrol-failed-alert',
    };
    mockGetEnrolments.mockResolvedValue([expiringPaid, pendingEnrolment, failedEnrolment]);
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(500, 'Internal Server Error', 'Stripe transient failure')
    );

    renderDashboard();

    const initialAlerts = await screen.findAllByRole('alert');
    expect(initialAlerts).toHaveLength(1);
    expect(initialAlerts[0]).toHaveTextContent(/payment failed/i);

    const expiryRegion = screen.getByTestId('alert-warning');
    expect(expiryRegion).toHaveAttribute('role', 'region');
    expect(expiryRegion).toHaveAccessibleName(/test expiry notice/i);

    const completeButton = screen.getByRole('button', { name: /complete payment/i });
    await userEvent.click(completeButton);

    const pendingAlertText = await screen.findByText(/payment service unavailable/i);
    const pendingAlertBox = pendingAlertText.closest('[role="alert"]') as HTMLElement;
    expect(pendingAlertBox).toBeInTheDocument();
    expect(completeButton).toHaveAttribute('aria-describedby', pendingAlertBox.id);
    expect(pendingAlertBox.closest('[tabindex="-1"]')).toHaveFocus();
  });

  it('locks pending and failed recovery actions across cards when 409 PURCHASE_LIMIT_REACHED occurs', async () => {
    const eligibleLocal = new Date(2026, 11, 21, 11, 0, 0);
    const pendingEnrolment = {
      ...makeEnrolment('PENDING', 'IN_PROGRESS'),
      id: 'enrol-pending-limit',
      enrolmentDateTime: '2026-11-12T10:00:00.000Z',
    };
    const failedEnrolment = {
      ...makeEnrolment('FAILED', 'IN_PROGRESS'),
      id: 'enrol-failed-limit',
      enrolmentDateTime: '2026-11-11T10:00:00.000Z',
    };
    mockGetEnrolments.mockResolvedValue([pendingEnrolment, failedEnrolment]);
    mockCreatePaymentSession.mockRejectedValueOnce(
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

    const completeBtn = await screen.findByRole('button', { name: /complete payment/i });
    await userEvent.click(completeBtn);

    expect(await screen.findByText(/test purchase limit reached/i)).toBeInTheDocument();
    expect(screen.getByText(/21\/12\/2026/)).toBeInTheDocument();
    expect(completeBtn).toBeDisabled();
    expect(screen.getByRole('button', { name: /^try again$/i })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /use a different payment method/i })
    ).toBeDisabled();
  });

  it('handles PENDING 409 already-paid fallback with calm info styling, disabled button, and safe Refresh status action', async () => {
    const closesIn10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments
      .mockResolvedValueOnce([makeEnrolment('PENDING', 'IN_PROGRESS')])
      .mockResolvedValueOnce([makeEnrolment('PENDING', 'IN_PROGRESS')])
      .mockResolvedValueOnce([
        makeEnrolment('COMPLETED', 'IN_PROGRESS', { testWindowClosesOn: closesIn10Days }),
      ]);
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderDashboard();

    const completeBtn = await screen.findByRole('button', { name: /complete payment/i });
    await userEvent.click(completeBtn);

    expect(await screen.findByText(/payment already completed/i)).toBeInTheDocument();
    expect(screen.getByTestId('alert-info')).toHaveAttribute('role', 'alert');
    expect(completeBtn).toBeDisabled();

    const refreshBtn = screen.getByRole('button', { name: /refresh status/i });
    await userEvent.click(refreshBtn);

    expect(await screen.findByRole('link', { name: /verify your id/i })).toBeInTheDocument();
    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('renders Sign in again recovery button when loading dashboard enrolments fails with 401', async () => {
    mockGetEnrolments.mockRejectedValueOnce(new ApiError(401, 'Unauthorized', 'JWT expired'));

    renderDashboard();

    expect(await screen.findByRole('heading', { name: /unable to load your dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in again/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
  });

  it('prevents overlapping refetchEnrolments calls while a Refresh status request is in flight', async () => {
    let resolveRefresh: ((value: unknown[]) => void) | undefined;
    mockGetEnrolments
      .mockResolvedValueOnce([makeEnrolment('PENDING', 'IN_PROGRESS')])
      .mockResolvedValueOnce([makeEnrolment('PENDING', 'IN_PROGRESS')])
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveRefresh = resolve;
          })
      );
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderDashboard();

    await userEvent.click(await screen.findByRole('button', { name: /complete payment/i }));

    const refreshBtn = await screen.findByRole('button', { name: /refresh status/i });
    fireEvent.click(refreshBtn);
    fireEvent.click(refreshBtn);

    expect(mockGetEnrolments).toHaveBeenCalledTimes(3);

    resolveRefresh?.([
      makeEnrolment('COMPLETED', 'CONFIRMED', {
        testWindowClosesOn: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
        acknowledgement: {
          testUrl: 'https://speaknow.example.com/start/ready',
          createdOn: '2026-04-01T00:00:00.000Z',
          modifiedOn: '2026-04-01T00:00:00.000Z',
        },
      }),
    ]);

    expect(await screen.findByRole('link', { name: /start test/i })).toBeInTheDocument();
  });

  it('blocks further PENDING Complete payment actions across cards once accountLimitReached is set', async () => {
    const eligibleLocal = new Date(2026, 11, 22, 10, 0, 0);
    mockGetEnrolments.mockResolvedValue([
      {
        ...makeEnrolment('PENDING', 'IN_PROGRESS'),
        id: 'enrol-pending-first',
        enrolmentDateTime: '2026-11-15T10:00:00.000Z',
      },
      {
        ...makeEnrolment('PENDING', 'IN_PROGRESS'),
        id: 'enrol-pending-second',
        enrolmentDateTime: '2026-11-14T10:00:00.000Z',
      },
    ]);
    mockCreatePaymentSession.mockRejectedValueOnce(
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

    const completeButtons = await screen.findAllByRole('button', { name: /complete payment/i });
    expect(completeButtons).toHaveLength(2);

    await userEvent.click(completeButtons[0]);

    expect(await screen.findByText(/test purchase limit reached/i)).toBeInTheDocument();
    expect(completeButtons[0]).toBeDisabled();
    expect(completeButtons[1]).toBeDisabled();

    fireEvent.click(completeButtons[1]);
    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
  });

  it('shows sanitized inline error without navigating when PENDING recovery returns incomplete credentials', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment('PENDING', 'IN_PROGRESS')]);
    mockCreatePaymentSession.mockResolvedValueOnce({
      enrolmentId: 'enrol-1',
      checkoutSessionId: 'cs_incomplete',
      clientSecret: '',
      publishableKey: '',
      status: 'PENDING',
    });

    renderDashboard();

    await userEvent.click(await screen.findByRole('button', { name: /complete payment/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to complete payment/i);
    expect(screen.queryByTestId('checkout-page')).not.toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });
});

describe('Dashboard downstream acknowledgement & test launch (R7.1)', () => {
  beforeEach(() => {
    resetDashboardServiceMocks();
    sessionStorage.clear();
    (hasSeenGuide as jest.Mock).mockResolvedValue(true);
    mockGetEnrolments.mockResolvedValue([]);
    mockGetTestTaker.mockResolvedValue({
      id: 'tt-1',
      givenName: 'Test',
      familyName: 'Taker',
      email: 'test@example.com',
    });
  });

  it('shows awaiting-confirmation step hint without IN_PROGRESS confirmation banner or Refresh status', async () => {
    const closesIn10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment('COMPLETED', 'IN_PROGRESS', { testWindowClosesOn: closesIn10Days }),
    ]);

    renderDashboard();

    expect(await screen.findByText(/awaiting test confirmation/i)).toBeInTheDocument();
    expect(screen.queryByText(/confirming your test registration/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/preparing your test launch link/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /refresh status/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /start test/i })).not.toBeInTheDocument();
  });

  it('shows Preparing your test launch link on CONFIRMED enrolments without a launch URL and activates Start test via Refresh status', async () => {
    const closesIn10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments
      .mockResolvedValueOnce([
        makeEnrolment('COMPLETED', 'CONFIRMED', { testWindowClosesOn: closesIn10Days }),
      ])
      .mockResolvedValueOnce([
        makeEnrolment('COMPLETED', 'CONFIRMED', {
          testWindowClosesOn: closesIn10Days,
          acknowledgement: {
            externalSystemId: 'sn-1',
            testUrl: 'https://speaknow.example.com/start/abc',
            createdOn: '2026-04-01T00:00:00.000Z',
            modifiedOn: '2026-04-01T00:00:00.000Z',
          },
        }),
      ]);

    renderDashboard();

    expect(await screen.findByText(/preparing your test launch link/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /start test/i })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /refresh status/i }));

    const launchLink = await screen.findByRole('link', { name: /start test/i });
    expect(launchLink).toHaveAttribute('href', 'https://speaknow.example.com/start/abc');
    expect(launchLink).toHaveAttribute('target', '_blank');
    expect(launchLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByText(/preparing your test launch link/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /get computer ready/i })).toHaveAttribute(
      'href',
      '/test-prepare'
    );
  });

  it('rejects non-https acknowledgement launch URLs on CONFIRMED enrolments and falls back to launch preparation with Refresh status', async () => {
    const closesIn10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment('COMPLETED', 'CONFIRMED', {
        testWindowClosesOn: closesIn10Days,
        acknowledgement: {
          testUrl: 'http://speaknow.example.com/insecure',
          createdOn: '2026-04-01T00:00:00.000Z',
          modifiedOn: '2026-04-01T00:00:00.000Z',
        },
      }),
    ]);

    renderDashboard();

    expect(await screen.findByText(/preparing your test launch link/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /start test/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /refresh status/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /get computer ready/i })).toHaveAttribute(
      'href',
      '/test-prepare'
    );
  });

  it('never renders Start test or launch preparation notice when a CONFIRMED enrolment window has expired', async () => {
    const expiredClosesOn = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment('COMPLETED', 'CONFIRMED', {
        id: 'enrol-expired-url',
        testWindowClosesOn: expiredClosesOn,
        acknowledgement: {
          testUrl: 'https://speaknow.example.com/start/expired',
          createdOn: '2026-04-01T00:00:00.000Z',
          modifiedOn: '2026-04-01T00:00:00.000Z',
        },
      }),
      makeEnrolment('COMPLETED', 'CONFIRMED', {
        id: 'enrol-expired-no-url',
        testWindowClosesOn: expiredClosesOn,
      }),
    ]);

    renderDashboard();

    expect(await screen.findAllByText(/your 21-day test window has expired/i)).toHaveLength(2);
    expect(screen.queryByRole('link', { name: /start test/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/preparing your test launch link/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /refresh status/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /start a new purchase/i })).toHaveLength(2);
  });

  it('surfaces ready summary and external Start test link on expanded secondary CONFIRMED enrolment cards', async () => {
    const closesIn5Days = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const closesIn10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment('COMPLETED', 'IN_PROGRESS', {
        id: 'enrol-1',
        testWindowClosesOn: closesIn5Days,
      }),
      makeEnrolment('COMPLETED', 'CONFIRMED', {
        id: 'enrol-2',
        testWindowClosesOn: closesIn10Days,
        acknowledgement: {
          testUrl: 'https://speaknow.example.com/start/second',
          createdOn: '2026-04-01T00:00:00.000Z',
          modifiedOn: '2026-04-01T00:00:00.000Z',
        },
      }),
    ]);

    renderDashboard();

    expect(await screen.findByText(/id verified · ready to start test/i)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /view steps/i }));

    const secondaryTracker = document.getElementById('test-steps-enrol-2');
    expect(secondaryTracker).not.toBeNull();
    const trackerQueries = within(secondaryTracker as HTMLElement);
    const launchLink = trackerQueries.getByRole('link', { name: /start test/i });
    expect(launchLink).toHaveAttribute('href', 'https://speaknow.example.com/start/second');
    expect(trackerQueries.getByRole('link', { name: /get computer ready/i })).toHaveAttribute(
      'href',
      '/test-prepare'
    );
  });

  it('shows pending-window messaging without inventing a 21-day deadline when paid IN_PROGRESS lacks testWindow and updates in place on Refresh status', async () => {
    const closesIn10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    const closesIn21Days = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments
      .mockResolvedValueOnce([
        makeEnrolment('COMPLETED', 'CONFIRMED', {
          id: 'enrol-confirmed-prep',
          testWindowClosesOn: closesIn10Days,
        }),
        makeEnrolment('COMPLETED', 'IN_PROGRESS', {
          id: 'enrol-unopened',
          enrolmentDateTime: '2026-11-01T10:00:00.000Z',
          paymentReceivedOn: '2026-11-01T10:00:00.000Z',
        }),
      ])
      .mockResolvedValueOnce([
        makeEnrolment('COMPLETED', 'CONFIRMED', {
          id: 'enrol-unopened',
          testWindowClosesOn: closesIn21Days,
          acknowledgement: {
            externalSystemId: 'sn-open-1',
            testUrl: 'https://speaknow.example.com/start/opened',
            createdOn: '2026-11-02T10:00:00.000Z',
            modifiedOn: '2026-11-02T10:00:00.000Z',
          },
        }),
      ]);

    renderDashboard();

    expect(await screen.findByText(/21-day window opens on confirmation/i)).toBeInTheDocument();
    expect(screen.queryByText(/confirming your test registration/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/21 days left/i)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /refresh status/i }));

    expect(await screen.findByText(/take it by .* · 21 days left/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /start test/i })).toHaveAttribute(
      'href',
      'https://speaknow.example.com/start/opened'
    );
  });

  it('allows recovering from an initial dashboard load error via Try again', async () => {
    const closesIn10Days = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    mockGetEnrolments
      .mockRejectedValueOnce(new ApiError(500, 'Internal Server Error', 'Temporary outage'))
      .mockRejectedValueOnce(new ApiError(503, 'Service Unavailable', 'Still recovering'))
      .mockResolvedValueOnce([
        makeEnrolment('COMPLETED', 'CONFIRMED', {
          testWindowClosesOn: closesIn10Days,
        }),
      ]);

    renderDashboard();

    expect(
      await screen.findByRole('heading', { name: /unable to load your dashboard/i })
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(
      await screen.findByRole('heading', { name: /unable to load your dashboard/i })
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText(/take it by .* · 10 days left/i)).toBeInTheDocument();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(3);
  });
});
