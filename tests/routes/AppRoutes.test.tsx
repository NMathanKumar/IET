import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '@routes/AppRoutes';
import {
  signIn as authSignIn,
  getCurrentUser,
  signUp as authSignUp,
  confirmSignUp as authConfirmSignUp,
  getAuthSession,
  signOut as authSignOut,
} from '@services/auth';
import { EnrolmentService } from '@services';
import { ApiError } from '@services/apiClient';
import {
  setPendingProfile,
  getPendingProfile,
  clearPendingProfile,
  type PendingProfileData,
} from '@utils/pendingProfileStorage';
import { UNDER_MINIMUM_AGE_CODE } from '@utils/ageEligibility';

type Handler = (...args: never[]) => Promise<void>;

// Auth screens are replaced with stubs that expose the onSubmit handler AppRoutes passes in,
// so these tests exercise AppRoutes' own sign-in / sign-up / confirm logic.
const mockHandlers: { signIn?: Handler; signUp?: Handler; confirm?: Handler } = {};
const mockNavigate = jest.fn();
const mockSetAuthenticatedUser = jest.fn();
const mockRefreshProfile = jest.fn();

jest.mock('react-router-dom', () => {
  const actual = jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

jest.mock('@components/auth/SignIn', () => ({
  SignIn: ({ onSubmit }: { onSubmit: Handler }) => {
    mockHandlers.signIn = onSubmit;
    return <div data-testid="signin-screen" />;
  },
}));

jest.mock('@components/auth/SignUp', () => ({
  SignUp: ({ onSubmit }: { onSubmit: Handler }) => {
    mockHandlers.signUp = onSubmit;
    return <div data-testid="signup-screen" />;
  },
}));

jest.mock('@components/auth/ConfirmSignUp', () => ({
  ConfirmSignUp: ({ onSubmit }: { onSubmit: Handler }) => {
    mockHandlers.confirm = onSubmit;
    return <div data-testid="confirm-screen" />;
  },
}));

jest.mock('@services/auth', () => ({
  signIn: jest.fn(),
  getCurrentUser: jest.fn(),
  signUp: jest.fn(),
  confirmSignUp: jest.fn(),
  getAuthSession: jest.fn(),
  signOut: jest.fn(),
  resetPassword: jest.fn(),
  confirmResetPassword: jest.fn(),
}));

jest.mock('@services', () => ({
  EnrolmentService: {
    createTestTaker: jest.fn(),
  },
}));

jest.mock('@hooks/useAuth', () => ({
  useAuth: () => ({ setAuthenticatedUser: mockSetAuthenticatedUser }),
}));

jest.mock('@context/UserProfileContext', () => ({
  useUserProfileContext: () => ({ refreshProfile: mockRefreshProfile }),
}));

jest.mock('@utils/pendingProfileStorage', () => ({
  setPendingProfile: jest.fn(),
  getPendingProfile: jest.fn(),
  clearPendingProfile: jest.fn(),
}));

const mockedSignIn = jest.mocked(authSignIn);
const mockedGetCurrentUser = jest.mocked(getCurrentUser);
const mockedSignUp = jest.mocked(authSignUp);
const mockedConfirmSignUp = jest.mocked(authConfirmSignUp);
const mockedGetAuthSession = jest.mocked(getAuthSession);
const mockedSignOut = jest.mocked(authSignOut);
const mockedCreateTestTaker = jest.mocked(EnrolmentService.createTestTaker);
const mockedSetPendingProfile = jest.mocked(setPendingProfile);
const mockedGetPendingProfile = jest.mocked(getPendingProfile);
const mockedClearPendingProfile = jest.mocked(clearPendingProfile);

const CREDENTIALS = { email: 'agnes@example.com', password: 'ValidPassword1' };
const USER = { username: 'agnes-sub', userId: 'agnes-sub' } as Awaited<
  ReturnType<typeof getCurrentUser>
>;
const VALID_SESSION = { tokens: { accessToken: 'token' } } as unknown as Awaited<
  ReturnType<typeof getAuthSession>
>;

const PENDING: PendingProfileData = {
  firstName: 'Agnes',
  lastName: 'Lee',
  dateOfBirth: '1990-01-15',
  gender: '',
  termsAccepted: true,
  termsVersion: '1.0',
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>
  );
}

function handler(name: keyof typeof mockHandlers): (...args: unknown[]) => Promise<void> {
  const fn = mockHandlers[name];
  if (!fn) throw new Error(`${name} handler was not captured`);
  return fn as unknown as (...args: unknown[]) => Promise<void>;
}

/** Runs a captured handler inside act() and returns its rejection, if any. */
async function run(name: keyof typeof mockHandlers, ...args: unknown[]): Promise<Error | null> {
  let failure: Error | null = null;
  await act(async () => {
    try {
      await handler(name)(...args);
    } catch (err) {
      failure = err as Error;
    }
  });
  return failure;
}

describe('AppRoutes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHandlers.signIn = mockHandlers.signUp = mockHandlers.confirm = undefined;
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockedGetPendingProfile.mockReturnValue(null);
    mockedSignOut.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('public routes', () => {
    it('redirects / to the sign-in screen', () => {
      renderAt('/');
      expect(screen.getByTestId('signin-screen')).toBeInTheDocument();
    });

    it.each([
      ['/signin', 'signin-screen'],
      ['/signup', 'signup-screen'],
      ['/confirm-signup', 'confirm-screen'],
    ])('renders %s', (path, testId) => {
      renderAt(path);
      expect(screen.getByTestId(testId)).toBeInTheDocument();
    });

    it('renders the forgot password page', () => {
      renderAt('/forget-password');
      expect(screen.getByRole('heading', { name: /reset your password/i })).toBeInTheDocument();
    });
  });

  describe('sign-in handler', () => {
    beforeEach(() => {
      renderAt('/signin');
      mockedSignIn.mockResolvedValue(undefined);
      mockedGetCurrentUser.mockResolvedValue(USER);
      mockedGetAuthSession.mockResolvedValue(VALID_SESSION);
    });

    it('authenticates, updates auth state and navigates to the dashboard', async () => {
      expect(await run('signIn', CREDENTIALS)).toBeNull();

      expect(mockedSignIn).toHaveBeenCalledWith(CREDENTIALS);
      expect(mockSetAuthenticatedUser).toHaveBeenCalledWith(USER);
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
      expect(mockedCreateTestTaker).not.toHaveBeenCalled();
    });

    it('fails when the user is unavailable after authentication', async () => {
      mockedGetCurrentUser.mockResolvedValue(null);

      const error = await run('signIn', CREDENTIALS);

      expect(error?.message).toBe('User authenticated but user data is unavailable');
      expect(mockSetAuthenticatedUser).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('rethrows the sign-in error message', async () => {
      mockedSignIn.mockRejectedValue(new Error('Email or password is incorrect.'));

      const error = await run('signIn', CREDENTIALS);

      expect(error?.message).toBe('Email or password is incorrect.');
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('uses a generic message for non-Error failures', async () => {
      mockedSignIn.mockRejectedValue('boom');
      expect((await run('signIn', CREDENTIALS))?.message).toBe('Authentication failed');
    });

    it('creates the pending profile with defaults, clears it and refreshes the profile', async () => {
      mockedGetPendingProfile.mockReturnValue(PENDING);
      mockedCreateTestTaker.mockResolvedValue(null);

      expect(await run('signIn', CREDENTIALS)).toBeNull();

      expect(mockedCreateTestTaker).toHaveBeenCalledWith({
        givenName: 'Agnes',
        familyName: 'Lee',
        dateOfBirth: '1990-01-15',
        gender: 'PREFER_NOT_TO_SAY',
        termsAccepted: true,
        termsVersion: '1.0',
        guardian: undefined,
      });
      expect(mockedClearPendingProfile).toHaveBeenCalledTimes(1);
      expect(mockRefreshProfile).toHaveBeenCalledTimes(1);
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
    });

    it('maps guardian details and keeps the selected gender', async () => {
      mockedGetPendingProfile.mockReturnValue({
        ...PENDING,
        gender: 'FEMALE',
        guardian: {
          firstName: 'Grace',
          lastName: 'Lee',
          dateOfBirth: '1975-06-01',
          email: 'guardian@example.com',
          relationship: 'parent',
          termsAccepted: true,
        },
      });
      mockedCreateTestTaker.mockResolvedValue(null);

      await run('signIn', CREDENTIALS);

      expect(mockedCreateTestTaker).toHaveBeenCalledWith(
        expect.objectContaining({
          gender: 'FEMALE',
          guardian: {
            name: 'Grace Lee',
            dateOfBirth: '1975-06-01',
            email: 'guardian@example.com',
            relationship: 'parent',
            termsAccepted: true,
            termsVersion: '1.0',
          },
        })
      );
    });

    it('skips profile creation when the session cannot be read', async () => {
      mockedGetPendingProfile.mockReturnValue(PENDING);
      mockedGetAuthSession.mockRejectedValue(new Error('no session'));

      expect(await run('signIn', CREDENTIALS)).toBeNull();

      expect(mockedCreateTestTaker).not.toHaveBeenCalled();
      expect(mockedClearPendingProfile).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
    });

    it('skips profile creation when there is no access token', async () => {
      mockedGetPendingProfile.mockReturnValue(PENDING);
      mockedGetAuthSession.mockResolvedValue({ tokens: undefined } as unknown as Awaited<
        ReturnType<typeof getAuthSession>
      >);

      await run('signIn', CREDENTIALS);

      expect(mockedCreateTestTaker).not.toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
    });

    it('clears pending profile, resets auth, and halts navigation on UNDER_MINIMUM_AGE', async () => {
      mockedGetPendingProfile.mockReturnValue(PENDING);
      mockedCreateTestTaker.mockRejectedValue(
        new ApiError(422, 'Unprocessable Entity', 'Under minimum age', {
          code: UNDER_MINIMUM_AGE_CODE,
        })
      );

      const error = await run('signIn', CREDENTIALS);

      expect(error?.message).toBe(
        'You must be at least 18 years old to create an account and take the IDP English Test.'
      );
      expect(mockedClearPendingProfile).toHaveBeenCalledTimes(1);
      expect(mockSetAuthenticatedUser).toHaveBeenLastCalledWith(null);
      expect(mockedSignOut).toHaveBeenCalledTimes(1);
      expect(mockRefreshProfile).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('keeps pending profile, resets auth, and halts navigation on other profile creation failures', async () => {
      mockedGetPendingProfile.mockReturnValue(PENDING);
      mockedCreateTestTaker.mockRejectedValue(
        new ApiError(500, 'Internal Server Error', 'Database unavailable')
      );

      const error = await run('signIn', CREDENTIALS);

      expect(error?.message).toBe(
        'We could not complete your profile setup. Please try signing in again.'
      );
      expect(mockedClearPendingProfile).not.toHaveBeenCalled();
      expect(mockSetAuthenticatedUser).toHaveBeenLastCalledWith(null);
      expect(mockedSignOut).toHaveBeenCalledTimes(1);
      expect(mockRefreshProfile).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('sign-up handler', () => {
    const SIGN_UP = {
      ...CREDENTIALS,
      firstName: 'Agnes',
      lastName: 'Lee',
      dateOfBirth: '1990-01-15',
      gender: '',
      termsAccepted: true,
      termsVersion: '1.0',
    };

    beforeEach(() => {
      renderAt('/signup');
    });

    it('stores the profile without the password, signs up and goes to confirmation', async () => {
      mockedSignUp.mockResolvedValue(undefined as never);

      expect(await run('signUp', SIGN_UP)).toBeNull();

      expect(mockedSetPendingProfile).toHaveBeenCalledWith({
        firstName: 'Agnes',
        lastName: 'Lee',
        dateOfBirth: '1990-01-15',
        gender: '',
        termsAccepted: true,
        termsVersion: '1.0',
        guardian: undefined,
      });
      expect(JSON.stringify(mockedSetPendingProfile.mock.calls[0][0])).not.toContain(
        CREDENTIALS.password
      );
      expect(mockedSignUp).toHaveBeenCalledWith(SIGN_UP);
      expect(mockNavigate).toHaveBeenCalledWith('/confirm-signup', {
        replace: true,
        state: { email: CREDENTIALS.email },
      });
    });

    it('stores guardian details with consent as terms acceptance for under-18 sign-up', async () => {
      mockedSignUp.mockResolvedValue(undefined as never);
      const underAgeDob = new Date();
      underAgeDob.setFullYear(underAgeDob.getFullYear() - 17);
      const dob = `${underAgeDob.getFullYear()}-${String(underAgeDob.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(underAgeDob.getDate()).padStart(2, '0')}`;

      await run('signUp', {
        ...SIGN_UP,
        dateOfBirth: dob,
        guardian: {
          firstName: 'Grace',
          lastName: 'Lee',
          dateOfBirth: '1975-06-01',
          country: 'Australia',
          email: 'guardian@example.com',
          relationship: 'parent',
          consentGiven: true,
        },
      });

      expect(mockedSetPendingProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          dateOfBirth: dob,
          guardian: {
            firstName: 'Grace',
            lastName: 'Lee',
            dateOfBirth: '1975-06-01',
            email: 'guardian@example.com',
            relationship: 'parent',
            termsAccepted: true,
          },
        })
      );
    });

    it('rejects sign-up when guardian dateOfBirth is invalid before storing profile or calling Cognito', async () => {
      const underAgeDob = new Date();
      underAgeDob.setFullYear(underAgeDob.getFullYear() - 17);
      const dob = `${underAgeDob.getFullYear()}-${String(underAgeDob.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(underAgeDob.getDate()).padStart(2, '0')}`;

      const error = await run('signUp', {
        ...SIGN_UP,
        dateOfBirth: dob,
        guardian: {
          firstName: 'Grace',
          lastName: 'Lee',
          dateOfBirth: '',
          country: 'Australia',
          email: 'guardian@example.com',
          relationship: 'parent',
          consentGiven: true,
        },
      });

      expect(error?.message).toBe('Enter the parent or guardian date of birth to continue.');
      expect(mockedSetPendingProfile).not.toHaveBeenCalled();
      expect(mockedSignUp).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('rejects under-minimum-age sign-up without guardian details before storing profile or calling Cognito', async () => {
      const underAgeDob = new Date();
      underAgeDob.setFullYear(underAgeDob.getFullYear() - 17);
      const dob = `${underAgeDob.getFullYear()}-${String(underAgeDob.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(underAgeDob.getDate()).padStart(2, '0')}`;

      const error = await run('signUp', {
        ...SIGN_UP,
        dateOfBirth: dob,
      });

      expect(error?.message).toBe(
        'You must be at least 18 years old to create an account and take the IDP English Test.'
      );
      expect(mockedSetPendingProfile).not.toHaveBeenCalled();
      expect(mockedSignUp).not.toHaveBeenCalled();
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('surfaces a clear message if sign-up throws UNDER_MINIMUM_AGE', async () => {
      mockedSignUp.mockRejectedValue(
        new ApiError(422, 'Unprocessable Entity', 'Raw error', { code: UNDER_MINIMUM_AGE_CODE })
      );

      const error = await run('signUp', SIGN_UP);

      expect(error?.message).toBe(
        'You must be at least 18 years old to create an account and take the IDP English Test.'
      );
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('rethrows the sign-up error and does not navigate', async () => {
      mockedSignUp.mockRejectedValue(new Error('An account with this email already exists.'));

      const error = await run('signUp', SIGN_UP);

      expect(error?.message).toBe('An account with this email already exists.');
      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('uses a generic message for non-Error failures', async () => {
      mockedSignUp.mockRejectedValue('boom');
      expect((await run('signUp', SIGN_UP))?.message).toBe('Account creation failed');
    });
  });

  describe('confirm sign-up handler', () => {
    beforeEach(() => {
      renderAt('/confirm-signup');
    });

    it('confirms the email with the code', async () => {
      mockedConfirmSignUp.mockResolvedValue(undefined as never);

      expect(await run('confirm', CREDENTIALS.email, '123456')).toBeNull();
      expect(mockedConfirmSignUp).toHaveBeenCalledWith(CREDENTIALS.email, '123456');
    });

    it('rethrows the confirmation error', async () => {
      mockedConfirmSignUp.mockRejectedValue(new Error('Invalid verification code.'));
      expect((await run('confirm', CREDENTIALS.email, '000000'))?.message).toBe(
        'Invalid verification code.'
      );
    });

    it('uses a generic message for non-Error failures', async () => {
      mockedConfirmSignUp.mockRejectedValue('boom');
      expect((await run('confirm', CREDENTIALS.email, '000000'))?.message).toBe(
        'Email confirmation failed'
      );
    });
  });
});
