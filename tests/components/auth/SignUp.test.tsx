import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SignUp, isUnder18, type SignUpCredentials } from '@components/auth/SignUp/SignUp';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

const VALID_PASSWORD = 'ValidPassword1';
const ADULT_DOB = '1990-01-15';

/** ISO (yyyy-mm-dd) date in local time, offset from today by whole years and days. */
function isoDate(yearsAgo: number, daysOffset = 0): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - yearsAgo);
  d.setDate(d.getDate() + daysOffset);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

function field(id: string): HTMLInputElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Field #${id} not found`);
  return el as HTMLInputElement;
}

function renderSignUp(onSubmit?: (c: SignUpCredentials) => Promise<void>) {
  return render(
    <MemoryRouter initialEntries={['/signup']}>
      <SignUp onSubmit={onSubmit} />
    </MemoryRouter>
  );
}

function fillTestTaker({
  email = 'agnes@example.com',
  password = VALID_PASSWORD,
  dob = ADULT_DOB,
}: { email?: string; password?: string; dob?: string } = {}) {
  fireEvent.change(field('first-name'), { target: { value: 'Agnes' } });
  fireEvent.change(field('last-name'), { target: { value: 'Lee' } });
  fireEvent.change(field('email'), { target: { value: email } });
  fireEvent.change(field('password'), { target: { value: password } });
  fireEvent.change(field('dob'), { target: { value: dob } });
}

function fillGuardian(relationship: string, email = 'guardian@example.com') {
  fireEvent.change(field('g-first-name'), { target: { value: 'Grace' } });
  fireEvent.change(field('g-last-name'), { target: { value: 'Lee' } });
  fireEvent.change(field('g-dob'), { target: { value: '1975-06-01' } });
  fireEvent.change(field('g-country'), { target: { value: 'Australia' } });
  fireEvent.change(field('g-relationship'), { target: { value: relationship } });
  fireEvent.change(field('g-email'), { target: { value: email } });
}

function submitForm() {
  const form = field('email').closest('form');
  if (!form) throw new Error('Sign up form not found');
  fireEvent.submit(form);
}

describe('isUnder18', () => {
  it('returns false for an invalid date', () => {
    expect(isUnder18('not-a-date')).toBe(false);
  });

  it('returns false for an adult', () => {
    expect(isUnder18(ADULT_DOB)).toBe(false);
  });

  it('returns true for a child', () => {
    expect(isUnder18(isoDate(10))).toBe(true);
  });

  it('returns true when the 18th birthday has not happened yet', () => {
    expect(isUnder18(isoDate(18, 1))).toBe(true);
  });

  it('returns false on the 18th birthday', () => {
    expect(isUnder18(isoDate(18))).toBe(false);
  });
});

describe('SignUp', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders the heading and test taker fields', () => {
    renderSignUp();
    expect(
      screen.getByRole('heading', { name: /create your idp english test account/i })
    ).toBeInTheDocument();
    expect(field('first-name')).toBeInTheDocument();
    expect(field('last-name')).toBeInTheDocument();
    expect(field('email')).toHaveAttribute('type', 'email');
    expect(field('password')).toHaveAttribute('type', 'password');
    expect(field('dob')).toHaveAttribute('max');
    expect(screen.queryByText(/parent or guardian details/i)).not.toBeInTheDocument();
  });

  it('toggles password visibility', () => {
    renderSignUp();
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(field('password')).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(field('password')).toHaveAttribute('type', 'password');
  });

  it.each([
    ['Short1', 'Password must be at least 12 characters'],
    ['abcdefghijkl1', 'Password must contain at least 1 uppercase letter'],
    ['ABCDEFGHIJKL1', 'Password must contain at least 1 lowercase letter'],
    ['Abcdefghijklm', 'Password must contain at least 1 number'],
  ])('shows a live validation error for "%s"', (value, message) => {
    renderSignUp();
    fireEvent.change(field('password'), { target: { value } });
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it('clears the password error for a valid or empty password', () => {
    renderSignUp();
    fireEvent.change(field('password'), { target: { value: 'short' } });
    expect(screen.getByText('Password must be at least 12 characters')).toBeInTheDocument();
    fireEvent.change(field('password'), { target: { value: VALID_PASSWORD } });
    expect(screen.queryByText(/password must/i)).not.toBeInTheDocument();
    fireEvent.change(field('password'), { target: { value: 'short' } });
    fireEvent.change(field('password'), { target: { value: '' } });
    expect(screen.queryByText(/password must/i)).not.toBeInTheDocument();
  });

  it('requires a date of birth and clears the error once one is entered', () => {
    const onSubmit = jest.fn();
    renderSignUp(onSubmit);
    fireEvent.change(field('email'), { target: { value: 'agnes@example.com' } });
    submitForm();

    expect(screen.getByText('Enter your date of birth to continue.')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(field('dob'), { target: { value: ADULT_DOB } });
    expect(screen.queryByText('Enter your date of birth to continue.')).not.toBeInTheDocument();
  });

  it('does not submit when the password is invalid', () => {
    const onSubmit = jest.fn();
    renderSignUp(onSubmit);
    fillTestTaker({ password: 'weak' });
    submitForm();

    expect(screen.getByText('Password must be at least 12 characters')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows an error when no submit handler is configured', () => {
    renderSignUp();
    fillTestTaker();
    submitForm();
    expect(screen.getByText('Sign up handler not configured')).toBeInTheDocument();
  });

  it('submits adult credentials without guardian details and shows a loading state', async () => {
    let resolveSubmit: () => void = () => undefined;
    const onSubmit = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
    );
    renderSignUp(onSubmit);
    fillTestTaker();
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    submitForm();

    expect(await screen.findByRole('button', { name: 'Creating account...' })).toBeDisabled();
    expect(field('email')).toBeDisabled();
    expect(onSubmit).toHaveBeenCalledWith({
      email: 'agnes@example.com',
      password: VALID_PASSWORD,
      firstName: 'Agnes',
      lastName: 'Lee',
      dateOfBirth: ADULT_DOB,
      gender: '',
      termsVersion: '1.0',
      termsAccepted: true,
      guardian: undefined,
    });

    resolveSubmit();
    expect(await screen.findByRole('button', { name: /create my account/i })).toBeEnabled();
  });

  it('shows the error message when submission fails', async () => {
    renderSignUp(jest.fn().mockRejectedValue(new Error('An account with this email already exists')));
    fillTestTaker();
    submitForm();
    expect(
      await screen.findByText('An account with this email already exists')
    ).toBeInTheDocument();
  });

  it('shows a generic error when submission fails with a non-Error value', async () => {
    renderSignUp(jest.fn().mockRejectedValue('boom'));
    fillTestTaker();
    submitForm();
    expect(await screen.findByText('An unknown error occurred')).toBeInTheDocument();
  });

  it('navigates to sign in from the footer link', () => {
    renderSignUp();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(mockNavigate).toHaveBeenCalledWith('/signin');
  });

  describe('under 18 (guardian required)', () => {
    const MINOR_DOB = isoDate(15);

    it('shows the guardian section and relationship details only for "Other"', () => {
      renderSignUp();
      fillTestTaker({ dob: MINOR_DOB });

      expect(screen.getByRole('heading', { name: /parent or guardian details/i })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'United Kingdom' })).toBeInTheDocument();
      expect(document.getElementById('g-details')).toBeNull();

      fireEvent.change(field('g-relationship'), { target: { value: 'other' } });
      expect(field('g-details')).toBeInTheDocument();
    });

    it('rejects a guardian email that matches the test taker email', () => {
      const onSubmit = jest.fn();
      renderSignUp(onSubmit);
      fillTestTaker({ dob: MINOR_DOB, email: 'Agnes@Example.com' });
      fillGuardian('parent', ' agnes@example.com ');
      submitForm();

      expect(
        screen.getByText(
          "The parent or guardian's email must be different from the test taker's email."
        )
      ).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('submits guardian details with relationship details for "Other"', async () => {
      const onSubmit = jest.fn().mockResolvedValue(undefined);
      renderSignUp(onSubmit);
      fillTestTaker({ dob: MINOR_DOB });
      fillGuardian('other');
      fireEvent.change(field('g-details'), { target: { value: 'Aunt' } });
      const [guardianConsent, terms] = screen.getAllByRole('checkbox');
      fireEvent.click(guardianConsent);
      fireEvent.click(terms);
      submitForm();

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0]).toMatchObject({
        dateOfBirth: MINOR_DOB,
        termsAccepted: true,
        guardian: {
          firstName: 'Grace',
          lastName: 'Lee',
          dateOfBirth: '1975-06-01',
          country: 'Australia',
          relationship: 'other',
          relationshipDetails: 'Aunt',
          email: 'guardian@example.com',
          consentGiven: true,
        },
      });
    });

    it('omits relationship details when the relationship is not "Other"', async () => {
      const onSubmit = jest.fn().mockResolvedValue(undefined);
      renderSignUp(onSubmit);
      fillTestTaker({ dob: MINOR_DOB });
      fillGuardian('legal-guardian');
      submitForm();

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].guardian).toMatchObject({
        relationship: 'legal-guardian',
        relationshipDetails: undefined,
        consentGiven: false,
      });
    });
  });
});
