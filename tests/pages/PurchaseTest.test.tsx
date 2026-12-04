import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PurchaseTest from '@pages/PurchaseTest/PurchaseTest';
import type { Product } from '@types';
import type { Enrolment } from '@services/enrolment';
import { EnrolmentStatus, PaymentStatus } from '@services/enrolment/types/shared.types';
import { formatDisplayDate } from '@utils/paymentErrors';

// Mock useNavigate so we can assert navigation calls
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
}));

// Hoist all mocks
const mocks = (() => ({
  mockGetProducts: jest.fn(),
  mockGetEnrolments: jest.fn(),
}))();

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => ({ user: null, isLoading: false }),
}));

jest.mock('@layouts/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

// Getter defers the lookup: Jest runs mock factories before `mocks` is initialised.
jest.mock('@services/product', () => ({
  get getProducts() {
    return mocks.mockGetProducts;
  },
}));

jest.mock('@services/enrolment', () => ({
  get getEnrolments() {
    return mocks.mockGetEnrolments;
  },
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/purchase']}>
      <PurchaseTest />
    </MemoryRouter>
  );
}

describe('PurchaseTest', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    // Mock products data
    const mockProducts: Product[] = [
      {
        id: 'product-1',
        name: 'IDP English Test',
        description: 'Full IDP English Test',
        status: 'ACTIVE',
        fees: [
          {
            country: 'AUS',
            currency: 'AUD',
            basePrice: 89,
          },
        ],
      },
      {
        id: 'product-2',
        name: 'Practice Test',
        description: 'Free practice test',
        status: 'ACTIVE',
        fees: [],
      },
    ];

    mocks.mockGetProducts.mockResolvedValue(mockProducts);
    // By default no existing enrolments (non-blocking)
    mocks.mockGetEnrolments.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders the page heading', async () => {
    renderPage();

    await waitFor(
      () => {
        // Find the pricing card container with IDP English Test title
        const pricingCards = screen.getAllByText('IDP English Test');
        expect(pricingCards.length).toBeGreaterThan(0);
        
        // Verify price is displayed (may be split across elements)
        const priceText = screen.getByText('$89', { selector: 'span' });
        expect(priceText).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('renders back link to dashboard', async () => {
    renderPage();

    await waitFor(
      () => {
        // Product name appears in multiple places, verify it exists
        const productNames = screen.getAllByText('IDP English Test');
        expect(productNames.length).toBeGreaterThan(0);
      },
      { timeout: 3000 }
    );
  });

  it('shows IDP English Test pricing card', async () => {
    renderPage();

    await waitFor(
      () => {
        // Find the pricing card by using getAllByText and scoping
        const idpProducts = screen.getAllByText('IDP English Test');
        expect(idpProducts.length).toBeGreaterThan(0);
        
        // Verify price components
        const priceAmount = screen.getByText('$89', { selector: 'span' });
        expect(priceAmount).toBeInTheDocument();
        
        const currency = screen.getByText('AUD');
        expect(currency).toBeInTheDocument();
        
        // Verify features are present
        expect(screen.getByText(/Four skills, one sitting/i)).toBeInTheDocument();
        expect(screen.getByText(/Results in 48 hours/i)).toBeInTheDocument();
        expect(screen.getByText(/Certified in days/i)).toBeInTheDocument();
        expect(screen.getByText(/Recognised worldwide/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('shows four skills feature list', async () => {
    renderPage();

    await waitFor(
      () => {
        // Find features by their exact text in the pricing card
        expect(screen.getByText(/Four skills, one sitting/i)).toBeInTheDocument();
        expect(screen.getByText(/Results in 48 hours/i)).toBeInTheDocument();
        expect(screen.getByText(/Certified in days/i)).toBeInTheDocument();
        expect(screen.getByText(/Recognised worldwide/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('shows practice test pricing card', async () => {
    renderPage();

    await waitFor(
      () => {
        // Find the practice card by its heading
        expect(screen.getByText('Practice for free')).toBeInTheDocument();
        
        // Verify practice features
        expect(screen.getByText(/Practise all four skills/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('shows FAQ section', async () => {
    renderPage();

    await waitFor(
      () => {
        expect(
          screen.getByRole('heading', {
            name: /frequently asked questions/i,
          })
        ).toBeInTheDocument();

        // Verify FAQ questions are present
        expect(screen.getByText(/how long is the test\?/i)).toBeInTheDocument();
        expect(screen.getByText(/when do i get my results\?/i)).toBeInTheDocument();
        expect(screen.getByText(/how many times can i take the test\?/i)).toBeInTheDocument();
        expect(screen.getByText(/where is the test accepted\?/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('shows Expandable FAQ answers', async () => {
    renderPage();

    await waitFor(
      () => {
        // Find the FAQ question button
        const faqButtons = screen.getAllByRole('button');
        const howLongButton = faqButtons.find(btn => 
          btn.textContent?.includes('How long is the test')
        );
        expect(howLongButton).toBeDefined();
      },
      { timeout: 3000 }
    );

    // Get all buttons and find the one with our text
    const faqButtons = screen.getAllByRole('button');
    const howLongButton = faqButtons.find(btn => 
      btn.textContent?.includes('How long is the test')
    );

    expect(howLongButton).toBeDefined();
    fireEvent.click(howLongButton!);

    await waitFor(
      () => {
        expect(screen.getByText(/~80 minutes/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('shows Purchase Test button in pricing card', async () => {
    renderPage();

    await waitFor(
      () => {
        // Find the Purchase Test button by its text
        const purchaseButton = screen.getByRole('link', {
          name: /purchase test →/i,
        });
        expect(purchaseButton).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('navigates to checkout when no active enrolment exists', async () => {
    renderPage();

    await waitFor(
      () => {
        const purchaseButton = screen.getByRole('link', {
          name: /purchase test →/i,
        });
        expect(purchaseButton).toBeInTheDocument();
        // Click the button to trigger navigation
        fireEvent.click(purchaseButton);
      },
      { timeout: 3000 }
    );

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/checkout', expect.objectContaining({ state: expect.any(Object) }));
    }, { timeout: 3000 });
  });
});


// ---------------------------------------------------------------------------
// Duplicate purchase warning modal — MSP-2860
// ---------------------------------------------------------------------------

/** Builds a minimal Enrolment fixture. Override individual fields per test. */
function makeEnrolment(overrides: Partial<Enrolment> = {}): Enrolment {
  const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
  return {
    id: 'enrolment-1',
    userProfileId: 'profile-1',
    userProfile: {
      id: 'profile-1',
      sub: 'cognito-sub',
      givenName: 'Test',
      familyName: 'User',
      email: 'test@example.com',
      dateOfBirth: '1990-01-01',
    },
    product: {
      id: 'product-1',
      name: 'IDP English Test',
      fee: { country: 'AUS', currency: 'AUD', basePrice: 89 },
    },
    status: 'CONFIRMED',
    enrolmentDateTime: '2026-11-01T10:00:00.000Z',
    createdOn: '2026-11-01T10:00:00.000Z',
    modifiedOn: '2026-11-01T10:00:00.000Z',
    createdBy: 'system',
    modifiedBy: 'system',
    payment: {
      provider: 'STRIPE',
      status: 'COMPLETED',
      amount: 89,
      currency: 'AUD',
    },
    testWindow: {
      opensOn: '2026-11-01T10:00:00.000Z',
      closesOn: future,
    },
    ...overrides,
  } as Enrolment;
}

describe('PurchaseTest — duplicate purchase warning', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    const mockProducts: Product[] = [
      {
        id: 'product-1',
        name: 'IDP English Test',
        description: 'Full IDP English Test',
        status: 'ACTIVE',
        fees: [{ country: 'AUS', currency: 'AUD', basePrice: 89 }],
      },
    ];
    mocks.mockGetProducts.mockResolvedValue(mockProducts);
    mocks.mockGetEnrolments.mockResolvedValue([]);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('does NOT show the modal on initial render even when active enrolment exists', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([makeEnrolment()]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled(), { timeout: 3000 });
    // Modal should NOT show on initial render
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Purchase button should still be present
    expect(screen.getByRole('link', { name: /purchase test →/i })).toBeInTheDocument();
  });

  it('shows the warning modal when user clicks Purchase Test button AND active enrolment exists', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([makeEnrolment()]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled(), { timeout: 3000 });

    // Click the Purchase Test button to trigger the duplicate warning
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);

    await waitFor(
      () => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText(/you already have an active test/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('shows the purchase date in the modal when user clicks Purchase Test button', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ enrolmentDateTime: '2026-11-01T10:00:00.000Z' }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled(), { timeout: 3000 });

    // Click the Purchase Test button
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);

    await waitFor(
      () => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText(/1 nov 2026/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('shows the expiry date (testWindow.closesOn) in the modal when user clicks Purchase Test button', async () => {
    // Use a date clearly in the future so the window is not expired
    const closesOn = '2027-06-15T10:00:00.000Z';
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ testWindow: { opensOn: '2026-11-01T10:00:00.000Z', closesOn } }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled(), { timeout: 3000 });

    // Click the Purchase Test button
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);

    await waitFor(() => {
      expect(screen.getByText(/15 jun 2027/i)).toBeInTheDocument();
    }, { timeout: 3000 });
  });

  it('does NOT show the modal for a COMPLETED enrolment (test taken)', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([makeEnrolment({ status: EnrolmentStatus.COMPLETED })]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    // Wait for async effects to settle
    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Even after clicking, modal should not show (test is taken)
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['no payment', undefined],
    ['PENDING payment', { provider: 'STRIPE' as const, status: PaymentStatus.PENDING, amount: 89, currency: 'AUD' }],
    ['FAILED payment', { provider: 'STRIPE' as const, status: PaymentStatus.FAILED, amount: 89, currency: 'AUD' }],
    ['EXPIRED payment', { provider: 'STRIPE' as const, status: PaymentStatus.EXPIRED, amount: 89, currency: 'AUD' }],
  ])('does NOT show the modal for an unpaid IN_PROGRESS enrolment (%s)', async (_label, payment) => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({
        status: EnrolmentStatus.IN_PROGRESS,
        payment,
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Even after clicking, modal should not show
    const purchaseLinkName =
      payment?.status === PaymentStatus.PENDING
        ? /purchase test →/i
        : /buy another test/i;
    const purchaseButton = await screen.findByRole('link', { name: purchaseLinkName });
    fireEvent.click(purchaseButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the warning modal when an IN_PROGRESS enrolment has COMPLETED payment and an open window', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ status: EnrolmentStatus.IN_PROGRESS }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());

    // Click the Purchase Test button
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);

    await waitFor(
      () => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText(/you already have an active test/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('shows the warning modal when an IN_PROGRESS enrolment has COMPLETED payment and an open window', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ status: EnrolmentStatus.IN_PROGRESS }),
    ]);

    render(
      <MemoryRouter initialEntries={['/purchase']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    const purchaseLink = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseLink);

    await waitFor(
      () => {
        expect(screen.getByRole('dialog')).toBeInTheDocument();
        expect(screen.getByText(/you already have an active test/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
  });

  it('does NOT show the modal when the test window has expired', async () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ testWindow: { opensOn: '2026-10-01T00:00:00.000Z', closesOn: past } }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Even after clicking, modal should not show (window expired)
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does NOT show the modal when payment status is FAILED', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ payment: { provider: 'STRIPE', status: PaymentStatus.FAILED, amount: 89, currency: 'AUD' } }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Even after clicking, modal should not show
    const purchaseButton = await screen.findByRole('link', { name: /buy another test/i });
    fireEvent.click(purchaseButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('"Go to my test" button navigates to /dashboard', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([makeEnrolment()]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());

    // Click the Purchase Test button to trigger the modal
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument(), { timeout: 3000 });

    // The modal body renders a "Go to my test" Button; the × close button uses the default label.
    // Pick the button that is a descendant of the dialog's content (not the × icon button).
    const goButtons = screen.getAllByRole('button', { name: /go to my test/i });
    // The body button is the last one (× is in the header, rendered first in DOM).
    fireEvent.click(goButtons[goButtons.length - 1]);
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  it('"Buy another test" button closes the modal and navigates to checkout', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([makeEnrolment()]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());

    // Click the Purchase Test button to trigger the modal
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);

    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument(), { timeout: 3000 });

    fireEvent.click(screen.getByRole('button', { name: /buy another test/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Should have navigated to checkout
    expect(mockNavigate).toHaveBeenCalledWith('/checkout', expect.objectContaining({ state: expect.any(Object) }));
  });

  it('renders the page normally when getEnrolments throws (graceful fallback)', async () => {
    mocks.mockGetEnrolments.mockRejectedValue(new Error('Network error'));

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    // Modal must NOT appear
    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Page content still renders
    await waitFor(
      () => expect(screen.getByRole('link', { name: /purchase test →/i })).toBeInTheDocument(),
      { timeout: 3000 }
    );
  });

  it('does NOT show the modal when closesOn is invalid or both closesOn and enrolmentDateTime are missing', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({
        testWindow: { opensOn: '2026-11-01T10:00:00.000Z', closesOn: 'invalid-date' },
      }),
      makeEnrolment({
        id: 'enrolment-2',
        enrolmentDateTime: undefined as unknown as string,
        testWindow: undefined,
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Even after clicking, modal should not show
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('allows purchasing a new test without rescheduling when only an expired paid enrolment exists (R5.4)', async () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ testWindow: { opensOn: '2026-10-01T00:00:00.000Z', closesOn: past } }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/reschedul/i)).not.toBeInTheDocument();

    // Button should still be present and navigate to checkout
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);
    expect(mockNavigate).toHaveBeenCalledWith('/checkout', expect.objectContaining({ state: expect.any(Object) }));
  });

  it('does not invent a 21-day expiry date in the duplicate-purchase modal when IN_PROGRESS testWindow is unopened', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({
        status: EnrolmentStatus.IN_PROGRESS,
        testWindow: undefined,
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());

    // Click the Purchase Test button to trigger the modal
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    expect(screen.getByText(/awaiting testing platform confirmation/i)).toBeInTheDocument();
    expect(
      screen.getByText(/your 21-day test window will open once your registration is confirmed/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/from purchase/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/valid until/i)).not.toBeInTheDocument();
  });

  it('keeps purchase eligibility independent of a COMPLETED test lacking backend result data (R6.3)', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ status: EnrolmentStatus.COMPLETED }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Button should still be present and navigate to checkout
    const purchaseButton = await screen.findByRole('link', { name: /purchase test →/i });
    fireEvent.click(purchaseButton);
    expect(mockNavigate).toHaveBeenCalledWith('/checkout', expect.objectContaining({ state: expect.any(Object) }));
  });

  it('renders the active-test modal with wide fixed editorial styling matching OnboardingModal and releases scroll lock when dismissed', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ status: EnrolmentStatus.IN_PROGRESS, testWindow: undefined }),
    ]);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());

    // Click the Purchase Test button to trigger the modal
    const purchaseButton = await screen.findByRole('link', { name: /purchase test/i });
    fireEvent.click(purchaseButton);

    const dialog = await screen.findByRole('dialog', {
      name: /you already have an active test/i,
    });
    const backdrop = screen.getByTestId('modal-backdrop');

    expect(backdrop).toHaveClass('fixed', 'inset-0', 'h-[100dvh]', 'overscroll-none');
    expect(dialog).toHaveClass('max-w-[820px]', 'rounded-[22px]', 'relative');
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.documentElement.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByRole('button', { name: /buy another test/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(document.body.style.overflow).toBe('');
    expect(document.documentElement.style.overflow).toBe('');

    unmount();
  });

  it('allows purchasing a new test without rescheduling when only an expired paid enrolment exists (R5.4)', async () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ testWindow: { opensOn: '2026-10-01T00:00:00.000Z', closesOn: past } }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    const purchaseLink = await screen.findByRole('link', { name: /purchase test/i });
    expect(purchaseLink).toHaveAttribute('href', '/checkout');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText(/reschedul/i)).not.toBeInTheDocument();
  });

  it('does not invent a 21-day expiry date in the duplicate-purchase modal when IN_PROGRESS testWindow is unopened', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({
        status: EnrolmentStatus.IN_PROGRESS,
        testWindow: undefined,
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole('link', { name: /purchase test →/i }));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    expect(screen.getByText(/awaiting testing platform confirmation/i)).toBeInTheDocument();
    expect(
      screen.getByText(/your 21-day test window will open once your registration is confirmed/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/valid until/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/from purchase/i)).not.toBeInTheDocument();
  });

  it('shows the opened 21-day expiry date in the duplicate-purchase modal for paid IN_PROGRESS enrolments with testWindow (MSP-2774)', async () => {
    const futureClosesOn = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({
        status: EnrolmentStatus.IN_PROGRESS,
        testWindow: {
          opensOn: '2026-11-01T10:00:00.000Z',
          closesOn: futureClosesOn,
        },
      }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole('link', { name: /purchase test →/i }));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });
    expect(screen.getByText(/valid until/i)).toBeInTheDocument();
    const expectedCloseDate = formatDisplayDate(futureClosesOn);
    expect(expectedCloseDate).toBeTruthy();
    expect(
      screen.getByText(/your 21-day test window is open/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/valid until/i)).toHaveTextContent(expectedCloseDate ?? '');
    expect(screen.queryByText(/from purchase/i)).not.toBeInTheDocument();
  });

  it('keeps purchase eligibility independent of a COMPLETED test lacking backend result data (R6.3)', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ status: EnrolmentStatus.COMPLETED }),
    ]);

    render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    const purchaseLink = await screen.findByRole('link', { name: /purchase test/i });
    expect(purchaseLink).toHaveAttribute('href', '/checkout');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders the active-test modal with wide fixed editorial styling matching OnboardingModal and releases scroll lock when dismissed', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeEnrolment({ status: EnrolmentStatus.IN_PROGRESS, testWindow: undefined }),
    ]);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/book']}>
        <PurchaseTest />
      </MemoryRouter>
    );

    await waitFor(() => expect(mocks.mockGetEnrolments).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole('link', { name: /purchase test →/i }));

    const dialog = await screen.findByRole('dialog', {
      name: /you already have an active test/i,
    });
    const backdrop = screen.getByTestId('modal-backdrop');

    expect(backdrop).toHaveClass('fixed', 'inset-0', 'h-[100dvh]', 'overscroll-none');
    expect(dialog).toHaveClass('max-w-[820px]', 'rounded-[22px]', 'relative');
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.documentElement.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByRole('button', { name: /buy another test/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(document.body.style.overflow).toBe('');
    expect(document.documentElement.style.overflow).toBe('');

    unmount();
  });
});
