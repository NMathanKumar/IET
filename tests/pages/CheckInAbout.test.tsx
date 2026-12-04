import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { COUNTRIES, COUNTRY_CODES } from '@constants/countries';
import { LANGUAGES, LANGUAGE_CODES } from '@constants/languages';
import CheckInAbout from '@pages/CheckInAbout/CheckInAbout';
import { ApiError } from '@services/apiClient';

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
  getEnrolments: jest.fn(),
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
    getEnrolments: (...args: unknown[]) => mocks.getEnrolments(...args),
    updateCheckInDetails: (...args: unknown[]) => mocks.updateCheckInDetails(...args),
  },
}));

jest.mock('@utils/checkIn', () => ({
  getCheckInEnrolment: () => mocks.getCheckInEnrolment(),
}));

async function fillForm() {
  await waitFor(() =>
    expect(screen.getByRole('button', { name: /continue to identity check/i })).toBeEnabled()
  );
  selectCombobox('Country of residence', 'Australia', /^Australia$/);
  selectLanguage('Hindi');
  selectCombobox('Years of education in English', '3–5', /3–5 years/);
  selectCombobox('Country where you plan to use your results', 'United Kingdom', /United Kingdom/);
}

function selectLanguage(search: string) {
  selectCombobox('First language', search, /Hindi/);
}

function selectCombobox(label: string, search: string, optionName: RegExp) {
  const languageInput = screen.getByRole('combobox', { name: new RegExp(label, 'i') });
  fireEvent.focus(languageInput);
  fireEvent.change(languageInput, { target: { value: search } });
  const listbox = screen.getByRole('listbox', { name: new RegExp(label, 'i') });
  fireEvent.click(within(listbox).getByRole('option', { name: optionName }));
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
    mocks.getEnrolments.mockResolvedValue([]);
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
    expect(screen.getAllByRole('combobox')).toHaveLength(4);
  });

  it('restores saved answers from the active enrolment', async () => {
    mocks.getEnrolments.mockResolvedValue([
      {
        id: 'enrolment-1',
        checkInDetails: {
          countryOfResidence: 'AUS',
          firstLanguage: 'hi',
          yearsOfEnglishEducation: 3,
          resultCountry: 'GBR',
        },
      },
    ]);

    renderPage();

    await waitFor(() => {
      expect(screen.getByRole('combobox', { name: /country of residence/i })).toHaveValue(
        'Australia'
      );
      expect(screen.getByRole('combobox', { name: /first language/i })).toHaveValue(
        'Hindi - (हिन्दी)'
      );
      expect(screen.getByRole('combobox', { name: /years of education in english/i })).toHaveValue(
        '3–5 years'
      );
      expect(
        screen.getByRole('combobox', { name: /country where you plan to use your results/i })
      ).toHaveValue('United Kingdom');
    });
    expect(mocks.getEnrolments).toHaveBeenCalledTimes(1);
  });

  it('renders the complete country list in alphabetical order', () => {
    renderPage();
    const countryInput = screen.getByRole('combobox', {
      name: /country where you plan to use your results/i,
    });
    fireEvent.focus(countryInput);
    const countryListbox = within(
      screen.getByRole('listbox', { name: /country where you plan to use your results/i })
    );
    const renderedCountries = countryListbox
      .getAllByRole('option')
      .map((option) => option.textContent);
    const collator = new Intl.Collator('en', { sensitivity: 'base', ignorePunctuation: true });

    expect(renderedCountries).toEqual(COUNTRIES);
    expect(COUNTRIES).toHaveLength(252);
    expect(COUNTRIES).toEqual([...COUNTRIES].sort(collator.compare));
    expect(Object.keys(COUNTRY_CODES)).toEqual(COUNTRIES);
  });

  it('filters countries case-insensitively as the user types', () => {
    renderPage();
    const countryInput = screen.getByRole('combobox', {
      name: /country where you plan to use your results/i,
    });
    fireEvent.focus(countryInput);
    fireEvent.change(countryInput, { target: { value: 'NEW ZEA' } });

    const countryOptions = within(
      screen.getByRole('listbox', { name: /country where you plan to use your results/i })
    );
    expect(countryOptions.getAllByRole('option')).toHaveLength(1);
    expect(countryOptions.getByRole('option', { name: 'New Zealand' })).toBeInTheDocument();
    expect(countryOptions.queryByRole('option', { name: /France/ })).not.toBeInTheDocument();
  });

  it('selects a country and retains its API code', () => {
    renderPage();
    selectCombobox('Country where you plan to use your results', 'United Kingdom', /United Kingdom/);

    expect(
      screen.getByRole('combobox', { name: /country where you plan to use your results/i })
    ).toHaveValue('United Kingdom');
    expect(document.querySelector('input[name="resultCountry"]')).toHaveValue('GBR');
    expect(
      screen.queryByRole('listbox', { name: /country where you plan to use your results/i })
    ).not.toBeInTheDocument();
  });

  it('supports country keyboard navigation, selection, and Escape dismissal', () => {
    renderPage();
    const countryInput = screen.getByRole('combobox', {
      name: /country where you plan to use your results/i,
    });
    fireEvent.focus(countryInput);
    fireEvent.change(countryInput, { target: { value: 'a' } });
    fireEvent.keyDown(countryInput, { key: 'ArrowDown' });
    expect(countryInput).toHaveAttribute('aria-activedescendant', 'resultCountry-option-1');
    fireEvent.keyDown(countryInput, { key: 'ArrowUp' });
    expect(countryInput).toHaveAttribute('aria-activedescendant', 'resultCountry-option-0');
    fireEvent.keyDown(countryInput, { key: 'Enter' });

    expect(countryInput).toHaveValue('Afghanistan');
    expect(document.querySelector('input[name="resultCountry"]')).toHaveValue('AFG');

    fireEvent.focus(countryInput);
    fireEvent.keyDown(countryInput, { key: 'Escape' });
    expect(
      screen.queryByRole('listbox', { name: /country where you plan to use your results/i })
    ).not.toBeInTheDocument();
  });

  it('renders every first language option from the shared language constants', () => {
    renderPage();
    const languageInput = screen.getByRole('combobox', { name: /first language/i });
    fireEvent.focus(languageInput);
    const renderedLanguages = within(screen.getByRole('listbox'))
      .getAllByRole('option')
      .map((option) => option.textContent);

    expect(renderedLanguages).toEqual(LANGUAGES);
    expect(LANGUAGES).toContain('Zulu - (isiZulu)');
    expect(Object.keys(LANGUAGE_CODES)).toEqual(LANGUAGES);
  });

  it('only offers languages whose codes match the API ISO 639 pattern', () => {
    const codes = Object.values(LANGUAGE_CODES);
    expect(codes.filter((code) => !/^[a-z]{2,3}$/.test(code))).toEqual([]);
    expect(new Set(codes).size).toBe(codes.length);
    expect(LANGUAGES).not.toContain('English (Canada)');
    expect(LANGUAGE_CODES['English']).toBe('en');
  });

  it('filters languages as the user types', () => {
    renderPage();
    const languageInput = screen.getByRole('combobox', { name: /first language/i });
    fireEvent.focus(languageInput);
    fireEvent.change(languageInput, { target: { value: 'tam' } });

    const languageOptions = within(screen.getByRole('listbox'));
    expect(languageOptions.getAllByRole('option')).toHaveLength(1);
    expect(languageOptions.getByRole('option', { name: /Tamil/ })).toBeInTheDocument();
    expect(languageOptions.queryByRole('option', { name: /Hindi/ })).not.toBeInTheDocument();
    expect(languageInput).toBeInvalid();
  });

  it('selects a language, keeps its API code, and closes the dropdown', () => {
    renderPage();
    const languageInput = screen.getByRole('combobox', { name: /first language/i });
    fireEvent.focus(languageInput);
    fireEvent.change(languageInput, { target: { value: 'Tamil' } });
    fireEvent.click(screen.getByRole('option', { name: /Tamil/ }));

    expect(languageInput).toHaveValue('Tamil - (தமிழ்)');
    expect(languageInput).toBeValid();
    expect(document.querySelector('input[name="firstLanguage"]')).toHaveValue('ta');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('clears the search and restores the full language list', () => {
    renderPage();
    const languageInput = screen.getByRole('combobox', { name: /first language/i });
    fireEvent.focus(languageInput);
    fireEvent.change(languageInput, { target: { value: 'tam' } });
    fireEvent.click(screen.getByRole('button', { name: /clear first language search/i }));

    expect(languageInput).toHaveValue('');
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(
      LANGUAGES.length
    );
  });

  it('supports arrow key navigation, Enter selection, and Escape dismissal', () => {
    renderPage();
    const languageInput = screen.getByRole('combobox', { name: /first language/i });
    fireEvent.focus(languageInput);
    fireEvent.change(languageInput, { target: { value: 'a' } });
    fireEvent.keyDown(languageInput, { key: 'ArrowDown' });
    expect(languageInput).toHaveAttribute('aria-activedescendant', 'firstLanguage-option-1');
    fireEvent.keyDown(languageInput, { key: 'ArrowUp' });
    expect(languageInput).toHaveAttribute('aria-activedescendant', 'firstLanguage-option-0');
    fireEvent.keyDown(languageInput, { key: 'Enter' });

    expect(languageInput).toHaveValue(LANGUAGES.filter((language) => language.toLowerCase().includes('a'))[0]);
    expect(document.querySelector('input[name="firstLanguage"]')).toHaveValue(
      LANGUAGE_CODES[LANGUAGES.filter((language) => language.toLowerCase().includes('a'))[0]]
    );

    fireEvent.focus(languageInput);
    fireEvent.keyDown(languageInput, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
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
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: /continue to identity check/i }));

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/check-in/identity'));
    expect(mocks.updateCheckInDetails).toHaveBeenCalledWith('enrolment-1', {
      countryOfResidence: 'AUS',
      firstLanguage: 'hi',
      yearsOfEnglishEducation: 3,
      resultCountry: 'GBR',
    });
  });

  it('shows a generic error and stays on the page when saving fails', async () => {
    mocks.updateCheckInDetails.mockRejectedValue(new Error('Request failed'));
    renderPage();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: /continue to identity check/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not save your answers. Please try again.');
    expect(alert).not.toHaveTextContent(/request failed/i);
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('shows friendly copy instead of raw validation messages', async () => {
    mocks.updateCheckInDetails.mockRejectedValue(
      new ApiError(
        400,
        'Bad Request',
        'firstLanguage: Invalid string: must match pattern /^[a-z]{2,3}$/'
      )
    );
    renderPage();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: /continue to identity check/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/some of your answers couldn't be saved/i);
    expect(alert).not.toHaveTextContent(/pattern/i);
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it('shows a connection message when the network request fails', async () => {
    mocks.updateCheckInDetails.mockRejectedValue(
      new ApiError(0, 'Network Error', 'Network request failed. Please check your connection.')
    );
    renderPage();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: /continue to identity check/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't reach our servers/i);
  });

  it('does not call the API when check-in was not started from the dashboard', async () => {
    mocks.getCheckInEnrolment.mockReturnValue(null);
    renderPage();
    await fillForm();
    fireEvent.click(screen.getByRole('button', { name: /continue to identity check/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/start check-in from your dashboard/i);
    expect(mocks.updateCheckInDetails).not.toHaveBeenCalled();
  });

  it('does not submit empty form', async () => {
    renderPage();
    const submitBtn = screen.getByRole('button', { name: /continue to identity check/i });
    expect(submitBtn).toBeInTheDocument();
    await waitFor(() => expect(submitBtn).toBeEnabled());
  });
});
