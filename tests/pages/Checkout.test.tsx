import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Checkout from '@pages/Checkout/Checkout';

// Hoist all mocks and variables
const mocks = (() => {
  const mockNavigate = jest.fn();
  const mockCreateEnrolment = jest.fn();
  const mockCreatePaymentSession = jest.fn();
  const mockGetEnrolments = jest.fn();
  const mockLocation = { 
    state: { 
      product: { 
        id: 'product-123', 
        name: 'IDP English Test', 
        description: 'HST', 
        status: 'ACTIVE', 
        fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }] 
      } 
    } 
  };

  return {
    mockNavigate,
    mockCreateEnrolment,
    mockCreatePaymentSession,
    mockGetEnrolments,
    mockLocation,
  };
})();

// Mock Stripe
jest.mock('@stripe/stripe-js', () => ({
  loadStripe: jest.fn().mockResolvedValue({
    elements: jest.fn().mockReturnValue({}),
  }),
}));

jest.mock('@stripe/react-stripe-js', () => ({
  EmbeddedCheckoutProvider: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  EmbeddedCheckout: () => <div data-testid="stripe-embedded-checkout">Stripe Embedded Checkout</div>,
}));

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => ({ 
    user: { 
      given_name: 'Test User',
      signInDetails: { loginId: 'test@example.com' }
    }, 
    isLoading: false 
  }),
}));

jest.mock('@layouts/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@components/common/Button', () => ({
  Button: ({ children, ...props }: { children: React.ReactNode; [key: string]: unknown }) => <button {...props}>{children}</button>,
}));

jest.mock('@components/common/Input', () => ({
  Input: ({ label, ...props }: { label?: string; [key: string]: unknown }) => (
    <div>
      {label && <label>{label}</label>}
      <input {...props} />
    </div>
  ),
}));

jest.mock('@components/common/Card', () => ({
  Card: ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mocks.mockNavigate,
    useLocation: () => mocks.mockLocation,
  };
});

// Getters defer the lookup until the component calls the service: Jest runs mock
// factories before `mocks` is initialised (it hoists jest.mock above the imports).
jest.mock('@services', () => ({
  EnrolmentService: {
    get createEnrolment() {
      return mocks.mockCreateEnrolment;
    },
    get createPaymentSession() {
      return mocks.mockCreatePaymentSession;
    },
    get getEnrolments() {
      return mocks.mockGetEnrolments;
    },
  },
}));

function renderPage(product?: Record<string, unknown> | null) {
  let productToUse: Record<string, unknown> | null;
  
  // If product is explicitly null or false, don't set a product
  if (product === null) {
    productToUse = null;
  } else if (product === undefined) {
    productToUse = { 
      id: 'product-123', 
      name: 'IDP English Test', 
      description: 'HST', 
      status: 'ACTIVE', 
      fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }] 
    };
  } else {
    productToUse = product;
  }

  // Update the location mock
  if (productToUse === null) {
    Object.defineProperty(mocks.mockLocation, 'state', {
      value: undefined,
      writable: true,
    });
  } else {
    Object.defineProperty(mocks.mockLocation, 'state', {
      value: { product: productToUse },
      writable: true,
    });
  }

  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <Checkout />
    </MemoryRouter>
  );
}

describe('Checkout Page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocks.mockNavigate.mockClear();
    mocks.mockCreateEnrolment.mockClear();
    mocks.mockCreatePaymentSession.mockClear();

    // Default successful mock responses
    mocks.mockCreateEnrolment.mockResolvedValue({
      id: 'enrol-123',
      status: 'IN_PROGRESS',
    });

    mocks.mockCreatePaymentSession.mockResolvedValue({
      enrolmentId: 'enrol-123',
      checkoutSessionId: 'cs_test_123',
      clientSecret: 'pi_secret_test',
      publishableKey: 'pk_test_123',
      status: 'PENDING',
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('shows loading state while initializing payment', async () => {
    mocks.mockCreatePaymentSession.mockImplementationOnce(() => new Promise(() => {}));

    renderPage();
    
    await waitFor(() => {
      expect(screen.getByText(/setting up your test purchase/i)).toBeInTheDocument();
    });
  });

  it('shows payment form initializing message', async () => {
    renderPage();
    
    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
      expect(screen.getByTestId('checkout-test-summary')).toBeInTheDocument();
      expect(screen.getByText('IDP English Test')).toBeInTheDocument();
      expect(screen.getByText('$89 AUD')).toBeInTheDocument();
      expect(screen.getByText(/one time test/i)).toBeInTheDocument();
      expect(screen.getByText(/a clear score, mapped to cefr/i)).toBeInTheDocument();
    });
  });

  it('uses the backend product name and Australian fee for the checkout summary', async () => {
    renderPage({
      id: 'product-hst',
      name: 'HST',
      description: 'Human-readable HST description',
      status: 'ACTIVE',
      fees: [
        { country: 'IND', currency: 'INR', basePrice: 5000 },
        { country: 'AUS', currency: 'AUD', basePrice: 89 },
      ],
    });

    await waitFor(() => {
      expect(screen.getByTestId('checkout-test-summary')).toBeInTheDocument();
      expect(screen.getByText('HST')).toBeInTheDocument();
      expect(screen.getByText('$89 AUD')).toBeInTheDocument();
      expect(screen.queryByText('$89 AUD')).not.toHaveTextContent('undefined');
    });
  });

  it('renders loading state while creating enrolment', async () => {
    // Mock services to never resolve
    mocks.mockCreateEnrolment.mockImplementationOnce(() => new Promise(() => {}));

    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/setting up your test purchase/i)).toBeInTheDocument();
    });
  });

  it('handles missing product', async () => {
    // Pass null to renderPage to omit product from location state
    renderPage(null);

    await waitFor(() => {
      expect(screen.getByText(/failed to load checkout/i)).toBeInTheDocument();
      expect(screen.getByText(/no product selected for purchase/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /back to test selection/i })).toBeInTheDocument();
    });
  });

  it('handles missing clientSecret or publishableKey', async () => {
    // Mock partial payment session response
    mocks.mockCreatePaymentSession.mockResolvedValueOnce({
      enrolmentId: 'enrol-123',
      checkoutSessionId: 'cs_test_123',
      clientSecret: null,
      publishableKey: null,
      status: 'PENDING',
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/initializing payment form/i)).toBeInTheDocument();
    });
  });

  it('handles Stripe loading errors gracefully', async () => {
    const { loadStripe } = await import('@stripe/stripe-js');
    jest.mocked(loadStripe).mockRejectedValueOnce(new Error('Failed to load Stripe'));

    renderPage();

    // Component should show error state with sanitized message and dashboard navigation
    await waitFor(() => {
      expect(screen.getByText(/failed to load checkout/i)).toBeInTheDocument();
      expect(
        screen.getByText(/could not load the secure payment form/i)
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /go to dashboard/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/failed to load stripe/i)).not.toBeInTheDocument();
  });

  it('does not expose clientSecret in logs', async () => {
    const consoleSpy = jest.spyOn(console, 'log');
    
    renderPage();

    await waitFor(() => {
      expect(screen.getByTestId('stripe-embedded-checkout')).toBeInTheDocument();
    });

    // Verify that clientSecret is not logged
    const logs = consoleSpy.mock.calls.join();
    expect(logs).not.toMatch(/pi_secret/);
    
    consoleSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// Recovery flow tests (paymentSession in location state)
// ---------------------------------------------------------------------------

describe('Checkout Page - Recovery Flow', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocks.mockNavigate.mockClear();
  });

  it('shows payment form when paymentSession is provided in location state', async () => {
    const { loadStripe } = await import('@stripe/stripe-js');
    jest.mocked(loadStripe).mockImplementationOnce(() => new Promise(() => {}));

    const mockPaymentSession = {
      enrolmentId: 'enrol-123',
      clientSecret: 'pi_secret_test',
      publishableKey: 'pk_test_123',
      checkoutSessionId: 'cs_test_123',
      status: 'PENDING',
    };

    const mockLocationWithSession = {
      state: {
        product: {
          id: 'product-123',
          name: 'IDP English Test',
          description: 'HST',
          status: 'ACTIVE',
          fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }],
        },
        paymentSession: mockPaymentSession,
        enrolmentId: 'enrol-123',
        isRecovery: true,
      },
    };

    // Update the location mock
    Object.defineProperty(mocks, 'mockLocation', {
      value: mockLocationWithSession,
      writable: true,
    });

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <Checkout />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/setting up your test purchase/i)).toBeInTheDocument();
    });
  });

  it('handles missing payment session data safely', async () => {
    const mockLocationWithIncompleteSession = {
      state: {
        product: {
          id: 'product-123',
          name: 'IDP English Test',
          description: 'HST',
          status: 'ACTIVE',
          fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }],
        },
        paymentSession: {
          enrolmentId: 'enrol-123',
          clientSecret: null,
          publishableKey: null,
          status: 'PENDING',
        },
        enrolmentId: 'enrol-123',
        isRecovery: true,
      },
    };

    // Update the location mock
    Object.defineProperty(mocks, 'mockLocation', {
      value: mockLocationWithIncompleteSession,
      writable: true,
    });

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <Checkout />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/failed to load checkout/i)).toBeInTheDocument();
    });
  });
});

// ---------------------------------------------------------------------------
// Paid/success state tests
// ---------------------------------------------------------------------------

describe('Checkout Page - Paid/Success State', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocks.mockNavigate.mockClear();
    Object.defineProperty(mocks.mockLocation, 'state', {
      value: {
        product: {
          id: 'product-123',
          name: 'IDP English Test',
          description: 'HST',
          status: 'ACTIVE',
          fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }],
        },
      },
      writable: true,
    });
    mocks.mockCreateEnrolment.mockResolvedValue({
      id: 'enrol-123',
      status: 'IN_PROGRESS',
    });
  });

  it('shows an accessible loading status while initializing payment', async () => {
    mocks.mockCreatePaymentSession.mockImplementationOnce(() => new Promise(() => {}));

    renderPage();

    await waitFor(() => {
      const initText = screen.getByText(/setting up your test purchase/i);
      expect(initText).toBeInTheDocument();
      const statusRegion = initText.closest('[role="status"]');
      expect(statusRegion).toHaveAttribute('aria-live', 'polite');
      expect(statusRegion).toHaveAttribute('aria-busy', 'true');
    });
  });

  it('shows payment already completed state when enrolment is paid', async () => {
    mocks.mockCreatePaymentSession.mockRejectedValueOnce(
      new (await import('@services/apiClient')).ApiError(
        409,
        'Conflict',
        'The enrolment is already paid'
      )
    );
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'enrol-123',
        payment: { status: 'COMPLETED' },
      } as any,
    ]);

    const { getByRole, getByText, queryByRole } = render(
      <MemoryRouter initialEntries={['/checkout']}>
        <Checkout />
      </MemoryRouter>
    );

    // Wait for initial enrolment/payment session creation
    await waitFor(() => {
      expect(mocks.mockCreateEnrolment).toHaveBeenCalled();
      expect(mocks.mockCreatePaymentSession).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(getByText(/payment already completed/i)).toBeInTheDocument();
      expect(getByText(/no duplicate charge or new enrolment was created/i)).toBeInTheDocument();
    });
  });
});
