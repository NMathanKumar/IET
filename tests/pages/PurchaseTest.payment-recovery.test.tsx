import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import Checkout from '@pages/Checkout/Checkout';
import PurchaseTest from '@pages/PurchaseTest/PurchaseTest';
import { ApiError } from '@services/apiClient';
import type { Enrolment } from '@services/enrolment';
import { PaymentStatus } from '@services/enrolment/types/shared.types';
import { PENDING_ENROLMENT_KEY } from '@utils/paymentErrors';

const mockGetProducts = jest.fn();
const mockGetEnrolments = jest.fn();
const mockRetryFailedPayment = jest.fn();
const mockResumePendingPayment = jest.fn();
const mockCreatePaymentSession = jest.fn();
const mockCreateEnrolment = jest.fn();
const mockLoadStripe = jest.fn();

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

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => ({ user: { username: 'test@example.com' }, isLoading: false }),
}));

jest.mock('@layouts/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@services/product', () => ({
  get getProducts() {
    return mockGetProducts;
  },
}));

jest.mock('@services/enrolment', () => ({
  get getEnrolments() {
    return mockGetEnrolments;
  },
  get retryFailedPayment() {
    return mockRetryFailedPayment;
  },
  get resumePendingPayment() {
    return mockResumePendingPayment;
  },
  get createPaymentSession() {
    return mockCreatePaymentSession;
  },
  get createEnrolment() {
    return mockCreateEnrolment;
  },
}));

jest.mock('@services', () => ({
  EnrolmentService: {
    get getEnrolments() {
      return mockGetEnrolments;
    },
    get retryFailedPayment() {
      return mockRetryFailedPayment;
    },
    get resumePendingPayment() {
      return mockResumePendingPayment;
    },
    get createPaymentSession() {
      return mockCreatePaymentSession;
    },
    get createEnrolment() {
      return mockCreateEnrolment;
    },
  },
}));

const PRODUCT = {
  id: 'product-1',
  name: 'IDP English Test',
  description: 'Full IDP English Test',
  status: 'ACTIVE' as const,
  fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }],
};

const RECOVERY_SESSION = {
  enrolmentId: 'enrol-unpaid-1',
  checkoutSessionId: 'cs_retry_book_1',
  clientSecret: 'cs_secret_retry_book',
  publishableKey: 'pk_test_retry_book',
  status: 'PENDING' as const,
};

function makeEnrolment(
  paymentStatus?: PaymentStatus | string,
  enrolmentStatus = 'IN_PROGRESS',
  overrides: {
    id?: string;
    productId?: string;
    paymentAmount?: number;
    enrolmentDateTime?: string;
    paymentReceivedOn?: string;
    paymentCreatedOn?: string;
    testWindowClosesOn?: string;
  } = {}
): Enrolment {
  return {
    id: overrides.id ?? 'enrol-unpaid-1',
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
      id: overrides.productId ?? 'product-1',
      name: 'IDP English Test',
      fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
    },
    status: enrolmentStatus as Enrolment['status'],
    enrolmentDateTime: overrides.enrolmentDateTime ?? '2026-11-10T10:00:00.000Z',
    createdOn: '2026-11-10T10:00:00.000Z',
    modifiedOn: '2026-11-10T10:00:00.000Z',
    createdBy: 'system',
    modifiedBy: 'system',
    testWindow: overrides.testWindowClosesOn
      ? { opensOn: '2026-11-10T10:00:00.000Z', closesOn: overrides.testWindowClosesOn }
      : undefined,
    payment: paymentStatus
      ? {
          provider: 'STRIPE',
          status: paymentStatus as PaymentStatus,
          amount: overrides.paymentAmount ?? 89,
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

function renderBookPage(useRealCheckout = false) {
  return render(
    <MemoryRouter initialEntries={['/book']}>
      <Routes>
        <Route path="/book" element={<PurchaseTest />} />
        <Route path="/checkout" element={useRealCheckout ? <Checkout /> : <CheckoutSpy />} />
        <Route path="/dashboard" element={<div data-testid="dashboard-page">Dashboard</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('PurchaseTest (/book) unpaid enrolment continuation (T23 / R4.1)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sessionStorage.clear();
    mockGetProducts.mockResolvedValue([PRODUCT]);
    mockGetEnrolments.mockResolvedValue([]);
    mockCreatePaymentSession.mockResolvedValue(RECOVERY_SESSION);
    mockRetryFailedPayment.mockResolvedValue(RECOVERY_SESSION);
    mockLoadStripe.mockResolvedValue({ elements: jest.fn().mockReturnValue({}) });
    mockResumePendingPayment.mockResolvedValue({
      enrolmentId: 'enrol-unpaid-1',
      action: 'resume-pending',
      supported: false,
      title: 'Unable to resume payment online',
      message:
        'Continuing a pending card payment is not enabled yet while session validity confirmation is finalised. Please do not start another purchase — check your dashboard again shortly.',
    });
  });

  it('renders embedded PaymentFailureCard for FAILED enrolment and shows both Continue payment and Buy another test', async () => {
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment(PaymentStatus.FAILED, 'IN_PROGRESS', {
        paymentReceivedOn: '2026-11-15T12:00:00.000Z',
      }),
    ]);

    renderBookPage();

    expect(await screen.findByText(/last attempt 15 nov 2026 · payment failed/i)).toBeInTheDocument();
    expect(screen.getByText(/you haven't been charged\./i)).toBeInTheDocument();
    expect(screen.getByText(/enrol-unpaid-1/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /contact support/i })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:support@idpenglishtest.com')
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue payment/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /buy another test/i })).toHaveAttribute(
      'href',
      '/checkout'
    );
  });

  it('retries FAILED payment from PaymentFailureCard on existing enrolmentId without creating a duplicate enrolment', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.FAILED)]);

    renderBookPage();

    await userEvent.click(
      await screen.findByRole('button', { name: /use a different payment method/i })
    );

    expect(mockRetryFailedPayment).toHaveBeenCalledWith(
      'enrol-unpaid-1',
      'different-card',
      PaymentStatus.FAILED
    );
    expect(mockCreateEnrolment).not.toHaveBeenCalled();

    const checkoutPage = await screen.findByTestId('checkout-page');
    const navState = JSON.parse(checkoutPage.textContent || '{}');
    expect(navState.enrolmentId).toBe('enrol-unpaid-1');
    expect(navState.isRecovery).toBe(true);
    expect(navState.paymentSession).toEqual(RECOVERY_SESSION);
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBe('enrol-unpaid-1');
  });

  it('reuses existing enrolmentId when clicking Continue payment on the product card for FAILED payment', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.FAILED)]);

    renderBookPage();

    const continueBtn = await screen.findByRole('button', { name: /continue payment/i });
    await userEvent.click(continueBtn);

    expect(mockRetryFailedPayment).toHaveBeenCalledWith(
      'enrol-unpaid-1',
      'retry-same-card',
      PaymentStatus.FAILED
    );
    expect(mockCreateEnrolment).not.toHaveBeenCalled();

    const checkoutPage = await screen.findByTestId('checkout-page');
    const navState = JSON.parse(checkoutPage.textContent || '{}');
    expect(navState.enrolmentId).toBe('enrol-unpaid-1');
    expect(navState.isRecovery).toBe(true);
    expect(navState.paymentSession).toEqual(RECOVERY_SESSION);
  });

  it('allows Buy another test via normal purchase flow when a FAILED enrolment exists without blocking or forcing reuse', async () => {
    const newSession = {
      enrolmentId: 'enrol-new-2',
      checkoutSessionId: 'cs_new_2',
      clientSecret: 'cs_secret_new_2',
      publishableKey: 'pk_test_new_2',
      status: 'PENDING' as const,
    };
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.FAILED)]);
    mockCreateEnrolment.mockResolvedValueOnce(
      makeEnrolment(undefined, 'IN_PROGRESS', { id: 'enrol-new-2' })
    );
    mockCreatePaymentSession.mockResolvedValueOnce(newSession);

    renderBookPage(true);

    const buyAnotherLink = await screen.findByRole('link', { name: /buy another test/i });
    await userEvent.click(buyAnotherLink);

    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
    });

    expect(mockCreateEnrolment).toHaveBeenCalledWith({ productId: 'product-1' });
    expect(mockCreatePaymentSession).toHaveBeenCalledWith('enrol-new-2');
    expect(mockCreatePaymentSession).not.toHaveBeenCalledWith('enrol-unpaid-1');
    expect(mockRetryFailedPayment).not.toHaveBeenCalled();
  });

  it('guards against rapid duplicate clicks and shows sanitized 409 PURCHASE_LIMIT_REACHED error when CTA retry fails', async () => {
    const eligibleLocal = new Date(2026, 11, 20, 10, 0, 0);
    let rejectRetry: ((err: unknown) => void) | undefined;
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.FAILED)]);
    mockRetryFailedPayment.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectRetry = reject;
        })
    );

    renderBookPage();

    const continueBtn = await screen.findByRole('button', { name: /continue payment/i });
    fireEvent.click(continueBtn);
    fireEvent.click(continueBtn);

    expect(mockRetryFailedPayment).toHaveBeenCalledTimes(1);
    expect(continueBtn).toBeDisabled();
    expect(continueBtn).toHaveAttribute('aria-busy', 'true');

    rejectRetry?.(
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

    expect(await screen.findByText(/test purchase limit reached/i)).toBeInTheDocument();
    expect(screen.getByText(/20\/12\/2026/)).toBeInTheDocument();
    expect(continueBtn).toBeDisabled();
    expect(screen.getByRole('button', { name: /purchase limit reached/i })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /buy another test/i })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view your tests on dashboard/i })).toHaveAttribute(
      'href',
      '/dashboard'
    );
    expect(screen.queryByTestId('checkout-page')).not.toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('shows informational PENDING warning directing user to Dashboard without calling payments or blocking purchase', async () => {
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment(PaymentStatus.PENDING, 'IN_PROGRESS', {
        paymentCreatedOn: '2026-11-16T09:00:00.000Z',
      }),
    ]);

    renderBookPage();

    expect(await screen.findByText(/last attempt 16 nov 2026 · payment pending/i)).toBeInTheDocument();
    expect(screen.getByText(/your previous payment is still pending/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /check on dashboard/i })).toHaveAttribute(
      'href',
      '/dashboard'
    );
    expect(screen.queryByRole('button', { name: /complete payment/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /continue pending payment/i })
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /purchase test/i })).toHaveAttribute(
      'href',
      '/checkout'
    );
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    expect(mockResumePendingPayment).not.toHaveBeenCalled();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('allows starting a separate purchase when a PENDING enrolment exists without calling payments for the pending enrolment', async () => {
    const separateSession = {
      enrolmentId: 'enrol-separate-2',
      checkoutSessionId: 'cs_separate_2',
      clientSecret: 'cs_secret_separate_2',
      publishableKey: 'pk_test_separate_2',
      status: 'PENDING' as const,
    };
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.PENDING)]);
    mockCreateEnrolment.mockResolvedValueOnce(
      makeEnrolment(undefined, 'IN_PROGRESS', { id: 'enrol-separate-2' })
    );
    mockCreatePaymentSession.mockResolvedValueOnce(separateSession);

    renderBookPage(true);

    const purchaseLink = await screen.findByRole('link', { name: /purchase test/i });
    await userEvent.click(purchaseLink);

    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
    });

    expect(mockLoadStripe).toHaveBeenCalledWith('pk_test_separate_2');
    expect(screen.getByTestId('embedded-checkout-provider')).toHaveAttribute(
      'data-client-secret',
      'cs_secret_separate_2'
    );
    expect(mockCreateEnrolment).toHaveBeenCalledWith({ productId: 'product-1' });
    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
    expect(mockCreatePaymentSession).toHaveBeenCalledWith('enrol-separate-2');
    expect(mockCreatePaymentSession).not.toHaveBeenCalledWith('enrol-unpaid-1');
    expect(mockResumePendingPayment).not.toHaveBeenCalled();
  });

  it('reuses existing enrolmentId when restarting an EXPIRED session while keeping Buy another test available', async () => {
    const refreshedSession = {
      enrolmentId: 'enrol-unpaid-1',
      checkoutSessionId: 'cs_new_after_expiry',
      clientSecret: 'cs_secret_after_expiry',
      publishableKey: 'pk_test_after_expiry',
      status: 'PENDING' as const,
    };
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment(PaymentStatus.EXPIRED, 'IN_PROGRESS', {
        paymentCreatedOn: '2026-11-12T08:00:00.000Z',
      }),
    ]);
    mockCreatePaymentSession.mockResolvedValueOnce(refreshedSession);

    renderBookPage();

    expect(
      await screen.findByText(/last attempt 12 nov 2026 · payment session expired/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/your previous checkout session expired/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue payment/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /buy another test/i })).toHaveAttribute(
      'href',
      '/checkout'
    );
    expect(screen.queryByRole('link', { name: /purchase test/i })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /restart payment/i }));

    expect(mockCreatePaymentSession).toHaveBeenCalledWith('enrol-unpaid-1');
    expect(mockCreateEnrolment).not.toHaveBeenCalled();

    const checkoutPage = await screen.findByTestId('checkout-page');
    const navState = JSON.parse(checkoutPage.textContent || '{}');
    expect(navState.enrolmentId).toBe('enrol-unpaid-1');
    expect(navState.isRecovery).toBe(true);
    expect(navState.paymentSession).toEqual(refreshedSession);
  });

  it('reuses existing enrolmentId when clicking hero Continue payment CTA for EXPIRED payment', async () => {
    const refreshedSession = {
      enrolmentId: 'enrol-unpaid-1',
      checkoutSessionId: 'cs_hero_after_expiry',
      clientSecret: 'cs_secret_hero_expiry',
      publishableKey: 'pk_test_hero_expiry',
      status: 'PENDING' as const,
    };
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.EXPIRED)]);
    mockCreatePaymentSession.mockResolvedValueOnce(refreshedSession);

    renderBookPage();

    await userEvent.click(await screen.findByRole('button', { name: /continue payment/i }));

    expect(mockCreatePaymentSession).toHaveBeenCalledWith('enrol-unpaid-1');
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    const checkoutPage = await screen.findByTestId('checkout-page');
    const navState = JSON.parse(checkoutPage.textContent || '{}');
    expect(navState.enrolmentId).toBe('enrol-unpaid-1');
    expect(navState.isRecovery).toBe(true);
    expect(navState.paymentSession).toEqual(refreshedSession);
  });

  it('does not treat an unpaid enrolment for a different product.id as triggering unpaid banners for the displayed product', async () => {
    mockGetEnrolments.mockResolvedValue([
      makeEnrolment(PaymentStatus.PENDING, 'IN_PROGRESS', {
        id: 'enrol-other-product',
        productId: 'product-other',
      }),
    ]);

    renderBookPage();

    const purchaseLink = await screen.findByRole('link', { name: /purchase test/i });
    expect(purchaseLink).toHaveAttribute('href', '/checkout');
    expect(screen.queryByText(/your previous payment is still pending/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /continue payment/i })).not.toBeInTheDocument();
  });

  it('prevents double-click submissions and displays sanitized API errors during EXPIRED recovery', async () => {
    let rejectSession: ((err: unknown) => void) | undefined;
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.EXPIRED)]);
    mockCreatePaymentSession.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectSession = reject;
        })
    );

    renderBookPage();

    const restartBtn = await screen.findByRole('button', { name: /restart payment/i });
    fireEvent.click(restartBtn);
    fireEvent.click(restartBtn);

    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
    expect(restartBtn).toBeDisabled();
    expect(restartBtn).toHaveAttribute('aria-busy', 'true');

    rejectSession?.(new ApiError(500, 'Internal Server Error', 'DynamoDB arn:aws:internal'));

    const ctaAlert = await screen.findByRole('alert');
    expect(ctaAlert).toHaveTextContent(/payment service unavailable/i);
    expect(ctaAlert).toHaveAttribute('id', 'book-cta-error');
    expect(ctaAlert.closest('[tabindex="-1"]')).toHaveFocus();
    expect(screen.queryByText(/dynamodb|arn:aws/i)).not.toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('handles HTTP 409 already-paid on EXPIRED recovery by refreshing enrolments and showing paid state ($0 promo included) without retrying', async () => {
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-unpaid-1');
    mockGetEnrolments
      .mockResolvedValueOnce([makeEnrolment(PaymentStatus.EXPIRED)])
      .mockResolvedValueOnce([
        makeEnrolment(PaymentStatus.COMPLETED, 'IN_PROGRESS', { paymentAmount: 0 }),
      ]);
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid', {
        message: 'The enrolment is already paid',
      })
    );

    renderBookPage();

    await userEvent.click(await screen.findByRole('button', { name: /restart payment/i }));

    const successBanner = await screen.findByRole('status');
    expect(successBanner).toHaveTextContent(/payment already completed/i);
    expect(successBanner).toHaveTextContent(/no duplicate charge or new enrolment was created/i);
    expect(successBanner.closest('[tabindex="-1"]')).toHaveFocus();
    expect(screen.getAllByRole('link', { name: /go to dashboard/i })[0]).toHaveAttribute(
      'href',
      '/dashboard'
    );
    expect(screen.queryByRole('button', { name: /restart payment/i })).not.toBeInTheDocument();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(2);
    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();
  });

  it('handles HTTP 409 already-paid from embedded FAILED card retry by refreshing enrolments and showing paid state', async () => {
    sessionStorage.setItem(PENDING_ENROLMENT_KEY, 'enrol-unpaid-1');
    mockGetEnrolments
      .mockResolvedValueOnce([makeEnrolment(PaymentStatus.FAILED)])
      .mockResolvedValueOnce([makeEnrolment(PaymentStatus.COMPLETED, 'IN_PROGRESS')]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderBookPage();

    await userEvent.click(await screen.findByRole('button', { name: /^try again$/i }));

    const successBanner = await screen.findByRole('status');
    expect(successBanner).toHaveTextContent(/payment already completed/i);
    expect(successBanner.closest('[tabindex="-1"]')).toHaveFocus();
    expect(screen.queryByText(/you haven't been charged\./i)).not.toBeInTheDocument();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(2);
    expect(mockRetryFailedPayment).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(PENDING_ENROLMENT_KEY)).toBeNull();
  });

  it('falls back to calm info alert when 409 refresh shows payment is still not COMPLETED and disables retry', async () => {
    mockGetEnrolments
      .mockResolvedValueOnce([makeEnrolment(PaymentStatus.EXPIRED)])
      .mockResolvedValueOnce([makeEnrolment(PaymentStatus.EXPIRED)]);
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    renderBookPage();

    const restartBtn = await screen.findByRole('button', { name: /restart payment/i });
    await userEvent.click(restartBtn);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/payment already completed/i);
    expect(alert).toHaveAttribute('id', 'book-cta-error');
    expect(screen.getByTestId('alert-info')).toHaveAttribute('role', 'alert');
    expect(alert.closest('[tabindex="-1"]')).toHaveFocus();
    expect(restartBtn).toBeDisabled();
    expect(mockGetEnrolments).toHaveBeenCalledTimes(2);
    expect(mockCreatePaymentSession).toHaveBeenCalledTimes(1);
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('disables checkout CTA while existing enrolments are still loading to prevent race duplicate enrolments', async () => {
    let resolveEnrolments: ((value: Enrolment[]) => void) | undefined;
    mockGetEnrolments.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveEnrolments = resolve;
        })
    );

    renderBookPage();

    const checkingBtn = await screen.findByRole('button', {
      name: /checking existing purchases/i,
    });
    expect(checkingBtn).toBeDisabled();
    expect(checkingBtn).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('link', { name: /purchase test/i })).not.toBeInTheDocument();

    resolveEnrolments?.([makeEnrolment(PaymentStatus.FAILED)]);

    expect(await screen.findByRole('button', { name: /continue payment/i })).toBeEnabled();
    expect(screen.getByRole('link', { name: /buy another test/i })).toHaveAttribute(
      'href',
      '/checkout'
    );
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('recovers cleanly with Try again when getProducts fails transiently', async () => {
    mockGetProducts
      .mockRejectedValueOnce(new ApiError(500, 'Internal Server Error', 'DynamoDB arn:aws:prod'))
      .mockResolvedValueOnce([PRODUCT]);

    renderBookPage();

    expect(
      await screen.findByRole('heading', { name: /payment service unavailable/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/arn:aws:prod/i)).not.toBeInTheDocument();
    const tryAgainBtn = screen.getByRole('button', { name: /try again/i });

    await userEvent.click(tryAgainBtn);

    expect(await screen.findByRole('link', { name: /purchase test/i })).toHaveAttribute(
      'href',
      '/checkout'
    );
  });

  it('blocks card purchases on /book when embedded FAILED retry hits 409 PURCHASE_LIMIT_REACHED', async () => {
    const eligibleLocal = new Date(2026, 11, 25, 10, 0, 0);
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.FAILED)]);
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

    renderBookPage();

    const cardTryAgainBtn = await screen.findByRole('button', { name: /^try again$/i });
    await userEvent.click(cardTryAgainBtn);

    expect(await screen.findByText(/test purchase limit reached/i)).toBeInTheDocument();
    expect(screen.getByText(/25\/12\/2026/)).toBeInTheDocument();
    expect(cardTryAgainBtn).toBeDisabled();
    expect(screen.getByRole('button', { name: /purchase limit reached/i })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /buy another test/i })).not.toBeInTheDocument();
  });

  it('disables purchase CTAs and offers Sign in to primary account when CTA retry hits DUPLICATE_ACCOUNT', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.FAILED)]);
    mockRetryFailedPayment.mockRejectedValueOnce(
      new ApiError(403, 'Forbidden', 'Secondary identity key mismatch', {
        code: 'DUPLICATE_ACCOUNT',
      })
    );

    renderBookPage();

    await userEvent.click(await screen.findByRole('button', { name: /continue payment/i }));

    const ctaUnavailable = await screen.findByText(/purchase unavailable on this account/i);
    const ctaAlert = ctaUnavailable.closest('[role="alert"]') as HTMLElement;
    expect(ctaAlert).toBeInTheDocument();
    expect(screen.queryByText(/identity key mismatch/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /purchase unavailable/i })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /sign in to primary account/i })
    ).toBeInTheDocument();
    expect(
      within(ctaAlert).getByRole('link', { name: /contact support/i })
    ).toHaveAttribute('href', expect.stringContaining('mailto:support@idpenglishtest.com'));
  });

  it('coordinates in-flight and 409 PURCHASE_LIMIT_REACHED locking between Continue payment CTA and embedded PaymentFailureCard (T35 / T36)', async () => {
    const eligibleLocal = new Date(2026, 11, 28, 9, 0, 0);
    let rejectRetry: ((err: unknown) => void) | undefined;
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.FAILED)]);
    mockRetryFailedPayment.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectRetry = reject;
        })
    );

    renderBookPage();

    const continueBtn = await screen.findByRole('button', { name: /continue payment/i });
    const cardTryAgainBtn = screen.getByRole('button', { name: /^try again$/i });
    const cardDifferentBtn = screen.getByRole('button', { name: /use a different payment method/i });

    fireEvent.click(continueBtn);
    expect(cardTryAgainBtn).toBeDisabled();
    expect(cardDifferentBtn).toBeDisabled();
    fireEvent.click(cardTryAgainBtn);
    expect(mockRetryFailedPayment).toHaveBeenCalledTimes(1);

    rejectRetry?.(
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

    expect(await screen.findByText(/28\/12\/2026/)).toBeInTheDocument();
    expect(cardTryAgainBtn).toBeDisabled();
    expect(cardDifferentBtn).toBeDisabled();
    expect(screen.getByRole('button', { name: /purchase limit reached/i })).toBeDisabled();
  });

  it('prevents overlapping Continue payment calls while embedded PaymentFailureCard retry is in flight and locks card on DUPLICATE_ACCOUNT (T36)', async () => {
    let rejectCardRetry: ((err: unknown) => void) | undefined;
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.FAILED)]);
    mockRetryFailedPayment.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectCardRetry = reject;
        })
    );

    renderBookPage();

    const cardTryAgainBtn = await screen.findByRole('button', { name: /^try again$/i });
    const continueBtn = screen.getByRole('button', { name: /continue payment/i });

    fireEvent.click(cardTryAgainBtn);
    expect(continueBtn).toBeDisabled();
    fireEvent.click(continueBtn);
    expect(mockRetryFailedPayment).toHaveBeenCalledTimes(1);

    rejectCardRetry?.(
      new ApiError(403, 'Forbidden', 'Secondary account match', {
        code: 'DUPLICATE_ACCOUNT',
      })
    );

    expect(await screen.findByText(/purchase unavailable on this account/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /purchase unavailable/i })).toBeDisabled();
    expect(screen.queryByRole('link', { name: /buy another test/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('shows sanitized inline error without navigating when Continue payment receives incomplete credentials', async () => {
    mockGetEnrolments.mockResolvedValue([makeEnrolment(PaymentStatus.FAILED)]);
    mockRetryFailedPayment.mockResolvedValueOnce({
      enrolmentId: 'enrol-unpaid-1',
      checkoutSessionId: 'cs_incomplete',
      clientSecret: '',
      publishableKey: '',
      status: 'PENDING',
    });

    renderBookPage();

    await userEvent.click(await screen.findByRole('button', { name: /continue payment/i }));

    const alert = await screen.findByTestId('alert-error');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveAttribute('id', 'book-cta-error');
    expect(alert).toHaveTextContent(/unable to complete payment/i);
    expect(alert.closest('[tabindex="-1"]')).toHaveFocus();
    expect(screen.queryByTestId('checkout-route')).not.toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });

  it('renders safe empty state when no active products are returned', async () => {
    mockGetProducts.mockResolvedValueOnce([{ ...PRODUCT, status: 'INACTIVE' }]);
    mockGetEnrolments.mockResolvedValueOnce([]);

    renderBookPage();

    expect(await screen.findByRole('status')).toHaveTextContent(/no products available/i);
    expect(screen.queryByRole('link', { name: /purchase test/i })).not.toBeInTheDocument();
  });
});
