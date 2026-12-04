
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Dashboard from '@pages/Dashboard/Dashboard';
import { isCheckInComplete, startCheckIn } from '@utils/checkIn';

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

    const enrolmentDateTime = new Date().toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      { 
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'CONFIRMED',
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime,
        testWindow: {
          opensOn: enrolmentDateTime,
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

    const enrolmentDateTime = new Date().toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'CONFIRMED',
        enrolmentDateTime,
        testWindow: {
          opensOn: enrolmentDateTime,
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
    const enrolmentDateTime = new Date().toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'IN_PROGRESS',
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime,
        testWindow: {
          opensOn: enrolmentDateTime,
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

  it('records active check-in enrolment via startCheckIn when clicking Verify your ID', async () => {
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
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime: new Date().toISOString(),
        testWindow: {
          opensOn: new Date().toISOString(),
          closesOn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        },
      },
    ]);

    renderPage();

    const verifyLink = await screen.findByRole('link', { name: /verify your id/i });
    await userEvent.click(verifyLink);
    expect(startCheckIn).toHaveBeenCalledWith('test123');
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
    const enrolmentDateTime = new Date().toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'CONFIRMED', // Check-in complete
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime,
        testWindow: {
          opensOn: enrolmentDateTime,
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
    const enrolmentDateTime = new Date().toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'COMPLETED',
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime,
        testWindow: {
          opensOn: enrolmentDateTime,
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
    const enrolmentDateTime = new Date().toISOString();
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        id: 'test123',
        testId: 'test123',
        product: { name: 'IDP English Test' },
        status: 'COMPLETED',
        payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        enrolmentDateTime,
        testWindow: {
          opensOn: enrolmentDateTime,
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
          opensOn: new Date().toISOString(),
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

  it('uses singular "1 day left" when approaching expiry, plural "2 days left" before that, and "0 days left" / "expires today" on expiry day', async () => {
    jest.setSystemTime(new Date('2026-11-20T10:00:00.000Z')); // 2 calendar days before 22 Nov
    mocks.mockGetEnrolments.mockResolvedValue([makePaidEnrolment()]);

    const firstRender = renderPage();
    expect(await screen.findByText(/take it by 22 nov 2026 · 2 days left/i)).toBeInTheDocument();
    firstRender.unmount();

    jest.setSystemTime(new Date('2026-11-21T10:00:00.000Z')); // 1 calendar day before 22 Nov
    const secondRender = renderPage();
    expect(await screen.findByText(/take it by 22 nov 2026 · 1 day left/i)).toBeInTheDocument();
    expect(screen.queryByText(/1 days left/i)).not.toBeInTheDocument();
    secondRender.unmount();

    jest.setSystemTime(new Date('2026-11-22T09:00:00.000Z')); // Same calendar day, 1h before 10:00Z expiry
    renderPage();
    expect(await screen.findByText(/take it by 22 nov 2026 · 0 days left/i)).toBeInTheDocument();
    expect(screen.getByText('Your test from 1 Nov expires today.')).toBeInTheDocument();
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

  it('does not invent an opened or expired 21-day window when paid IN_PROGRESS enrolment lacks testWindow', async () => {
    jest.setSystemTime(new Date('2026-11-27T10:00:00.000Z'));
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({ testWindow: undefined }),
    ]);

    renderPage();

    expect(await screen.findByText(/21-day window opens on confirmation/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /verify your id/i })).toBeInTheDocument();
    expect(screen.queryByText(/test expired/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/days left/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/take it by/i)).not.toBeInTheDocument();
  });

  it('enters a safe non-active state without inventing a date when CONFIRMED enrolment lacks testWindow', async () => {
    jest.setSystemTime(new Date('2026-11-10T10:00:00.000Z'));
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({
        status: 'CONFIRMED',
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
    expect(screen.queryByText(/days left/i)).not.toBeInTheDocument();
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

  it('hides acknowledgement Start test link and offers only Start a new purchase when a CONFIRMED enrolment has expired', async () => {
    jest.setSystemTime(new Date('2026-11-27T10:00:00.000Z'));
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({
        status: 'CONFIRMED',
        acknowledgement: {
          externalSystemId: 'sn-exp-1',
          testUrl: 'https://speaknow.example.com/start/expired',
          createdOn: '2026-11-01T10:05:00.000Z',
          modifiedOn: '2026-11-01T10:05:00.000Z',
        },
      }),
    ]);

    renderPage();

    expect(await screen.findByText(/test expired · 22 nov 2026/i)).toBeInTheDocument();
    expect(screen.getByText(/your 21-day test window has expired/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /start a new purchase/i })).toHaveAttribute('href', '/book');
    expect(screen.queryByRole('link', { name: /start test/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/reschedul/i)).not.toBeInTheDocument();
  });

  it('keeps paid IN_PROGRESS enrolment active from payment.receivedOn date without inventing an expiry when testWindow is absent', async () => {
    jest.setSystemTime(new Date('2026-11-27T10:00:00.000Z'));
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({
        status: 'IN_PROGRESS',
        enrolmentDateTime: undefined,
        testWindow: undefined,
        payment: {
          provider: 'STRIPE',
          status: 'COMPLETED',
          amount: 89,
          currency: 'AUD',
          receivedOn: '2026-11-01T10:00:00.000Z',
        },
      }),
    ]);

    renderPage();

    expect(await screen.findByText(/21-day window opens on confirmation/i)).toBeInTheDocument();
    expect(screen.getByText(/purchased 1 nov 2026 · 0 of 3 steps done/i)).toBeInTheDocument();
    expect(screen.queryByText(/confirming your test registration/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /refresh status/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/test expired/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/days left/i)).not.toBeInTheDocument();
  });

  it('starts the 21-day countdown immediately on paid IN_PROGRESS enrolment when backend opens testWindow on payment (MSP-2774)', async () => {
    jest.setSystemTime(new Date('2026-11-01T10:00:00.000Z'));
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaidEnrolment({
        status: 'IN_PROGRESS',
        enrolmentDateTime: '2026-11-01T10:00:00.000Z',
        testWindow: {
          opensOn: '2026-11-01T10:00:00.000Z',
          closesOn: '2026-11-22T10:00:00.000Z',
        },
      }),
    ]);

    const firstRender = renderPage();

    expect(await screen.findByText(/take it by 22 nov 2026 · 21 days left/i)).toBeInTheDocument();
    expect(screen.queryByText(/confirming your test registration/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/preparing your test launch link/i)).not.toBeInTheDocument();
    expect(screen.getByText(/awaiting test confirmation/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /refresh status/i })).not.toBeInTheDocument();
    firstRender.unmount();

    jest.setSystemTime(new Date('2026-11-02T10:00:00.000Z'));
    renderPage();
    expect(await screen.findByText(/take it by 22 nov 2026 · 20 days left/i)).toBeInTheDocument();
  });

  it('formats authoritative testWindow deadline in the user local timezone and does not invent one when closesOn is omitted', async () => {
    const opensAtLateUtc = '2026-12-03T23:30:00.000Z';
    const closesAtLateUtc = '2026-12-24T23:30:00.000Z';
    const expectedLocalDeadline = new Date(closesAtLateUtc).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    jest.setSystemTime(new Date(opensAtLateUtc));
    mocks.mockGetEnrolments.mockResolvedValueOnce([
      makePaidEnrolment({
        status: 'IN_PROGRESS',
        enrolmentDateTime: opensAtLateUtc,
        testWindow: {
          opensOn: opensAtLateUtc,
          closesOn: closesAtLateUtc,
        },
      }),
    ]);

    const authoritativeRender = renderPage();
    expect(
      await screen.findByText(new RegExp(`take it by ${expectedLocalDeadline} · 21 days left`, 'i'))
    ).toBeInTheDocument();
    authoritativeRender.unmount();

    mocks.mockGetEnrolments.mockResolvedValueOnce([
      makePaidEnrolment({
        status: 'IN_PROGRESS',
        enrolmentDateTime: opensAtLateUtc,
        testWindow: {
          opensOn: opensAtLateUtc,
          closesOn: undefined as unknown as string,
        },
      }),
    ]);

    renderPage();
    expect(await screen.findByText(/expiry unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/take it by/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/days left/i)).not.toBeInTheDocument();
  });
});

describe('Dashboard — multiple active tests', () => {
  const NOW = '2026-11-30T10:00:00.000Z';

  function makeActiveEnrolment(
    id: string,
    enrolmentDateTime: string,
    closesOn: string,
    overrides: Record<string, unknown> = {}
  ) {
    return {
      id,
      product: { id: 'prod-1', name: 'HST' },
      status: 'IN_PROGRESS',
      payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
      enrolmentDateTime,
      testWindow: { opensOn: enrolmentDateTime, closesOn },
      ...overrides,
    };
  }

  // API order is newest first; the dashboard must reorder by deadline
  const laterTest = makeActiveEnrolment(
    'enrol-later',
    '2026-11-30T09:00:00.000Z',
    '2026-12-21T09:00:00.000Z'
  );
  const soonerTest = makeActiveEnrolment(
    'enrol-sooner',
    '2026-11-27T09:00:00.000Z',
    '2026-12-18T09:00:00.000Z'
  );

  beforeEach(() => {
    jest.useFakeTimers({ advanceTimers: true });
    jest.setSystemTime(new Date(NOW));
    jest.clearAllMocks();
    mocks.mockAuthState = {
      user: { username: 'test@example.com', given_name: 'Mauricio' },
      isLoading: false,
    };
    mocks.mockGetTestTaker.mockResolvedValue({ givenName: 'Mauricio', familyName: 'User' });
    jest.mocked(isCheckInComplete).mockReturnValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the info banner, expands the soonest test and shows the others as compact cards', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([laterTest, soonerTest]);

    renderPage();

    expect(await screen.findByText(/you have 2 tests\./i)).toBeInTheDocument();
    expect(screen.getByText(/so your second test only needs step 3/i)).toBeInTheDocument();
    expect(screen.getByText(/next up · expires first/i)).toBeInTheDocument();

    // Only one full tracker is shown
    expect(screen.getAllByRole('link', { name: /verify your id/i })).toHaveLength(1);
    expect(screen.getByText(/take it by 18 dec 2026 · 18 days left/i)).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: /your other test$/i })).toBeInTheDocument();
    expect(screen.getByText(/after your first test/i)).toBeInTheDocument();
    expect(screen.getByText(/purchased 30 nov 2026 · take it by/i)).toBeInTheDocument();
    expect(screen.getByText('21 Dec 2026')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /view steps/i })).toHaveAttribute(
      'aria-expanded',
      'false'
    );

    // The soonest test comes first in the page
    const headline = screen.getByText(/next up · expires first/i);
    const compactBadge = screen.getByText(/after your first test/i);
    expect(
      headline.compareDocumentPosition(compactBadge) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('shows the product name from the enrolment on every card', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([laterTest, soonerTest]);

    renderPage();

    expect(await screen.findAllByText('HST')).toHaveLength(2);
    expect(screen.queryByText('IDP English Test')).not.toBeInTheDocument();
  });

  it('falls back to "IDP English Test" when the enrolment has no product name', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      { ...laterTest, product: { id: 'prod-1' } },
      soonerTest,
    ]);

    renderPage();

    expect(await screen.findByText('IDP English Test')).toBeInTheDocument();
    expect(screen.getByText('HST')).toBeInTheDocument();
  });

  it('expands and collapses the steps of a compact card with "View steps"', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    mocks.mockGetEnrolments.mockResolvedValue([laterTest, soonerTest]);

    renderPage();

    const toggle = await screen.findByRole('button', { name: /view steps/i });
    await user.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent(/hide steps/i);
    const tracker = document.getElementById('test-steps-enrol-later') as HTMLElement;
    expect(within(tracker).getByRole('link', { name: /verify your id/i })).toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('test-steps-enrol-later')).toBeNull();
  });

  it('shows ID verified on every active test once the account ID is verified', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      laterTest,
      { ...soonerTest, status: 'CONFIRMED' },
    ]);

    renderPage();

    expect(
      await screen.findByText(/id verified · only step 3 left once your computer is ready/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /get computer ready/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /verify your id/i })).not.toBeInTheDocument();
    expect(screen.getByText(/unlocks after step 2/i)).toBeInTheDocument();
  });

  it('does not show the info banner or compact cards with only one active test', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      soonerTest,
      makeActiveEnrolment('enrol-done', '2026-11-01T09:00:00.000Z', '2026-11-22T09:00:00.000Z', {
        status: 'COMPLETED',
      }),
    ]);

    renderPage();

    expect(await screen.findByText(/take it by 18 dec 2026/i)).toBeInTheDocument();
    expect(screen.queryByText(/you have \d+ tests/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/next up · expires first/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /view steps/i })).not.toBeInTheDocument();
  });

  it('places taken, expired and unpaid tests below the active tests', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makeActiveEnrolment('enrol-expired', '2026-10-01T09:00:00.000Z', '2026-10-22T09:00:00.000Z'),
      makeActiveEnrolment('enrol-pending', '2026-11-29T09:00:00.000Z', '2026-12-20T09:00:00.000Z', {
        payment: { provider: 'STRIPE', status: 'PENDING', amount: 89, currency: 'AUD' },
      }),
      laterTest,
      soonerTest,
    ]);

    renderPage();

    const nextUp = await screen.findByText(/next up · expires first/i);
    const expired = screen.getByText(/your 21-day test window has expired/i);
    const pending = screen.getByText(/complete payment to activate your test/i);
    const compact = screen.getByText(/after your first test/i);

    for (const below of [expired, pending]) {
      expect(nextUp.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(compact.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // Unpaid and expired tests are not counted as active
    expect(screen.getByText(/you have 2 tests\./i)).toBeInTheDocument();
  });

  it('orders an opened CONFIRMED deadline ahead of a paid IN_PROGRESS test awaiting its testWindow', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      {
        ...soonerTest,
        id: 'enrol-unopened',
        status: 'IN_PROGRESS',
        enrolmentDateTime: '2026-11-25T09:00:00.000Z',
        testWindow: undefined,
      },
      {
        ...laterTest,
        status: 'CONFIRMED',
      },
    ]);

    renderPage();

    const nextUp = await screen.findByText(/next up · expires first/i);
    const confirmedWindow = screen.getByText(/take it by 21 dec 2026 · 21 days left/i);
    expect(nextUp.compareDocumentPosition(confirmedWindow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(/21-day window opens on confirmation/i)).toBeInTheDocument();
  });

  it('orders older purchases first when multiple active tests share the same close time or omit testWindow', async () => {
    const olderUnopened = {
      ...soonerTest,
      id: 'enrol-older-unopened',
      status: 'IN_PROGRESS',
      enrolmentDateTime: undefined,
      testWindow: undefined,
      payment: {
        provider: 'STRIPE',
        status: 'COMPLETED',
        amount: 89,
        currency: 'AUD',
        receivedOn: '2026-11-24T09:00:00.000Z',
      },
    };
    const newerUnopened = {
      ...laterTest,
      id: 'enrol-newer-unopened',
      status: 'IN_PROGRESS',
      enrolmentDateTime: '2026-11-29T09:00:00.000Z',
      testWindow: undefined,
    };

    mocks.mockGetEnrolments.mockResolvedValue([newerUnopened, olderUnopened]);

    renderPage();

    const firstPurchased = await screen.findByText(/purchased 24 nov 2026/i);
    const secondPurchased = screen.getByText(/purchased 29 nov 2026/i);
    expect(
      firstPurchased.compareDocumentPosition(secondPurchased) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('orders two same-day-expiring enrolments earliest-expiry-first, renders distinct local expiry times, and shows the same calendar-day countdown on both', async () => {
    const olderClosesOn = new Date(2026, 11, 24, 14, 0, 4, 846).toISOString();
    const latestClosesOn = new Date(2026, 11, 24, 22, 6, 59, 877).toISOString();
    const expectedOlderDate = new Date(olderClosesOn).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const expectedOlderTime = new Date(olderClosesOn).toLocaleTimeString('en-GB', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    const expectedLatestDate = new Date(latestClosesOn).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const expectedLatestTime = new Date(latestClosesOn).toLocaleTimeString('en-GB', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });

    const olderEnrolment = makeActiveEnrolment(
      'enrol-older',
      new Date(2026, 11, 3, 13, 59, 19, 275).toISOString(),
      olderClosesOn,
      {
        testWindow: {
          opensOn: new Date(2026, 11, 3, 14, 0, 4, 846).toISOString(),
          closesOn: olderClosesOn,
        },
        payment: {
          provider: 'STRIPE',
          status: 'COMPLETED',
          amount: 89,
          currency: 'AUD',
          receivedOn: new Date(2026, 11, 3, 14, 0, 4, 846).toISOString(),
        },
      }
    );
    const latestEnrolment = makeActiveEnrolment(
      'enrol-latest',
      new Date(2026, 11, 3, 22, 6, 17, 460).toISOString(),
      latestClosesOn,
      {
        testWindow: {
          opensOn: new Date(2026, 11, 3, 22, 6, 59, 877).toISOString(),
          closesOn: latestClosesOn,
        },
        payment: {
          provider: 'STRIPE',
          status: 'COMPLETED',
          amount: 89,
          currency: 'AUD',
          receivedOn: new Date(2026, 11, 3, 22, 6, 59, 877).toISOString(),
        },
      }
    );

    // On 4 Dec at 14:21 local time, both tests expire on 24 Dec (20 calendar days left) despite 8h+ difference in expiry time
    jest.setSystemTime(new Date(2026, 11, 4, 14, 21, 0));
    mocks.mockGetEnrolments.mockResolvedValue([latestEnrolment, olderEnrolment]);

    renderPage();

    const nextUp = await screen.findByText(/next up · expires first/i);
    const compactBadge = screen.getByText(/after your first test/i);
    expect(
      nextUp.compareDocumentPosition(compactBadge) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    expect(
      screen.getByText(new RegExp(`take it by ${expectedOlderDate} · 20 days left`, 'i'))
    ).toBeInTheDocument();
    expect(screen.getByText(`(${expectedOlderTime})`)).toBeInTheDocument();

    expect(
      screen.getByText(
        (_, node) =>
          node?.tagName === 'P' &&
          Boolean(
            node.textContent?.includes(
              `Take it by ${expectedLatestDate} (${expectedLatestTime}) · 20 days left`
            )
          )
      )
    ).toBeInTheDocument();
  });
});

describe('Dashboard — expiry warning', () => {
  const NOW = '2026-11-30T10:00:00.000Z';

  function makePaid(id: string, enrolmentDateTime: string, closesOn: string, status = 'IN_PROGRESS') {
    return {
      id,
      product: { id: 'prod-1', name: 'HST' },
      status,
      payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
      enrolmentDateTime,
      testWindow: { opensOn: enrolmentDateTime, closesOn },
    };
  }

  // 3 days left (2 days 23 hours, rounded up)
  const expiringTest = makePaid('enrol-soon', '2026-11-12T09:00:00.000Z', '2026-12-03T09:00:00.000Z');
  const otherTest = makePaid('enrol-other', '2026-11-30T09:00:00.000Z', '2026-12-21T09:00:00.000Z');

  const scrollIntoView = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers({ advanceTimers: true });
    jest.setSystemTime(new Date(NOW));
    jest.clearAllMocks();
    Element.prototype.scrollIntoView = scrollIntoView;
    mocks.mockAuthState = {
      user: { username: 'test@example.com', given_name: 'Mauricio' },
      isLoading: false,
    };
    mocks.mockGetTestTaker.mockResolvedValue({ givenName: 'Mauricio', familyName: 'User' });
    jest.mocked(isCheckInComplete).mockReturnValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('warns about the soonest-expiring test and names the other test date', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([otherTest, expiringTest]);

    renderPage();

    expect(await screen.findByText('Your test from 12 Nov expires in 3 days.')).toBeInTheDocument();
    expect(
      screen.getByText(/take it by 3 dec 2026 or it can't be used\. your other test stays available until 21 dec\./i)
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /go to this test/i })).toHaveLength(1);
  });

  it('shows the warning at 7 days left without the other-test line when there is one active test', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaid('enrol-7', '2026-11-16T10:00:00.000Z', '2026-12-07T10:00:00.000Z'),
    ]);

    renderPage();

    expect(await screen.findByText('Your test from 16 Nov expires in 7 days.')).toBeInTheDocument();
    expect(screen.queryByText(/your other test stays available/i)).not.toBeInTheDocument();
  });

  it('does not show the warning with more than 7 days left', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaid('enrol-8', '2026-11-17T10:00:00.000Z', '2026-12-08T10:00:00.000Z'),
    ]);

    renderPage();

    expect(await screen.findByText(/take it by 8 dec 2026 · 8 days left/i)).toBeInTheDocument();
    expect(screen.queryByText(/expires in/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /go to this test/i })).not.toBeInTheDocument();
  });

  it('does not show the warning for taken or expired tests', async () => {
    mocks.mockGetEnrolments.mockResolvedValue([
      makePaid('enrol-taken', '2026-11-12T09:00:00.000Z', '2026-12-03T09:00:00.000Z', 'COMPLETED'),
      makePaid('enrol-expired', '2026-11-01T09:00:00.000Z', '2026-11-22T09:00:00.000Z'),
    ]);

    renderPage();

    expect(await screen.findByText(/test completed/i)).toBeInTheDocument();
    expect(screen.queryByText(/expires in/i)).not.toBeInTheDocument();
  });

  it('"Go to this test" scrolls to, focuses and highlights the test card', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    mocks.mockGetEnrolments.mockResolvedValue([otherTest, expiringTest]);

    renderPage();

    await user.click(await screen.findByRole('button', { name: /go to this test/i }));

    const card = document.getElementById('test-card-enrol-soon') as HTMLElement;
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.instances[0]).toBe(card);
    expect(card).toHaveFocus();
    expect(card).toHaveAttribute('data-highlighted', 'true');

    act(() => {
      jest.advanceTimersByTime(3000);
    });
    expect(card).not.toHaveAttribute('data-highlighted');
  });

  it('formats the expiry warning cleanly when enrolmentDateTime is missing (falling back to payment.receivedOn or omitting date)', async () => {
    mocks.mockGetEnrolments.mockResolvedValueOnce([
      {
        ...expiringTest,
        enrolmentDateTime: undefined,
        payment: {
          provider: 'STRIPE',
          status: 'COMPLETED',
          amount: 89,
          currency: 'AUD',
          receivedOn: '2026-11-12T09:00:00.000Z',
        },
      },
    ]);

    const firstRender = renderPage();
    expect(await screen.findByText('Your test from 12 Nov expires in 3 days.')).toBeInTheDocument();
    firstRender.unmount();

    mocks.mockGetEnrolments.mockResolvedValueOnce([
      {
        ...expiringTest,
        enrolmentDateTime: undefined,
      },
    ]);

    renderPage();
    expect(await screen.findByText('Your test expires in 3 days.')).toBeInTheDocument();
    expect(screen.queryByText(/from\s+expires/i)).not.toBeInTheDocument();
  });
});
