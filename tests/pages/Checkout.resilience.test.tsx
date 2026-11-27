import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Checkout, { PENDING_ENROLMENT_KEY } from '@pages/Checkout/Checkout';
import { ApiError } from '@services/apiClient';

const mockNavigate = jest.fn();
const mockCreateEnrolment = jest.fn();
const mockCreatePaymentSession = jest.fn();
const mockLocation: { state: unknown } = { state: null };

jest.mock('@stripe/stripe-js', () => ({
  loadStripe: jest.fn().mockResolvedValue({
    elements: jest.fn().mockReturnValue({}),
  }),
}));

jest.mock('@stripe/react-stripe-js', () => ({
  EmbeddedCheckoutProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  EmbeddedCheckout: () => <div data-testid="stripe-embedded-checkout">Stripe Embedded Checkout</div>,
}));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation,
}));

jest.mock('@services', () => ({
  EnrolmentService: {
    get createEnrolment() {
      return mockCreateEnrolment;
    },
    get createPaymentSession() {
      return mockCreatePaymentSession;
    },
  },
}));

const PRODUCT = {
  id: 'product-123',
  name: 'IDP English Test',
  description: 'HST',
  status: 'ACTIVE',
  fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }],
};

function renderCheckout(state: unknown) {
  mockLocation.state = state;
  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <Checkout />
    </MemoryRouter>
  );
}

describe('Checkout resilience (MSP-332)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    mockCreateEnrolment.mockResolvedValue({ id: 'enrol-123', status: 'IN_PROGRESS' });
    mockCreatePaymentSession.mockResolvedValue({
      enrolmentId: 'enrol-123',
      checkoutSessionId: 'cs_test_123',
      clientSecret: 'pi_secret_test',
      publishableKey: 'pk_test_123',
      status: 'PENDING',
    });
  });

  it('persists enrolmentId in navigation state before starting payment session', async () => {
    renderCheckout({ product: PRODUCT });

    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
    });

    expect(mockNavigate).toHaveBeenCalledWith('/checkout', {
      replace: true,
      state: { product: PRODUCT, enrolmentId: 'enrol-123' },
    });
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBe('enrol-123');
    expect(mockCreatePaymentSession).toHaveBeenCalledWith('enrol-123');
  });

  it('prevents duplicate enrolment or session creation on refresh when enrolmentId already exists in state', async () => {
    renderCheckout({ product: PRODUCT, enrolmentId: 'enrol-existing' });

    expect(await screen.findByText(/checkout already started/i)).toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /go to dashboard/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
  });

  it('displays title and formatted DD/MM/YYYY local date for 409 PURCHASE_LIMIT_REACHED on createEnrolment', async () => {
    const eligibleLocal = new Date(2026, 10, 29, 14, 0, 0); // 29/11/2026 in local timezone
    mockCreateEnrolment.mockRejectedValueOnce(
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

    renderCheckout({ product: PRODUCT });

    expect(
      await screen.findByRole('heading', { name: /test purchase limit reached/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/you can purchase another test from 29\/11\/2026\./i)).toBeInTheDocument();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /go to dashboard/i })).toBeInTheDocument();
  });

  it('displays formatted 409 PURCHASE_LIMIT_REACHED when thrown by createPaymentSession', async () => {
    const eligibleLocal = new Date(2026, 11, 5, 9, 30, 0); // 05/12/2026 in local timezone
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

    renderCheckout({ product: PRODUCT });

    expect(
      await screen.findByRole('heading', { name: /test purchase limit reached/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/05\/12\/2026/)).toBeInTheDocument();
  });

  it('handles 409 already-paid response without starting another checkout or routing to /book', async () => {
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid', {
        message: 'The enrolment is already paid',
      })
    );

    renderCheckout({ product: PRODUCT });

    expect(
      await screen.findByRole('heading', { name: /payment already completed/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/already been paid for/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /back to test selection/i })).not.toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: /go to dashboard/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
  });

  it('sanitizes technical API errors instead of exposing raw infrastructure details', async () => {
    mockCreateEnrolment.mockRejectedValueOnce(
      new ApiError(500, 'Internal Server Error', 'DynamoDB timeout arn:aws:dynamodb:ap-southeast-1:table')
    );

    renderCheckout({ product: PRODUCT });

    expect(
      await screen.findByRole('heading', { name: /payment service unavailable/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/dynamodb|arn:aws/i)).not.toBeInTheDocument();
  });

  it('mounts Stripe Embedded Checkout for failed-payment recovery without creating an enrolment or extra session', async () => {
    const { loadStripe } = await import('@stripe/stripe-js');
    const recoverySession = {
      enrolmentId: 'enrol-failed',
      checkoutSessionId: 'cs_retry_999',
      clientSecret: 'cs_secret_retry_999',
      publishableKey: 'pk_test_retry_999',
      status: 'PENDING',
    };

    renderCheckout({
      product: PRODUCT,
      enrolmentId: 'enrol-failed',
      paymentSession: recoverySession,
      isRecovery: true,
    });

    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
    });

    expect(loadStripe).toHaveBeenCalledWith('pk_test_retry_999');
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBe('enrol-failed');

    // Secret must be stripped from replaced history state so refresh will not reuse or recreate it.
    expect(mockNavigate).toHaveBeenCalledWith('/checkout', {
      replace: true,
      state: {
        product: PRODUCT,
        enrolmentId: 'enrol-failed',
        isRecovery: true,
      },
    });
  });

  it('shows a safe message on browser refresh during recovery instead of creating another session', async () => {
    renderCheckout({
      product: PRODUCT,
      enrolmentId: 'enrol-failed',
      isRecovery: true,
    });

    expect(
      await screen.findByRole('heading', { name: /payment attempt already started/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/cannot be resumed after refreshing/i)).toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /go to dashboard/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
  });
});
