
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '@pages/Dashboard/Dashboard';
import { isCheckInComplete } from '@utils/checkIn';

// Create mocks before jest.mock factories run
const mocks = (() => ({
  mockNavigate: jest.fn(),
  mockGetTestTaker: jest.fn(),
  mockGetEnrolments: jest.fn(),
  mockAuthState: {
    user: null as null | { username: string; given_name?: string },
    isLoading: false,
  },
}))();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual<typeof import('react-router-dom')>(
    'react-router-dom'
  );

  return {
    ...actual,
    useNavigate: () => mocks.mockNavigate,
    useLocation: () => ({ state: null, pathname: '/dashboard' }),
  };
});

jest.mock('@layouts/AppShell', () => ({
  __esModule: true,
  default: ({
    children,
    title,
  }: {
    children: React.ReactNode;
    title?: string;
  }) => (
    <div>
      {title && <h1>{title}</h1>}
      {children}
    </div>
  ),
}));

// Getters defer the lookup: Jest runs mock factories before `mocks` is initialised.
jest.mock('@services', () => ({
  EnrolmentService: {
    get getTestTaker() {
      return mocks.mockGetTestTaker;
    },
    get getEnrolments() {
      return mocks.mockGetEnrolments;
    },
  },
}));

jest.mock('@utils/checkIn', () => ({
  isCheckInComplete: jest.fn(() => false),
  startCheckIn: jest.fn(),
}));

jest.mock('@utils/onboarding', () => ({
  hasSeenGuide: jest.fn().mockResolvedValue(true),
  markGuideSeen: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@pages/Onboarding/Onboarding', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => mocks.mockAuthState,
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Dashboard />
    </MemoryRouter>
  );
}

describe('Dashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    mocks.mockGetTestTaker.mockResolvedValue({
      givenName: 'Test',
      familyName: 'User',
    });

    // Default to new user
    mocks.mockGetEnrolments.mockResolvedValue([]);

    // Default check-in status
    jest.mocked(isCheckInComplete).mockReturnValue(false);

    mocks.mockAuthState = {
      user: null,
      isLoading: false,
    };
  });

  it('redirects to /signin when unauthenticated and not loading', async () => {
    mocks.mockAuthState = {
      user: null,
      isLoading: false,
    };

    renderPage();

    await waitFor(() => {
      expect(mocks.mockNavigate).toHaveBeenCalledWith('/signin', {
        replace: true,
      });
    });
  });

  it('does not redirect or load data while auth is initialising', () => {
    mocks.mockAuthState = {
      user: null,
      isLoading: true,
    };

    renderPage();

    expect(mocks.mockNavigate).not.toHaveBeenCalled();
    expect(mocks.mockGetTestTaker).not.toHaveBeenCalled();
    expect(mocks.mockGetEnrolments).not.toHaveBeenCalled();
  });

  it('renders welcome heading with user first name when authenticated', async () => {
    mocks.mockAuthState = {
      user: {
        username: 'test@example.com',
        given_name: 'Agnes',
      },
      isLoading: false,
    };

    mocks.mockGetTestTaker.mockResolvedValue({
      givenName: 'Agnes',
      familyName: '',
    });

    mocks.mockGetEnrolments.mockResolvedValue([
      { 
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'CONFIRMED',
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime: new Date().toISOString(),
        testWindow: {
          closesOn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
      },
    ]);

    renderPage();

    expect(
      await screen.findByRole('heading', {
        name: /welcome back, agnes/i,
      })
    ).toBeInTheDocument();
  });

  it('calls EnrolmentService.getTestTaker once when authenticated', async () => {
    mocks.mockAuthState = {
      user: { username: 'test@example.com' },
      isLoading: false,
    };

    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'CONFIRMED',
        enrolmentDateTime: new Date().toISOString(),
        testWindow: {
          closesOn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
      },
    ]);

    renderPage();

    await waitFor(() => {
      expect(mocks.mockGetTestTaker).toHaveBeenCalledTimes(1);
    });
  });

  it('does not call EnrolmentService.getTestTaker when loading', () => {
    mocks.mockAuthState = {
      user: null,
      isLoading: true,
    };

    renderPage();

    expect(mocks.mockGetTestTaker).not.toHaveBeenCalled();
  });

  it('shows Verify your ID as the active step when check-in is not complete', async () => {
    mocks.mockAuthState = {
      user: { username: 'test@example.com' },
      isLoading: false,
    };

    // Mock paid enrolment with pending check-in
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'IN_PROGRESS',
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime: new Date().toISOString(),
        testWindow: {
          closesOn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
      },
    ]);

    jest.mocked(isCheckInComplete).mockReturnValue(false);

    renderPage();

    expect(
      await screen.findByRole('link', { name: /verify your id/i })
    ).toBeInTheDocument();
    expect(screen.queryByText(/id verified/i)).not.toBeInTheDocument();
  });

  it('marks step 1 as verified when check-in was completed in the browser', async () => {
    mocks.mockAuthState = {
      user: { username: 'test@example.com' },
      isLoading: false,
    };

    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'IN_PROGRESS',
        enrolmentDateTime: new Date().toISOString(),
        payment: { status: 'COMPLETED' },
      },
    ]);

    jest.mocked(isCheckInComplete).mockReturnValue(true);

    renderPage();

    expect(await screen.findByText(/id verified/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /get computer ready/i })).toBeInTheDocument();
    // The flag is looked up for this enrolment only
    expect(isCheckInComplete).toHaveBeenCalledWith('test123');
  });

  it('marks step 1 as verified and moves to step 2 when check-in is complete', async () => {
    mocks.mockAuthState = {
      user: { username: 'test@example.com' },
      isLoading: false,
    };

    // Mock enrolment with completed check-in (status is CONFIRMED) and completed payment
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'CONFIRMED', // Check-in complete
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime: new Date().toISOString(),
        testWindow: {
          closesOn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
      },
    ]);

    renderPage();

    expect(
      await screen.findByRole('link', { name: /get computer ready/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/id verified/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();
  });

  it('does not render the What\'s next section', async () => {
    mocks.mockAuthState = {
      user: { username: 'test@example.com' },
      isLoading: false,
    };

    // Mock enrolment with completed test and results
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'COMPLETED',
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime: new Date().toISOString(),
        testWindow: {
          closesOn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
        result: {
          certId: 'CERT-123',
          overall: 78,
          cefr: 'B2',
          skills: [],
        },
      },
    ]);

    renderPage();

    // Wait for the enrolment card, then confirm the What's next section is gone
    expect(await screen.findByText(/3 of 3 steps done/i)).toBeInTheDocument();
    expect(screen.queryByText("What's next?")).not.toBeInTheDocument();
    expect(screen.queryByText(/download official certificate/i)).not.toBeInTheDocument();
  });

  it('renders View full results link pointing to /results', async () => {
    mocks.mockAuthState = {
      user: { username: 'test@example.com' },
      isLoading: false,
    };

    // Mock enrolment with completed test
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'COMPLETED',
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime: new Date().toISOString(),
        testWindow: {
          closesOn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
        result: {
          certId: 'CERT-123',
          overall: 78,
          cefr: 'B2',
          skills: [],
        },
      },
    ]);

    renderPage();

    // A completed test links to its results from step 3
    const resultsLink = await screen.findByRole('link', { name: /view results/i });
    expect(resultsLink).toHaveAttribute('href', '/results');
  });

  it('does not crash when EnrolmentService.getTestTaker rejects', async () => {
    mocks.mockGetTestTaker.mockRejectedValue(
      new Error('Network error')
    );

    mocks.mockAuthState = {
      user: { username: 'test@example.com' },
      isLoading: false,
    };

    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'CONFIRMED',
        enrolmentDateTime: new Date().toISOString(),
        testWindow: {
          closesOn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
      },
    ]);

    renderPage();

    expect(
      await screen.findByRole('heading', {
        name: /welcome back/i,
      })
    ).toBeInTheDocument();
  });
});
