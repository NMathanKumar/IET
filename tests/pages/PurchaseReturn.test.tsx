import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useNavigate, useSearchParams } from 'react-router-dom';
import PurchaseReturn from '@pages/PurchaseReturn/PurchaseReturn';
import { EnrolmentService } from '@services';

// Mock react-router-dom hooks
jest.mock('react-router-dom', () => {
  const actual = jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: jest.fn(),
    useSearchParams: jest.fn(),
  };
});

// Mock EnrolmentService
jest.mock('@services', () => ({
  EnrolmentService: {
    getEnrolments: jest.fn(),
  },
}));

// Mock components
jest.mock('@components/common/Button', () => ({
  Button: ({ children, ...props }: any) => <button {...props}>{children}</button>,
}));

function renderPage(sessionId?: string | null) {
  const navigate = jest.fn();
  const setSearchParams = jest.fn();

  jest.mocked(useNavigate).mockReturnValue(navigate);
  jest.mocked(useSearchParams).mockReturnValue([
    new URLSearchParams(sessionId ? `?session_id=${sessionId}` : ''),
    setSearchParams,
  ]);

  return {
    render: () =>
      render(
        <MemoryRouter initialEntries={['/purchase/return']}>
          <PurchaseReturn />
        </MemoryRouter>
      ),
    navigate,
  };
}

// The page polls up to MAX_POLL_ATTEMPTS times, POLL_INTERVAL_MS apart, before it gives up.
async function runAllPollAttempts() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(12 * 2500);
  });
}

describe('PurchaseReturn Page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    // Default for tests that do not set their own enrolments.
    jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([]);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('Loading State', () => {
    it('shows loading state initially', () => {
      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();
      expect(screen.getByText(/verifying payment/i)).toBeInTheDocument();
    });

    it('shows loading spinner', () => {
      const { render: renderComponent } = renderPage('cs_test_123');
      const { container } = renderComponent();
      const spinner = container.querySelector('.animate-spin');
      expect(spinner).toBeInTheDocument();
    });
  });

  describe('Success State', () => {
    beforeEach(() => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          enrolmentDateTime: '2024-11-23T10:00:00Z',
          userProfile: { givenName: 'Jane', familyName: 'Doe' },
          product: {
            id: 'prod-hst',
            name: 'HST',
            fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
          },
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'COMPLETED',
            amount: 89,
            currency: 'AUD',
            provider: 'STRIPE',
            createdOn: '2025-01-15T09:30:00Z',
          },
        },
      ] as any);
    });

    it('renders success message when payment is verified', async () => {
      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(screen.getByText(/payment confirmed/i)).toBeInTheDocument();
      });
    });

    it('displays the heading', async () => {
      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(
          screen.getByRole('heading', { name: /you've got your idp english test/i })
        ).toBeInTheDocument();
      });
    });

    it('displays the three next steps', async () => {
      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(screen.getByText('Verify your ID')).toBeInTheDocument();
      });
      expect(screen.getByText('Get your computer ready')).toBeInTheDocument();
      expect(screen.getByText('Take your test')).toBeInTheDocument();
    });

    it('shows the profile name the ID must match', async () => {
      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(screen.getByText(/must match Jane Doe/)).toBeInTheDocument();
      });
    });

    it('does not invent a 21-day deadline when testWindow has not yet been opened on paid IN_PROGRESS enrolment', async () => {
      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      expect(await screen.findByText(/payment confirmed/i)).toBeInTheDocument();
      expect(
        screen.getByText(/your 21-day test window will open once your test registration is confirmed\./i)
      ).toBeInTheDocument();
      expect(screen.queryByText('14 Dec 2024')).not.toBeInTheDocument();
      expect(screen.queryByText(/take it any time before/i)).not.toBeInTheDocument();
    });

    it('displays the authoritative backend testWindow.closesOn deadline once opened', async () => {
      jest.useFakeTimers({ advanceTimers: true });
      jest.setSystemTime(new Date('2026-11-01T10:00:00.000Z'));
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          status: 'CONFIRMED',
          enrolmentDateTime: '2024-11-23T10:00:00Z',
          userProfile: { givenName: 'Jane', familyName: 'Doe' },
          product: {
            id: 'prod-hst',
            name: 'HST',
            fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
          },
          testWindow: {
            opensOn: '2026-11-01T10:00:00.000Z',
            closesOn: '2026-11-22T10:00:00.000Z',
          },
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'COMPLETED',
            amount: 89,
            currency: 'AUD',
            provider: 'STRIPE',
            createdOn: '2025-01-15T09:30:00Z',
          },
        },
      ] as any);

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      expect(await screen.findByText(/take it any time before/i)).toBeInTheDocument();
      expect(screen.getByText('22 Nov 2026')).toBeInTheDocument();
    });

    it('displays the 21-day deadline immediately when paid IN_PROGRESS enrolment returns testWindow (MSP-2774)', async () => {
      jest.useFakeTimers({ advanceTimers: true });
      jest.setSystemTime(new Date('2026-11-01T10:00:00.000Z'));
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          status: 'IN_PROGRESS',
          enrolmentDateTime: '2026-11-01T10:00:00.000Z',
          userProfile: { givenName: 'Jane', familyName: 'Doe' },
          product: {
            id: 'prod-hst',
            name: 'HST',
            fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
          },
          testWindow: {
            opensOn: '2026-11-01T10:00:00.000Z',
            closesOn: '2026-11-22T10:00:00.000Z',
          },
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'COMPLETED',
            amount: 89,
            currency: 'AUD',
            provider: 'STRIPE',
            createdOn: '2026-11-01T09:59:00Z',
            receivedOn: '2026-11-01T10:00:00.000Z',
          },
        },
      ] as any);

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      expect(await screen.findByText(/take it any time before/i)).toBeInTheDocument();
      expect(screen.getByText('22 Nov 2026')).toBeInTheDocument();
      const expectedLocalTime = new Date('2026-11-22T10:00:00.000Z').toLocaleTimeString('en-GB', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
      expect(screen.getByText(new RegExp(`\\(${expectedLocalTime}\\)`, 'i'))).toBeInTheDocument();
      expect(
        screen.queryByText(/your 21-day test window will open once your test registration is confirmed/i)
      ).not.toBeInTheDocument();
    });

    it('renders safely without inventing a date and surfaces Expiry unavailable when closesOn is invalid', async () => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          status: 'IN_PROGRESS',
          enrolmentDateTime: '2024-11-23T10:00:00Z',
          userProfile: { givenName: 'Jane', familyName: 'Doe' },
          product: {
            id: 'prod-hst',
            name: 'HST',
            fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
          },
          testWindow: {
            opensOn: '2024-11-23T10:00:00Z',
            closesOn: 'invalid-date',
          },
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'COMPLETED',
            amount: 89,
            currency: 'AUD',
            provider: 'STRIPE',
            createdOn: '2025-01-15T09:30:00Z',
          },
        },
      ] as any);

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(screen.getByText(/payment confirmed/i)).toBeInTheDocument();
      });
      expect(screen.getByText(/expiry unavailable/i)).toBeInTheDocument();
      expect(screen.queryByText(/invalid date/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/take it any time before/i)).not.toBeInTheDocument();
    });

    it('surfaces Expiry unavailable without inventing a deadline when CONFIRMED enrolment lacks testWindow', async () => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          status: 'CONFIRMED',
          enrolmentDateTime: '2024-11-23T10:00:00Z',
          userProfile: { givenName: 'Jane', familyName: 'Doe' },
          product: {
            id: 'prod-hst',
            name: 'HST',
            fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
          },
          testWindow: undefined,
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'COMPLETED',
            amount: 89,
            currency: 'AUD',
            provider: 'STRIPE',
            createdOn: '2025-01-15T09:30:00Z',
          },
        },
      ] as any);

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(screen.getByText(/payment confirmed/i)).toBeInTheDocument();
      });
      expect(screen.getByText(/expiry unavailable/i)).toBeInTheDocument();
      expect(
        screen.queryByText(/your 21-day test window will open once your test registration is confirmed/i)
      ).not.toBeInTheDocument();
      expect(screen.queryByText(/take it any time before/i)).not.toBeInTheDocument();
    });

    it('shows "Verify your ID now" button', async () => {
      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /verify your id now/i })).toBeInTheDocument();
      });
    });

    it('shows "Go to Dashboard" button', async () => {
      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /go to dashboard/i })).toBeInTheDocument();
      });
    });

    it('navigates to dashboard when "Go to Dashboard" is clicked', async () => {
      const { render: renderComponent, navigate } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        const button = screen.getByRole('button', { name: /go to dashboard/i });
        button.click();
        expect(navigate).toHaveBeenCalledWith('/dashboard', { replace: true });
      });
    });

    it('stores check-in enrolment and navigates to /check-in/about when "Verify your ID now" is clicked', async () => {
      const { render: renderComponent, navigate } = renderPage('cs_test_123');
      renderComponent();

      const verifyBtn = await screen.findByRole('button', { name: /verify your id now/i });
      verifyBtn.click();

      expect(sessionStorage.getItem('idp-test-check-in-enrolment')).toBe('enrol-123');
      expect(navigate).toHaveBeenCalledWith('/check-in/about');
    });
  });

  describe('Error State', () => {
    it('shows error when session_id is missing', async () => {
      const { render: renderComponent } = renderPage(null);
      renderComponent();

      await waitFor(() => {
        expect(screen.getByText(/payment session id not found/i)).toBeInTheDocument();
      });
    });

    it('shows error when enrolment with matching checkout session is not found', async () => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([]);
      jest.useFakeTimers();

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();
      await runAllPollAttempts();

      expect(screen.getByText(/could not find your payment/i)).toBeInTheDocument();
    });

    it('shows error when getEnrolments fails', async () => {
      jest
        .mocked(EnrolmentService.getEnrolments)
        .mockRejectedValue(new Error('API request failed'));
      jest.useFakeTimers();

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();
      await runAllPollAttempts();

      expect(screen.getByText(/unable to complete payment/i)).toBeInTheDocument();
      expect(screen.queryByText(/api request failed/i)).not.toBeInTheDocument();
    });

    it('shows specific error when payment status is PENDING', async () => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'PENDING',
          },
        },
      ] as any);
      jest.useFakeTimers();

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();
      await runAllPollAttempts();

      expect(screen.getByText(/still being confirmed/i)).toBeInTheDocument();
    });

    it('shows specific error when payment status is FAILED', async () => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'FAILED',
          },
        },
      ] as any);

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        const paymentFailedElement = screen.queryAllByText(/payment failed/i)[0];
        expect(paymentFailedElement).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: /^try again$/i })).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /use a different payment method/i })
      ).toBeInTheDocument();
    });

    it('shows specific error when payment status is EXPIRED', async () => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'EXPIRED',
          },
        },
      ] as any);

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(
          screen.getByRole('heading', { name: /payment session expired/i })
        ).toBeInTheDocument();
      });
      expect(
        screen.getByRole('button', { name: /start a new purchase/i })
      ).toBeInTheDocument();
    });

    it('displays "Dashboard" button in error state', async () => {
      const { render: renderComponent } = renderPage(null);
      renderComponent();

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /dashboard/i })).toBeInTheDocument();
      });
    });

    it('does not show generic "Try again" purchase button when session_id is missing', async () => {
      const { render: renderComponent } = renderPage(null);
      renderComponent();

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /dashboard/i })).toBeInTheDocument();
      });
      expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
    });

    it('navigates to dashboard on "Dashboard" click', async () => {
      const { render: renderComponent, navigate } = renderPage(null);
      renderComponent();

      await waitFor(() => {
        const button = screen.getByRole('button', { name: /dashboard/i });
        button.click();
        expect(navigate).toHaveBeenCalledWith('/dashboard', { replace: true });
      });
    });

    it('navigates to book page on "Start a new purchase" click when expired', async () => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'EXPIRED',
          },
        },
      ] as any);

      const { render: renderComponent, navigate } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        const button = screen.getByRole('button', { name: /start a new purchase/i });
        button.click();
        expect(navigate).toHaveBeenCalledWith('/book', { replace: true });
      });
    });
  });

  describe('Payment Verification', () => {
    it('calls getEnrolments to find matching checkout session', async () => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          enrolmentDateTime: '2024-11-23T10:00:00Z',
          userProfile: { givenName: 'Jane', familyName: 'Doe' },
          product: {
            id: 'prod-123',
            name: 'HST',
            fee: { basePrice: 89, currency: 'AUD', country: 'AUS' },
          },
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'COMPLETED',
            amount: 89,
            currency: 'AUD',
          },
        },
      ] as any);

      const { render: renderComponent } = renderPage('cs_test_123');
      renderComponent();

      await waitFor(() => {
        expect(EnrolmentService.getEnrolments).toHaveBeenCalled();
      });
    });

    it('does not call getEnrolments if session_id is missing', async () => {
      const { render: renderComponent } = renderPage(null);
      renderComponent();

      await waitFor(() => {
        expect(EnrolmentService.getEnrolments).not.toHaveBeenCalled();
      });
    });
  });

  describe('Responsive Design', () => {
    it('applies max-width container', async () => {
      jest.mocked(EnrolmentService.getEnrolments).mockResolvedValue([
        {
          id: 'enrol-123',
          enrolmentDateTime: '2024-11-23T10:00:00Z',
          userProfile: { givenName: 'Jane', familyName: 'Doe' },
          product: {
            id: 'prod-123',
            name: 'HST',
            fee: { basePrice: 89, currency: 'AUD', country: 'AUS' },
          },
          payment: {
            checkoutSessionId: 'cs_test_123',
            status: 'COMPLETED',
            amount: 89,
            currency: 'AUD',
          },
        },
      ] as any);

      const { render: renderComponent } = renderPage('cs_test_123');
      const { container } = renderComponent();

      await waitFor(() => {
        const maxWidthContainer = container.querySelector('.max-w-2xl');
        expect(maxWidthContainer).toBeInTheDocument();
      });
    });
  });
});
