import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Checkout, { PENDING_ENROLMENT_KEY } from '@pages/Checkout/Checkout';
import { ApiError } from '@services/apiClient';
import type { Enrolment } from '@services/enrolment';
import { EnrolmentStatus, PaymentStatus } from '@services/enrolment/types/shared.types';

const mockNavigate = jest.fn();
const mockGetEnrolments = jest.fn();
const mockCreateEnrolment = jest.fn();
const mockCreatePaymentSession = jest.fn();
const mockLoadStripe = jest.fn();
const mockLocation: { state: unknown } = { state: null };

jest.mock('@stripe/stripe-js', () => ({
  loadStripe: (...args: unknown[]) => mockLoadStripe(...args),
}));

jest.mock('@stripe/react-stripe-js', () => ({
  EmbeddedCheckoutProvider: ({
    children,
    options,
  }: {
    children: React.ReactNode;
    options?: { clientSecret?: string | null };
  }) => (
    <div data-testid="embedded-checkout-provider" data-client-secret={options?.clientSecret ?? ''}>
      {children}
    </div>
  ),
  EmbeddedCheckout: () => <div data-testid="stripe-embedded-checkout">Stripe Embedded Checkout</div>,
}));

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation,
}));

jest.mock('@services', () => ({
  EnrolmentService: {
    get getEnrolments() {
      return mockGetEnrolments;
    },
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
  status: 'ACTIVE' as const,
  fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }],
};

function makeEnrolment(
  id: string,
  paymentStatus?: PaymentStatus,
  overrides: {
    productId?: string;
    enrolmentStatus?: Enrolment['status'];
    amount?: number;
  } = {}
): Enrolment {
  return {
    id,
    userProfileId: 'profile-1',
    userProfile: {
      id: 'profile-1',
      sub: 'sub-1',
      givenName: 'Jane',
      familyName: 'Doe',
      email: 'jane@example.com',
      dateOfBirth: '1990-01-01',
    },
    product: {
      id: overrides.productId ?? 'product-123',
      name: 'IDP English Test',
      fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
    },
    status: (overrides.enrolmentStatus ?? 'IN_PROGRESS') as Enrolment['status'],
    enrolmentDateTime: '2026-11-10T10:00:00.000Z',
    createdOn: '2026-11-10T10:00:00.000Z',
    modifiedOn: '2026-11-10T10:00:00.000Z',
    createdBy: 'system',
    modifiedBy: 'system',
    payment: paymentStatus
      ? {
          provider: 'STRIPE',
          status: paymentStatus,
          amount: overrides.amount ?? 89,
          currency: 'AUD',
        }
      : undefined,
  };
}

function renderCheckout(state: unknown) {
  mockLocation.state = state;
  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <Checkout />
    </MemoryRouter>
  );
}

describe('Checkout recovery & normal purchase flow (T23 / R4.1–R4.3)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    mockGetEnrolments.mockResolvedValue([]);
    mockCreateEnrolment.mockResolvedValue(makeEnrolment('enrol-created-1'));
    mockCreatePaymentSession.mockResolvedValue({
      enrolmentId: 'enrol-created-1',
      checkoutSessionId: 'cs_test_default',
      clientSecret: 'cs_secret_default',
      publishableKey: 'pk_test_default',
      status: 'PENDING',
    });
    mockLoadStripe.mockResolvedValue({ elements: jest.fn().mockReturnValue({}) });
  });

  it('mounts Stripe Embedded Checkout in recovery mode for existing enrolmentId without creating duplicate enrolment or calling /payments', async () => {
    const recoverySession = {
      enrolmentId: 'enrol-recovery-1',
      checkoutSessionId: 'cs_open_session',
      clientSecret: 'cs_secret_recovery_session',
      publishableKey: 'pk_test_recovery_session',
      status: PaymentStatus.FAILED,
    };

    const { unmount } = renderCheckout({
      product: PRODUCT,
      enrolmentId: 'enrol-recovery-1',
      paymentSession: recoverySession,
      isRecovery: true,
    });

    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
    });

    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(mockGetEnrolments).not.toHaveBeenCalled();
    expect(mockLoadStripe).toHaveBeenCalledWith('pk_test_recovery_session');
    expect(screen.getByTestId('embedded-checkout-provider')).toHaveAttribute(
      'data-client-secret',
      'cs_secret_recovery_session'
    );
    expect(mockNavigate).toHaveBeenCalledWith('/checkout', {
      replace: true,
      state: { product: PRODUCT, enrolmentId: 'enrol-recovery-1', isRecovery: true },
    });
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBe('enrol-recovery-1');

    unmount();
  });

  it('creates a new enrolment in normal checkout flow even when unpaid or completed enrolments exist (no 1-active-enrolment restriction)', async () => {
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment('enrol-pending-1', PaymentStatus.PENDING),
      makeEnrolment('enrol-failed-1', PaymentStatus.FAILED),
      makeEnrolment('enrol-zero-paid', PaymentStatus.COMPLETED, {
        productId: 'product-123',
        enrolmentStatus: EnrolmentStatus.IN_PROGRESS,
        amount: 0,
      }),
    ]);

    renderCheckout({ product: PRODUCT });

    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
    });

    expect(mockGetEnrolments).not.toHaveBeenCalled();
    expect(mockCreateEnrolment).toHaveBeenCalledWith({ productId: 'product-123' });
    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
    expect(mockCreatePaymentSession).toHaveBeenCalledWith('enrol-created-1');
    expect(mockNavigate).toHaveBeenCalledWith('/checkout', {
      replace: true,
      state: { product: PRODUCT, enrolmentId: 'enrol-created-1' },
    });
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBe('enrol-created-1');
  });

  it('refreshes enrolments on HTTP 409 already-paid and shows paid/success state when payment.status is COMPLETED without retrying', async () => {
    mockGetEnrolments.mockResolvedValueOnce([
      makeEnrolment('enrol-created-1', PaymentStatus.COMPLETED, {
        enrolmentStatus: EnrolmentStatus.IN_PROGRESS,
        amount: 0,
      }),
    ]);
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid', {
        message: 'The enrolment is already paid',
      })
    );

    renderCheckout({ product: PRODUCT });

    const paidStatus = await screen.findByRole('status');
    expect(paidStatus).toHaveTextContent(/payment already completed/i);
    expect(paidStatus).toHaveTextContent(/no duplicate charge or new enrolment was created/i);
    await waitFor(() => {
      expect(paidStatus).toHaveFocus();
    });
    expect(screen.queryByTestId('stripe-embedded-checkout')).not.toBeInTheDocument();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrolment).toHaveBeenCalledTimes(1);
    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: /go to dashboard/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
  });

  it('shows sanitized error when 409 refresh fails or loadStripe resolves to null', async () => {
    mockGetEnrolments.mockRejectedValueOnce(new Error('Network fail'));
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    const run1 = renderCheckout({ product: PRODUCT });

    const alertRegion = await screen.findByRole('alert');
    expect(alertRegion).toHaveTextContent(/payment already completed/i);
    expect(mockCreateEnrolment).toHaveBeenCalledTimes(1);
    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
    run1.unmount();

    mockCreateEnrolment.mockResolvedValueOnce(makeEnrolment('enrol-null-stripe'));
    mockCreatePaymentSession.mockResolvedValueOnce({
      enrolmentId: 'enrol-null-stripe',
      checkoutSessionId: 'cs_null_stripe',
      clientSecret: 'cs_secret_null',
      publishableKey: 'pk_test_null',
      status: 'PENDING',
    });
    mockLoadStripe.mockResolvedValueOnce(null);

    const run2 = renderCheckout({ product: PRODUCT });

    expect(
      await screen.findByRole('heading', { name: /failed to load checkout/i })
    ).toBeInTheDocument();
    run2.unmount();
  });

  it('unmounts cleanly while createEnrolment is in flight without calling createPaymentSession', async () => {
    let resolveEnrolment: ((value: Enrolment) => void) | undefined;
    mockCreateEnrolment.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveEnrolment = resolve;
        })
    );

    const { unmount } = renderCheckout({ product: PRODUCT });
    unmount();
    resolveEnrolment?.(makeEnrolment('enrol-late', PaymentStatus.PENDING));

    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
  });
});
