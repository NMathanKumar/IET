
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


describe('Dashboard — 21-day test window expiry', () => {
  const ENROLMENT_START = '2026-11-01T10:00:00.000Z';
  const CLOSES_ON = '2026-11-22T10:00:00.000Z';

  function makePaidEnrolment(overrides: Record<string, unknown> = {}) {
    return {
      id: 'enrol-expiry-1',
      testId: 'enrol-expiry-1',
      product: { id: 'prod-1', name: 'IDP English Test' },
      status: 'IN_PROGRESS',
      payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
      enrolmentDateTime: ENROLMENT_START,
      testWindow: {
        opensOn: ENROLMENT_START,
        closesOn: CLOSES_ON,
      },
      ...overrides,
    };
  }

  beforeEach(() => {
    jest.useFakeTimers({ advanceTimers: true });
    jest.clearAllMocks();
    mocks.mockAuthState = {
      user: { username: 'test@example.com', given_name: 'Agnes' },
      isLoading: false,
    };
    mocks.mockGetTestTaker.mockResolvedValue({ givenName: 'Agnes', familyName: 'User' });
    jest.mocked(isCheckInComplete).mockReturnValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows 21 days left for a newly purchased test', async () => {
    jest.setSystemTime(new Date('2026-11-01T10:00:00.000Z'));
    mocks.mockGetEnrolments.mockResolvedValue([makePaidEnrolment()]);

    renderPage();

    expect(await screen.findByText(/take it by 22 nov 2026 · 21 days left/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /verify your id/i })).toBeInTheDocument();
  });

  it.each([
    ['1 day elapsed', '2026-11-02T10:00:00.000Z', '20 days left'],
    ['5 days elapsed', '2026-11-06T10:00:00.000Z', '16 days left'],
    ['10 days elapsed', '2026-11-11T10:00:00.000Z', '11 days left'],
  ])('shows accurate remaining days after %s', async (_label, nowIso, expectedText) => {
    jest.setSystemTime(new Date(nowIso));
    mocks.mockGetEnrolments.mockResolvedValue([makePaidEnrolment()]);

    renderPage();

    expect(await screen.findByText(new RegExp(`take it by 22 nov 2026 · ${expectedText}`, 'i'))).toBeInTheDocument();
  });

  it('uses singular "1 day left" when approaching expiry and plural "2 days left" before that', async () => {
    jest.setSystemTime(new Date('2026-11-20T22:00:00.000Z')); // 36h left -> 2 days
    mocks.mockGetEnrolments.mockResolvedValue([makePaidEnrolment()]);

    const firstRender = renderPage();
    expect(await screen.findByText(/take it by 22 nov 2026 · 2 days left/i)).toBeInTheDocument();
    firstRender.unmount();

    jest.setSystemTime(new Date('2026-11-21T22:00:00.000Z')); // 12h left -> 1 day
    renderPage();
    expect(await screen.findByText(/take it by 22 nov 2026 · 1 day left/i)).toBeInTheDocument();
    expect(screen.queryByText(/1 days left/i)).not.toBeInTheDocument();
  });

  it('marks test expired exactly at the deadline and removes test actions', async () => {
    jest.setSystemTime(new Date(CLOSES_ON));
    mocks.mockGetEnrolments.mockResolvedValue([makePaidEnrolment()]);

    renderPage();

    expect(await screen.findByText(/test expired · 22 nov 2026/i)).toBeInTheDocument();
    expect(screen.getByText(/your 21-day test window has expired/i)).toBeInTheDocument();
    expect(screen.queryByText(/days left/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /get computer ready/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /start test/i })).not.toBeInTheDocument();
  });

  it('shows clear expired status without negative days and hides actions for expired untaken tests (even after check-in)', async () => {
    jest.setSystemTime(new Date('2026-11-27T10:00:00.000Z')); // 5 days past deadline
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({ status: 'CONFIRMED' }),
    ]);

    renderPage();

    expect(await screen.findByText(/test expired · 22 nov 2026/i)).toBeInTheDocument();
    expect(screen.getByText(/your 21-day test window has expired/i)).toBeInTheDocument();
    expect(screen.getByText(/test window expired/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /start a new purchase/i })).toHaveAttribute('href', '/book');

    expect(screen.queryByText(/-\d+\s*day/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/days left/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /get computer ready/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /start test/i })).not.toBeInTheDocument();
  });

  it('does not reset or extend the expiry window when the user logs in again later', async () => {
    jest.setSystemTime(new Date('2026-11-02T10:00:00.000Z')); // Day 1
    mocks.mockGetEnrolments.mockResolvedValue([makePaidEnrolment()]);

    const firstLogin = renderPage();
    expect(await screen.findByText(/take it by 22 nov 2026 · 20 days left/i)).toBeInTheDocument();
    firstLogin.unmount();

    // User logs in again on Day 10: expiry remains 22 Nov 2026 and countdown decreases to 11 days
    jest.setSystemTime(new Date('2026-11-11T10:00:00.000Z'));
    renderPage();
    expect(await screen.findByText(/take it by 22 nov 2026 · 11 days left/i)).toBeInTheDocument();
  });

  it('expires deterministically when closesOn is omitted and enrolmentDateTime is past 21 days', async () => {
    jest.setSystemTime(new Date('2026-11-27T10:00:00.000Z'));
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({ testWindow: undefined }),
    ]);

    renderPage();

    expect(await screen.findByText(/test expired · 22 nov 2026/i)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();
  });

  it('enters a safe non-active state without inventing a date when both closesOn and enrolmentDateTime are missing', async () => {
    jest.setSystemTime(new Date('2026-11-10T10:00:00.000Z'));
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({
        enrolmentDateTime: undefined,
        testWindow: undefined,
      }),
    ]);

    renderPage();

    expect(await screen.findByText(/expiry unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/unable to confirm test validity/i)).toBeInTheDocument();
    expect(screen.queryByText(/invalid date/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/days left/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /start test/i })).not.toBeInTheDocument();
  });

  it('enters a safe non-active state without inventing a date when closesOn is invalid', async () => {
    jest.setSystemTime(new Date('2026-11-05T10:00:00.000Z'));
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({
        enrolmentDateTime: '2026-11-04T10:00:00.000Z',
        testWindow: { opensOn: '2026-11-04T10:00:00.000Z', closesOn: 'not-a-valid-date' },
      }),
    ]);

    renderPage();

    expect(await screen.findByText(/expiry unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/unable to confirm test validity/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /contact support/i })).toHaveAttribute(
      'href',
      expect.stringContaining('mailto:support@idpenglishtest.com')
    );
    expect(screen.queryByText(/invalid date/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/take it by/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();
  });

  it('keeps COMPLETED enrolments separate from expired untaken tests even after closesOn has passed', async () => {
    jest.setSystemTime(new Date('2026-12-15T10:00:00.000Z')); // Well past closesOn
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({ status: 'COMPLETED' }),
    ]);

    renderPage();

    expect(await screen.findByText(/3 of 3 steps done/i)).toBeInTheDocument();
    expect(screen.getByText(/test completed/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /view results/i })).toHaveAttribute('href', '/results');
    expect(screen.queryByText(/test expired/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/your 21-day test window has expired/i)).not.toBeInTheDocument();
  });
});
