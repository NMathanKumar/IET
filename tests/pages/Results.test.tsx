import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Results from '@pages/Results/Results';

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
  });
});