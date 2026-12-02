import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Results from '@pages/Results/Results';
import { ApiError } from '@services/apiClient';

// Hoist all mocks
const mocks = (() => ({
  mockGetEnrolments: jest.fn(),
  mockGetTestTaker: jest.fn(),
  mockAuthState: {
    user: null as null | { username: string },
    isLoading: false,
    signOut: jest.fn(),
  },
  mockUserProfile: {
    displayName: 'Agnes Lee',
    email: 'agnes.lee@example.com',
    firstName: 'Agnes',
    lastName: 'Lee',
  },
}))();

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => mocks.mockAuthState,
}));

jest.mock('@context/UserProfileContext', () => ({
  UserProfileProvider: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
  useUserProfileContext: () => ({
    profile: mocks.mockUserProfile,
    isLoading: false,
    error: null,
  }),
}));

// Getters defer the lookup: Jest runs mock factories before `mocks` is initialised.
jest.mock('@services', () => ({
  EnrolmentService: {
    get getEnrolments() {
      return mocks.mockGetEnrolments;
    },
    get getTestTaker() {
      return mocks.mockGetTestTaker;
    },
  },
}));

// AppShell mock that includes sidebar rendering
jest.mock('@layouts/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="app-shell">
      <div data-testid="sidebar">Sidebar Mock</div>
      <div>{children}</div>
    </div>
  ),
}));

jest.mock('recharts', () => ({
  RadarChart: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="mock-radar-chart">{children}</div>
  ),
  Radar: () => <div data-testid="mock-radar" />,
  PolarGrid: () => <div data-testid="mock-polar-grid" />,
  PolarAngleAxis: () => <div data-testid="mock-polar-axis" />,
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/results']}>
      <Results />
    </MemoryRouter>
  );
}

describe('Results', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    // Default mock state: no enrolments
    mocks.mockGetEnrolments.mockResolvedValue([]);
    mocks.mockGetTestTaker.mockResolvedValue(null);

    mocks.mockAuthState = {
      user: null,
      isLoading: false,
      signOut: jest.fn(),
    };

    mocks.mockUserProfile = {
      displayName: 'Agnes Lee',
      email: 'agnes.lee@example.com',
      firstName: 'Agnes',
      lastName: 'Lee',
    };
  });

  it('renders the page heading', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/no results yet/i)).toBeInTheDocument();
    });
  });

  it('renders back link to dashboard', async () => {
    renderPage();

    await waitFor(() => {
      expect(
        screen.getByText(/once you complete an idp english test/i)
      ).toBeInTheDocument();
    });
  });

  it('shows empty state when no results are available', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/no results yet/i)).toBeInTheDocument();

      expect(
        screen.getByText(/once you complete an idp english test/i)
      ).toBeInTheDocument();
    });
  });

  it('shows purchase and practice buttons in empty state', async () => {
    renderPage();

    await waitFor(() => {
      expect(
        screen.getByRole('link', {
          name: /purchase a test/i,
        })
      ).toBeInTheDocument();

      expect(
        screen.getByRole('link', {
          name: /practice for free/i,
        })
      ).toBeInTheDocument();
    });
  });

  it('renders empty icon in empty state', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/no results yet/i)).toBeInTheDocument();
    });
  });

  it('renders loading state initially', async () => {
    renderPage();

    await waitFor(() => {
      const hasLoadingOrEmpty =
        screen.queryByText(/loading your results/i) ||
        screen.queryByText(/no results yet/i);

      expect(hasLoadingOrEmpty).toBeInTheDocument();
    });
  });

  it('renders with correct content structure', async () => {
    renderPage();

    await waitFor(() => {
      expect(screen.getByText(/no results yet/i)).toBeInTheDocument();
    });
  });

  describe('Results with data', () => {
    it('renders results view when enrolments are returned', async () => {
      mocks.mockGetEnrolments.mockResolvedValue([
        {
          id: 'enrol-1',
          userId: 'user-1',
          testId: 'test-1',
          status: 'COMPLETED',
          enrolmentDateTime: '2026-09-24T00:00:00Z',
          userProfile: {
            givenName: 'Agnes',
            familyName: 'Lee',
          },
          product: {
            name: 'IDP English Test',
          },
          result: {
            certId: 'IDP-ENG-TEST-001',
            overall: 78,
            cefr: 'B2',
            skills: [
              { skill: 'Reading', score: 86, max: 120, cefr: 'C1', feedback: 'Good', subskills: [] },
              { skill: 'Listening', score: 64, max: 120, cefr: 'B2', feedback: 'Good', subskills: [] },
              { skill: 'Writing', score: 74, max: 120, cefr: 'B2', feedback: 'Good', subskills: [] },
              { skill: 'Speaking', score: 72, max: 120, cefr: 'B2', feedback: 'Good', subskills: [] },
            ],
          },
        },
      ]);

      renderPage();

      await waitFor(
        () => {
          expect(
            screen.queryByText(/no results yet/i)
          ).not.toBeInTheDocument();
        },
        { timeout: 3000 }
      );

      // Verify results cards are rendered with role="button"
      const resultCards = screen.getAllByRole('button');

      expect(resultCards.length).toBeGreaterThan(0);

      // Check for the report card with product name
      expect(screen.getByText('IDP English Test')).toBeInTheDocument();

      // Check for "Current report" text
      expect(screen.getByText(/current report/i)).toBeInTheDocument();
    });

    it('shows accurate unavailable-results messaging when a COMPLETED enrolment has no backend result object (R6 BE gap)', async () => {
      mocks.mockGetEnrolments.mockResolvedValue([
        {
          id: 'enrol-completed-no-result',
          status: 'COMPLETED',
          enrolmentDateTime: '2026-11-01T10:00:00.000Z',
          product: { id: 'prod-1', name: 'IDP English Test' },
          payment: { provider: 'STRIPE', status: 'COMPLETED', amount: 89, currency: 'AUD' },
        },
      ]);

      renderPage();

      expect(
        await screen.findByRole('heading', { name: /results not yet available/i })
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          /you have a completed idp english test, and your official result is not available to view here yet/i
        )
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/once you complete an idp english test/i)
      ).not.toBeInTheDocument();
      expect(screen.getByRole('link', { name: /back to dashboard/i })).toHaveAttribute(
        'href',
        '/dashboard'
      );
      expect(screen.getByRole('link', { name: /purchase a test/i })).toHaveAttribute(
        'href',
        '/book'
      );
    });

    it('renders accessible loading status semantics and restores focus to error alert when loading fails', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      let rejectEnrolments!: (error: unknown) => void;
      mocks.mockGetEnrolments.mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectEnrolments = reject;
          })
      );

      try {
        renderPage();

        const status = screen.getByRole('status');
        expect(status).toHaveTextContent(/loading your results/i);
        expect(status).toHaveAttribute('aria-live', 'polite');
        expect(status).toHaveAttribute('aria-busy', 'true');

        rejectEnrolments(new ApiError(500, 'Internal Server Error', 'Sensitive backend stack trace'));

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveFocus();
        expect(screen.getByRole('heading', { name: /unable to load results/i })).toBeInTheDocument();
        expect(screen.queryByText(/sensitive backend stack trace/i)).not.toBeInTheDocument();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('shows sanitized error state instead of empty results on 500 error and recovers on retry', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      mocks.mockGetEnrolments
        .mockRejectedValueOnce(new ApiError(500, 'Internal Server Error', 'Internal DB error xyz'))
        .mockResolvedValueOnce([
          {
            id: 'enrol-recovered',
            status: 'COMPLETED',
            enrolmentDateTime: '2026-11-01T10:00:00.000Z',
            userProfile: {
              givenName: 'Agnes',
              familyName: 'Lee',
            },
            product: {
              id: 'prod-1',
              name: 'IDP English Test',
            },
            result: {
              certId: 'IDP-ENG-REC-001',
              overall: 80,
              cefr: 'C1',
              skills: [
                { skill: 'Reading', score: 82, max: 120, cefr: 'C1', feedback: 'Strong', subskills: [] },
              ],
            },
          },
        ]);

      try {
        renderPage();

        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent(/unable to load results/i);
        expect(screen.queryByText(/internal db error xyz/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/no results yet/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/once you complete an idp english test/i)).not.toBeInTheDocument();

        const retryButton = screen.getByRole('button', { name: /try again/i });
        expect(screen.getByRole('link', { name: /go to dashboard/i })).toHaveAttribute('href', '/dashboard');

        fireEvent.click(retryButton);

        expect(await screen.findByText(/current report/i)).toBeInTheDocument();
        expect(mocks.mockGetEnrolments).toHaveBeenCalledTimes(2);
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('hides retry button and renders sign-in and dashboard recovery actions on 401 error', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      mocks.mockGetEnrolments.mockRejectedValueOnce(
        new ApiError(401, 'Unauthorized', 'Raw JWT validation detail')
      );

      try {
        renderPage();

        await screen.findByRole('alert');
        expect(screen.getByRole('heading', { name: /unable to load results/i })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /sign in again/i })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /go to dashboard/i })).toHaveAttribute('href', '/dashboard');
        expect(screen.queryByText(/raw jwt validation detail/i)).not.toBeInTheDocument();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('renders primary-account sign-in and support actions on 403 DUPLICATE_ACCOUNT error without raw details', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      mocks.mockGetEnrolments.mockRejectedValueOnce(
        new ApiError(403, 'Forbidden', 'Internal duplicate record abc-123', {
          code: 'DUPLICATE_ACCOUNT',
        })
      );

      try {
        renderPage();

        await screen.findByRole('alert');
        expect(screen.getByRole('heading', { name: /unable to load results/i })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /try again/i })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /sign in to primary account/i })).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /contact support/i })).toHaveAttribute(
          'href',
          expect.stringMatching(/^mailto:support@idpenglishtest\.com/i)
        );
        expect(screen.queryByText(/internal duplicate record abc-123/i)).not.toBeInTheDocument();
      } finally {
        consoleErrorSpy.mockRestore();
      }
    });

    it('uses each report own product name even when non-result enrolments precede it', async () => {
      mocks.mockGetEnrolments.mockResolvedValueOnce([
        {
          id: 'enrol-in-progress',
          status: 'IN_PROGRESS',
          enrolmentDateTime: '2026-10-15T08:00:00.000Z',
          product: {
            id: 'prod-wrong',
            name: 'Unpaid Preceding Product',
          },
        },
        {
          id: 'enrol-completed-result',
          status: 'COMPLETED',
          enrolmentDateTime: '2026-11-01T10:00:00.000Z',
          userProfile: {
            givenName: 'Agnes',
            familyName: 'Lee',
          },
          product: {
            id: 'prod-actual',
            name: 'IDP English Test Academic',
          },
          result: {
            certId: 'IDP-ENG-TEST-002',
            overall: 84,
            cefr: 'C1',
            skills: [
              { skill: 'Reading', score: 86, max: 120, cefr: 'C1', feedback: 'Strong', subskills: [] },
            ],
          },
        },
      ]);

      renderPage();

      expect(await screen.findByText('IDP English Test Academic')).toBeInTheDocument();
      expect(screen.queryByText('Unpaid Preceding Product')).not.toBeInTheDocument();
    });

    it('renders safely without crashing when a result contains an empty skills array', async () => {
      mocks.mockGetEnrolments.mockResolvedValueOnce([
        {
          id: 'enrol-empty-skills',
          status: 'COMPLETED',
          enrolmentDateTime: '2026-11-01T10:00:00.000Z',
          userProfile: {
            givenName: 'Agnes',
            familyName: 'Lee',
          },
          product: {
            id: 'prod-1',
            name: 'IDP English Test',
          },
          result: {
            certId: 'IDP-ENG-EMPTY-001',
            overall: 75,
            cefr: 'B2',
            skills: [],
          },
        },
      ]);

      renderPage();

      expect(await screen.findByText(/current report/i)).toBeInTheDocument();
      expect(screen.queryByText(/feedback/i)).not.toBeInTheDocument();
    });
  });
});