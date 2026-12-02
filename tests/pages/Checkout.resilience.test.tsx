import { useLayoutEffect, useRef } from 'react';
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

interface PreEffectStatusSnapshot {
  role: string | null;
  ariaLive: string | null;
  ariaBusy: string | null;
  text: string | null;
}

function PreEffectStatusProbe({
  snapshotRef,
  children,
}: {
  snapshotRef: { current: PreEffectStatusSnapshot | null };
  children: React.ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const statusEl = containerRef.current?.querySelector('[role="status"]');
    snapshotRef.current = statusEl
      ? {
          role: statusEl.getAttribute('role'),
          ariaLive: statusEl.getAttribute('aria-live'),
          ariaBusy: statusEl.getAttribute('aria-busy'),
          text: statusEl.textContent,
        }
      : null;
  }, [snapshotRef]);

  return <div ref={containerRef}>{children}</div>;
}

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

  it('delegates Promotion Code handling to Stripe Embedded Checkout without a custom voucher input or positive-amount pay button', async () => {
    renderCheckout({ product: PRODUCT });

    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
    });

    expect(screen.queryByLabelText(/promo|voucher|coupon|discount/i)).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/promo|voucher|coupon|discount/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^pay\s+\$/i })).not.toBeInTheDocument();
  });

  it('announces loading status politely and moves focus to role="alert" on error', async () => {
    let rejectEnrol: ((err: unknown) => void) | undefined;
    mockCreateEnrolment.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectEnrol = reject;
        })
    );

    renderCheckout({ product: PRODUCT });

    const statusRegion = screen.getByRole('status');
    expect(statusRegion).toHaveAttribute('aria-live', 'polite');
    expect(statusRegion).toHaveAttribute('aria-busy', 'true');
    expect(statusRegion).toHaveTextContent(/setting up your test purchase/i);

    rejectEnrol?.(new ApiError(500, 'Internal Server Error', 'Backend down'));

    const alertRegion = await screen.findByRole('alert');
    expect(alertRegion).toHaveTextContent(/payment service unavailable/i);
    expect(alertRegion).toHaveAccessibleName(/payment service unavailable/i);
    expect(alertRegion).toHaveFocus();
  });

  it('prevents duplicate enrolment or session creation on refresh when enrolmentId already exists in state', async () => {
    renderCheckout({ product: PRODUCT, enrolmentId: 'enrol-existing' });

    expect(await screen.findByText(/checkout already started/i)).toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: /go to dashboard/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
  });

  it.each([403, 409])(
    'displays sanitized duplicate-account error for HTTP %s DUPLICATE_ACCOUNT on createEnrolment without starting Stripe checkout',
    async (status) => {
      mockCreateEnrolment.mockRejectedValueOnce(
        new ApiError(status, 'Blocked', 'Duplicate identityKey hash=abc', {
          code: 'DUPLICATE_ACCOUNT',
        })
      );

      renderCheckout({ product: PRODUCT });

      expect(
        await screen.findByRole('heading', { name: /purchase unavailable on this account/i })
      ).toBeInTheDocument();
      expect(
        screen.getByText(/another verified account with the idp english test platform/i)
      ).toBeInTheDocument();
      expect(screen.queryByText(/identitykey|hash=abc|already been paid/i)).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /contact support/i })).toHaveAttribute(
        'href',
        'mailto:support@idpenglishtest.com'
      );
      expect(
        screen.getByRole('button', { name: /sign in to primary account/i })
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /go to dashboard/i })).toBeInTheDocument();
      expect(mockCreatePaymentSession).not.toHaveBeenCalled();
    }
  );

  it('handles 409 DUPLICATE_ACCOUNT during createPaymentSession without misclassifying as already-paid', async () => {
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'Secondary account blocked', {
        code: 'DUPLICATE_ACCOUNT',
      })
    );

    renderCheckout({ product: PRODUCT });

    expect(
      await screen.findByRole('heading', { name: /purchase unavailable on this account/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/already been paid for/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /contact support/i })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:support@idpenglishtest.com')
    );
    expect(screen.getByRole('link', { name: /contact support/i })).toHaveAttribute(
      'href',
      expect.stringContaining('enrol-123')
    );
  });

  it('treats generic 403 without DUPLICATE_ACCOUNT as sanitized fallback error rather than duplicate-account restriction', async () => {
    mockCreateEnrolment.mockRejectedValueOnce(
      new ApiError(403, 'Forbidden', 'Policy denied access')
    );

    renderCheckout({ product: PRODUCT });

    expect(
      await screen.findByRole('heading', { name: /unable to complete payment$/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/policy denied/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/purchase unavailable/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /contact support/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /go to dashboard/i })).toBeInTheDocument();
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

    const alertRegion = await screen.findByRole('alert');
    expect(
      screen.getByRole('heading', { name: /test purchase limit reached/i })
    ).toBeInTheDocument();
    expect(alertRegion).toHaveClass('bg-white', 'rounded-[20px]');
    expect(screen.getByText(/30-day purchase limit/i)).toBeInTheDocument();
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

  it('handles invalid recovery session credentials and Stripe load errors safely', async () => {
    renderCheckout({
      product: PRODUCT,
      enrolmentId: 'enrol-failed',
      paymentSession: {
        enrolmentId: 'enrol-failed',
        checkoutSessionId: 'cs_bad',
        clientSecret: '',
        publishableKey: '',
        status: 'PENDING',
      },
      isRecovery: true,
    });

    expect(
      await screen.findByRole('heading', { name: /unable to complete payment/i })
    ).toBeInTheDocument();
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
    expect(mockCreatePaymentSession).not.toHaveBeenCalled();

    const { loadStripe } = await import('@stripe/stripe-js');
    jest.mocked(loadStripe).mockRejectedValueOnce(new Error('Stripe script failed'));

    renderCheckout({
      enrolmentId: 'enrol-failed-2',
      paymentSession: {
        enrolmentId: 'enrol-failed-2',
        checkoutSessionId: 'cs_retry_err',
        clientSecret: 'cs_secret_err',
        publishableKey: 'pk_test_err',
        status: 'PENDING',
      },
      isRecovery: true,
    });

    expect(
      await screen.findByRole('heading', { name: /failed to load checkout/i })
    ).toBeInTheDocument();
  });

  it('handles null enrolment or null payment session responses and unmounts safely', async () => {
    mockCreateEnrolment.mockResolvedValueOnce(null);
    const { unmount } = renderCheckout({ product: PRODUCT });
    expect(
      await screen.findByRole('heading', { name: /unable to complete payment/i })
    ).toBeInTheDocument();
    unmount();

    mockCreateEnrolment.mockResolvedValueOnce({ id: 'enrol-null-session', status: 'IN_PROGRESS' });
    mockCreatePaymentSession.mockResolvedValueOnce(null);
    const run2 = renderCheckout({ product: PRODUCT });
    expect(
      await screen.findByRole('heading', { name: /unable to complete payment/i })
    ).toBeInTheDocument();
    run2.unmount();

    // Unmount mid-flight during createEnrolment and createPaymentSession rejection
    let rejectEnrol: ((err: unknown) => void) | undefined;
    mockCreateEnrolment.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectEnrol = reject;
        })
    );
    const run3 = renderCheckout({ product: PRODUCT });
    run3.unmount();
    rejectEnrol?.(new Error('late error'));

    let rejectSession: ((err: unknown) => void) | undefined;
    mockCreatePaymentSession.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectSession = reject;
        })
    );
    const run4 = renderCheckout({ product: PRODUCT });
    await waitFor(() => {
      expect(mockCreatePaymentSession).toHaveBeenCalled();
    });
    run4.unmount();
    rejectSession?.(new Error('late session error'));
  });

  it('displays calm non-error styling for 409 already-paid fallback and Sign in again on 401', async () => {
    mockCreatePaymentSession.mockRejectedValueOnce(
      new ApiError(409, 'Conflict', 'The enrolment is already paid')
    );

    const runAlreadyPaid = renderCheckout({ product: PRODUCT });
    const alreadyPaidAlert = await screen.findByRole('alert');
    expect(alreadyPaidAlert).toHaveTextContent(/payment already completed/i);
    expect(alreadyPaidAlert.className).not.toContain('bg-surface-error-light');
    runAlreadyPaid.unmount();

    mockCreateEnrolment.mockRejectedValueOnce(
      new ApiError(401, 'Unauthorized', 'Token expired')
    );

    renderCheckout({ product: PRODUCT });
    expect(await screen.findByRole('heading', { name: /session expired/i })).toBeInTheDocument();
    const signInBtn = screen.getByRole('button', { name: /sign in again/i });
    await userEvent.click(signInBtn);
    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/signin', { replace: true });
    });
  });

  it('renders accessible aria-busy="true" fallback on pre-effect initial render when selectedProduct is null', () => {
    mockLocation.state = { product: PRODUCT, enrolmentId: 'enrol-pre-effect' };
    const snapshotRef: { current: PreEffectStatusSnapshot | null } = { current: null };

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <PreEffectStatusProbe snapshotRef={snapshotRef}>
          <Checkout />
        </PreEffectStatusProbe>
      </MemoryRouter>
    );

    expect(snapshotRef.current).toEqual({
      role: 'status',
      ariaLive: 'polite',
      ariaBusy: 'true',
      text: 'Loading...',
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/checkout already started/i);
  });

  it('keeps aria-busy="true" loading status active while loadStripe initialization is pending', async () => {
    const { loadStripe } = await import('@stripe/stripe-js');
    let resolveStripe: ((value: Awaited<ReturnType<typeof loadStripe>>) => void) | undefined;
    jest.mocked(loadStripe).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStripe = resolve;
        })
    );

    renderCheckout({ product: PRODUCT });

    await waitFor(() => {
      expect(loadStripe).toHaveBeenCalledWith('pk_test_123');
    });

    const statusRegion = screen.getByRole('status');
    expect(statusRegion).toHaveAttribute('aria-live', 'polite');
    expect(statusRegion).toHaveAttribute('aria-busy', 'true');
    expect(statusRegion).toHaveTextContent(/setting up your test purchase/i);
    expect(screen.queryByText(/initializing payment form/i)).not.toBeInTheDocument();

    resolveStripe?.({
      elements: jest.fn().mockReturnValue({}),
    } as unknown as Awaited<ReturnType<typeof loadStripe>>);

    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
    });
  });

  it('navigates to /book when Back to test selection is clicked on missing-product error', async () => {
    renderCheckout(null);

    expect(
      await screen.findByRole('heading', { name: /failed to load checkout/i })
    ).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /back to test selection/i }));

    expect(mockNavigate).toHaveBeenCalledWith('/book', { replace: true });
    expect(mockCreateEnrolment).not.toHaveBeenCalled();
  });
});
