import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SignUp, isUnder18, type SignUpCredentials } from '@components/auth/SignUp/SignUp';
import { ApiError } from '@services/apiClient';
import { UNDER_MINIMUM_AGE_CODE } from '@utils/ageEligibility';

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

function fillGuardian(
  relationship = 'parent',
  email = 'guardian@example.com',
  guardianDob = '1975-06-01'
) {
  fireEvent.change(field('g-first-name'), { target: { value: 'Grace' } });
  fireEvent.change(field('g-last-name'), { target: { value: 'Lee' } });
  fireEvent.change(field('g-dob'), { target: { value: guardianDob } });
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

  it('renders the heading and test taker fields without an age notice or error state by default', () => {
    renderSignUp();
    expect(
      screen.getByRole('heading', { name: /create your idp english test account/i })
    ).toBeInTheDocument();

    expect(screen.queryByText(/18\+ requirement:/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/test takers must be at least 18 years old to register independently/i)
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(field('dob')).not.toHaveAttribute('aria-invalid');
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

  it('requires a date of birth and clears the error once an eligible date is entered', () => {
    const onSubmit = jest.fn();
    renderSignUp(onSubmit);
    fireEvent.change(field('email'), { target: { value: 'agnes@example.com' } });
    submitForm();

    expect(screen.getByText('Enter your date of birth to continue.')).toBeInTheDocument();
    expect(field('dob')).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(field('dob'), { target: { value: ADULT_DOB } });
    expect(screen.queryByText('Enter your date of birth to continue.')).not.toBeInTheDocument();
    expect(field('dob')).not.toHaveAttribute('aria-invalid');
  });

  it('rejects invalid and future dates of birth appropriately', () => {
    const onSubmit = jest.fn();
    renderSignUp(onSubmit);

    fillTestTaker({ dob: isoDate(0, 1) });
    expect(screen.getByText('Enter a valid date of birth.')).toBeInTheDocument();
    expect(field('dob')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/parent or guardian details/i)).not.toBeInTheDocument();
    submitForm();
    expect(onSubmit).not.toHaveBeenCalled();

    // Native date inputs sanitize impossible calendar dates (e.g., Feb 29 on a non-leap year) to empty.
    fillTestTaker({ dob: '2025-02-29' });
    submitForm();
    expect(screen.getByText('Enter your date of birth to continue.')).toBeInTheDocument();
    expect(field('dob')).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('allows age 20 registration with no age error and no guardian fields', async () => {
    let resolveSubmit: () => void = () => undefined;
    const onSubmit = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
    );
    const age20Dob = isoDate(20);
    renderSignUp(onSubmit);
    fillTestTaker({ dob: age20Dob });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/parent or guardian details/i)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/parent or guardian details are required below/i)
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox'));
    submitForm();

    expect(await screen.findByRole('button', { name: 'Creating account...' })).toBeDisabled();
    expect(field('email')).toBeDisabled();
    expect(onSubmit).toHaveBeenCalledWith({
      email: 'agnes@example.com',
      password: VALID_PASSWORD,
      firstName: 'Agnes',
      lastName: 'Lee',
      dateOfBirth: age20Dob,
      gender: '',
      termsVersion: '1.0',
      termsAccepted: true,
      guardian: undefined,
    });

    resolveSubmit();
    expect(await screen.findByRole('button', { name: /create my account/i })).toBeEnabled();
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

  it('shows the error message when submission fails', async () => {
    renderSignUp(jest.fn().mockRejectedValue(new Error('An account with this email already exists')));
    fillTestTaker();
    submitForm();
    expect(
      await screen.findByText('An account with this email already exists')
    ).toBeInTheDocument();
  });

  it('shows a clear minimum-age message when submission returns UNDER_MINIMUM_AGE', async () => {
    const apiErr = new ApiError(422, 'Unprocessable Entity', 'User under min age', {
      code: UNDER_MINIMUM_AGE_CODE,
    });
    renderSignUp(jest.fn().mockRejectedValue(apiErr));
    fillTestTaker();
    submitForm();
    expect(
      await screen.findByText(
        'You must be at least 18 years old to create an account and take the IDP English Test.'
      )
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
    const AGE_17_DOB = isoDate(17);

    it('shows the underage message and guardian fields with Date of birth between Last name and Country of residence, and removes them when changed to 18+', () => {
      renderSignUp();
      fillTestTaker({ dob: AGE_17_DOB });

      expect(
        screen.getByText(/you must be at least 18 years old to register independently/i)
      ).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /parent or guardian details/i })).toBeInTheDocument();

      const gLastName = field('g-last-name');
      const gDob = field('g-dob');
      const gCountry = field('g-country');
      expect(screen.getByLabelText(/first name/i, { selector: '#g-first-name' })).toBeInTheDocument();
      expect(gLastName).toBeInTheDocument();
      expect(gDob).toBeInTheDocument();
      expect(gDob).toHaveAttribute('type', 'date');
      expect(gDob).toHaveAttribute('max');
      expect(gCountry).toBeInTheDocument();
      expect(
        gLastName.compareDocumentPosition(gDob) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(
        gDob.compareDocumentPosition(gCountry) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();

      expect(screen.getByLabelText(/relationship to test taker/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/email address of parent or guardian/i)).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'United Kingdom' })).toBeInTheDocument();
      expect(document.getElementById('g-details')).toBeNull();
      expect(screen.getAllByRole('checkbox')).toHaveLength(1);

      fireEvent.change(field('g-relationship'), { target: { value: 'other' } });
      expect(field('g-details')).toBeInTheDocument();

      fireEvent.change(field('dob'), { target: { value: isoDate(18) } });
      expect(screen.queryByText(/parent or guardian details/i)).not.toBeInTheDocument();
      expect(
        screen.queryByText(/you must be at least 18 years old to register independently/i)
      ).not.toBeInTheDocument();
    });

    it('shows guardian validation and blocks submission when age 17 is submitted without guardian details', () => {
      const onSubmit = jest.fn();
      renderSignUp(onSubmit);
      fillTestTaker({ dob: AGE_17_DOB });
      submitForm();

      expect(
        screen.getByText('Please complete all required parent or guardian details to continue.')
      ).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('requires guardian consent when age 17 guardian fields are filled without consent', () => {
      const onSubmit = jest.fn();
      renderSignUp(onSubmit);
      fillTestTaker({ dob: AGE_17_DOB });
      fillGuardian('legal-guardian');
      submitForm();

      expect(
        screen.getByText('Parent or guardian consent is required for test takers under 18.')
      ).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('rejects a guardian who is under 18 or has a future DOB', () => {
      const onSubmit = jest.fn();
      renderSignUp(onSubmit);
      fillTestTaker({ dob: AGE_17_DOB });
      fillGuardian('parent', 'guardian@example.com', isoDate(17));
      expect(
        screen.getByText('The parent or guardian must be at least 18 years old.')
      ).toBeInTheDocument();
      expect(field('g-dob')).toHaveAttribute('aria-invalid', 'true');

      fireEvent.click(screen.getByRole('checkbox'));
      submitForm();
      expect(onSubmit).not.toHaveBeenCalled();

      fireEvent.change(field('g-dob'), { target: { value: isoDate(0, 1) } });
      expect(
        screen.getByText('Please enter a valid date of birth for the parent or guardian.')
      ).toBeInTheDocument();
      submitForm();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('rejects a guardian email that matches the test taker email', () => {
      const onSubmit = jest.fn();
      renderSignUp(onSubmit);
      fillTestTaker({ dob: AGE_17_DOB, email: 'Agnes@Example.com' });
      fillGuardian('parent', ' agnes@example.com ');
      fireEvent.click(screen.getByRole('checkbox'));
      submitForm();

      expect(
        screen.getByText(
          "The parent or guardian's email must be different from the test taker's email."
        )
      ).toBeInTheDocument();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('submits age 17 with valid guardian details including dateOfBirth and relationship details for "Other"', async () => {
      const onSubmit = jest.fn().mockResolvedValue(undefined);
      renderSignUp(onSubmit);
      fillTestTaker({ dob: AGE_17_DOB });
      fillGuardian('other');
      fireEvent.change(field('g-details'), { target: { value: 'Aunt' } });
      fireEvent.click(screen.getByRole('checkbox'));
      submitForm();

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0]).toMatchObject({
        dateOfBirth: AGE_17_DOB,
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
      fillTestTaker({ dob: AGE_17_DOB });
      fillGuardian('legal-guardian');
      fireEvent.click(screen.getByRole('checkbox'));
      submitForm();

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
      expect(onSubmit.mock.calls[0][0].guardian).toMatchObject({
        relationship: 'legal-guardian',
        relationshipDetails: undefined,
        consentGiven: true,
      });
    });
  });
});
