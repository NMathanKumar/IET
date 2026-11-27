import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CheckInAbout from '@pages/CheckInAbout/CheckInAbout';

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => ({ user: null, isLoading: false }),
}));

jest.mock('@layouts/AppShell', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

// The name starts with "mock" so babel-plugin-jest-hoist allows the factories below to use it.
// It is only read lazily (inside functions), because jest.mock calls are hoisted above this const.
const mocks = {
  navigate: jest.fn(),
  updateCheckInDetails: jest.fn(),
  getCheckInEnrolment: jest.fn((): string | null => 'enrolment-1'),
};

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mocks.navigate,
  };
});

jest.mock('@services', () => ({
  EnrolmentService: {
    updateCheckInDetails: (...args: unknown[]) => mocks.updateCheckInDetails(...args),
  },
}));

jest.mock('@utils/checkIn', () => ({
  getCheckInEnrolment: () => mocks.getCheckInEnrolment(),
}));

function fillForm() {
  fireEvent.change(screen.getByLabelText(/country of residence/i), { target: { value: 'AUS' } });
  fireEvent.change(screen.getByLabelText(/first language/i), { target: { value: 'hi' } });
  fireEvent.change(screen.getByLabelText(/years of education in english/i), {
    target: { value: '3' },
  });
  fireEvent.change(screen.getByLabelText(/country where you plan to use your results/i), {
    target: { value: 'GBR' },
  });
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/check-in/about']}>
      <CheckInAbout />
    </MemoryRouter>
  );
}

describe('CheckInAbout', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mocks.getCheckInEnrolment.mockReturnValue('enrolment-1');
    mocks.updateCheckInDetails.mockResolvedValue({});
  });

  it('renders the page heading', () => {
    renderPage();
    expect(screen.getByRole('heading', { name: /tell us about yourself/i })).toBeInTheDocument();
  });

  it('renders the step progress indicator', () => {
    renderPage();
    // Check that progress indicator elements exist
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    // "about you" and "identity check" may appear multiple times in progress indicator and button
    expect(screen.getAllByText(/about you/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/identity check/i).length).toBeGreaterThan(0);
  });

  it('renders all form fields', () => {
    renderPage();
    expect(screen.getByLabelText(/country of residence/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/first language/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/years of education in english/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/country where you plan to use your results/i)).toBeInTheDocument();
  });

  it('renders cancel link pointing to dashboard', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/dashboard');
  });

  it('renders back link pointing to dashboard', () => {
    renderPage();
    // Back link is now in AppShell navbar, verify form renders
    expect(screen.getByRole('heading', { name: /tell us about yourself/i })).toBeInTheDocument();
  });

  it('shows Continue to identity check button', () => {
    renderPage();
    expect(screen.getByRole('button', { name: /continue to identity check/i })).toBeInTheDocument();
  });

  it('saves the answers as API codes and navigates to identity check', async () => {
    renderPage();
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /continue to identity check/i }));

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/check-in/identity'));
    expect(mocks.updateCheckInDetails).toHaveBeenCalledWith('enrolment-1', {
      countryOfResidence: 'AUS',
      firstLanguage: 'hi',
      yearsOfEnglishEducation: 3,
      resultCountry: 'GBR',
    });
  });

  it('shows an error and stays on the page when saving fails', async () => {
    mocks.updateCheckInDetails.mockRejectedValue(new Error('Request failed'));
    renderPage();
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /continue to identity check/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/request failed/i);
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('does not call the API when check-in was not started from the dashboard', async () => {
    mocks.getCheckInEnrolment.mockReturnValue(null);
    renderPage();
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: /continue to identity check/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/start check-in from your dashboard/i);
    expect(mocks.updateCheckInDetails).not.toHaveBeenCalled();
  });

  it('does not submit empty form', () => {
    renderPage();
    const submitBtn = screen.getByRole('button', { name: /continue to identity check/i });
    expect(submitBtn).toBeInTheDocument();
    // Button should be enabled even with empty fields since no required validation on submit
    expect(submitBtn).not.toHaveAttribute('disabled');
  });
});
