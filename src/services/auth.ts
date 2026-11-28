/**
 * Authentication Service
 * Direct Amplify v6 SDK authentication using USER_SRP_AUTH flow
 */

import {
  signIn as amplifySignIn,
  signUp as amplifySignUp,
  confirmSignUp as amplifyConfirmSignUp,
  resendSignUpCode as amplifyResendSignUpCode,
  resetPassword as amplifyResetPassword,
  confirmResetPassword as amplifyConfirmResetPassword,
  updatePassword as amplifyUpdatePassword,
  signOut as amplifySignOut,
  getCurrentUser as amplifyGetCurrentUser,
  fetchAuthSession,
} from 'aws-amplify/auth';
import {
  MIN_TEST_TAKER_AGE_YEARS,
  validateGuardianDateOfBirth,
  validateTestTakerDateOfBirth,
} from '@utils/ageEligibility';

export interface SignInCredentials {
  email: string;
  password: string;
}

export interface SignUpCredentials {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  guardian?: {
    firstName: string;
    lastName: string;
    dateOfBirth: string;
    email: string;
    relationship: string;
    consentGiven: boolean;
  };
}

export interface SignInResponse {
  success: boolean;
  message?: string;
}

/**
 * Sign in a user with email and password using USER_SRP_AUTH
 *
 * This function performs direct SDK authentication without any Cognito Hosted UI redirect.
 * The password is securely transmitted using Secure Remote Password (SRP) protocol.
 *
 * @param credentials - Email and password provided by the user
 * @throws Error if authentication fails
 */
export async function signIn(credentials: SignInCredentials): Promise<void> {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] signIn: Attempting direct SDK authentication...`);
  console.log(`[${timestamp}] signIn: Email: ${credentials.email}`);

  try {
    // USER_SRP_AUTH only: the password is never sent to Cognito, only an SRP proof.
    // Amplify v6 reads `authFlowType`; there is deliberately no USER_PASSWORD_AUTH fallback,
    // which would send the plaintext password and double failed attempts toward lockout.
    const result = await amplifySignIn({
      username: credentials.email,
      password: credentials.password,
      options: {
        authFlowType: 'USER_SRP_AUTH',
      },
    });

    console.log(`[${timestamp}] ✅ signIn: User authenticated successfully with USER_SRP_AUTH`);
    console.log(`[${timestamp}] signIn: SignIn result:`, result);
  } catch (error) {
    console.error('❌ signIn: Direct auth failed with error:');
    console.error('Error object:', error);

    // Log detailed error information
    if (error instanceof Error) {
      console.error('Error name:', error.name);
      console.error('Error message:', error.message);
      console.error('Full error:', JSON.stringify(error, Object.getOwnPropertyNames(error)));
    }

    // Translate Cognito errors to user-friendly messages
    if (error instanceof Error) {
      const message = error.message;

      if (message.includes('UserAlreadyAuthenticated')) {
        throw new Error(
          'You are already signed in. Please sign out first if you want to sign in with a different account.'
        );
      }
      if (message.includes('UserNotConfirmedException')) {
        throw new Error('Please confirm your email address before signing in.');
      }
      if (message.includes('NotAuthorizedException')) {
        throw new Error('Email or password is incorrect.');
      }
      if (message.includes('UserNotFoundException')) {
        throw new Error('No account found with this email address.');
      }
      if (message.includes('Password')) {
        throw new Error('Password does not meet the required criteria.');
      }
      if (message.includes('NetworkError') || message.includes('Network')) {
        throw new Error('Network error. Please check your connection and try again.');
      }
    }

    throw new Error('Authentication failed. Please check your email and password and try again.');
  }
}

/**
 * Sign up a user with email and password
 * Sends a confirmation code to the email address
 *
 * Validates DOB and requires guardian details when below MIN_TEST_TAKER_AGE_YEARS
 * before creating a Cognito account. Date of birth is persisted via POST /test-takers/v1/me after sign-in.
 *
 * @param credentials - Email, password, name, date of birth, and optional guardian information
 * @throws Error if sign-up fails or DOB is invalid/ineligible without guardian details
 */
export async function signUp(credentials: SignUpCredentials): Promise<void> {
  const dobError = validateTestTakerDateOfBirth(
    credentials.dateOfBirth,
    MIN_TEST_TAKER_AGE_YEARS,
    new Date(),
    Boolean(credentials.guardian)
  );
  if (dobError) {
    throw new Error(dobError);
  }

  if (credentials.guardian) {
    const guardianDobError = validateGuardianDateOfBirth(credentials.guardian.dateOfBirth);
    if (guardianDobError) {
      throw new Error(guardianDobError);
    }
  }

  try {
    console.log('signUp: Creating user account...');

    // Standard attributes only — custom:date_of_birth is not included because
    // it may not be configured in the Cognito User Pool or may require additional setup
    await amplifySignUp({
      username: credentials.email,
      password: credentials.password,
      options: {
        userAttributes: {
          email: credentials.email,
          given_name: credentials.firstName,
          family_name: credentials.lastName,
          // Date of birth is validated client-side and persisted via POST /test-takers/v1/me
        },
      },
    });

    console.log('✅ signUp: Account created. Confirmation code sent to email.');
    // Confirmation happens via confirmSignUp()
  } catch (error) {
    console.error('❌ signUp: Sign-up failed:', error);

    // Translate Cognito errors to user-friendly messages
    if (error instanceof Error) {
      const message = error.message;

      if (message.includes('UsernameExistsException') || message.includes('already exists')) {
        throw new Error('An account with this email address already exists.');
      }
      if (message.includes('InvalidPasswordException')) {
        throw new Error(
          'Password must be at least 12 characters with 1 uppercase, 1 lowercase, and 1 number (e.g., Password123!!).'
        );
      }
      if (message.includes('InvalidParameterException') || message.includes('Invalid')) {
        throw new Error('Invalid input. Please check your details and try again.');
      }
    }

    throw new Error('Account creation failed. Please try again.');
  }
}

/**
 * Confirm user sign-up with confirmation code sent to email
 *
 * @param email - User's email address
 * @param confirmationCode - Code received in email
 * @throws Error if confirmation fails
 */
export async function confirmSignUp(email: string, confirmationCode: string): Promise<void> {
  try {
    console.log('confirmSignUp: Confirming email address...');

    await amplifyConfirmSignUp({
      username: email,
      confirmationCode,
    });

    console.log('✅ confirmSignUp: Email confirmed. Account is now active.');
  } catch (error) {
    console.error('❌ confirmSignUp: Confirmation failed:', error);

    if (error instanceof Error) {
      const message = error.message;

      if (message.includes('ExpiredCodeException') || message.includes('expired')) {
        throw new Error('Confirmation code has expired. Please request a new one.');
      }
      if (message.includes('CodeMismatchException') || message.includes('Mismatch')) {
        throw new Error('Confirmation code is incorrect.');
      }
      if (message.includes('LimitExceededException') || message.includes('Attempt limit')) {
        throw new Error('Too many failed attempts. Please request a new confirmation code.');
      }
    }

    throw new Error('Email confirmation failed. Please check the code and try again.');
  }
}

/**
 * Resend the sign-up confirmation code to the user's email
 *
 * @param email - User's email address (Cognito username)
 * @throws Error if the code could not be resent
 */
export async function resendSignUpCode(email: string): Promise<void> {
  try {
    console.log('resendSignUpCode: Requesting a new confirmation code...');
    await amplifyResendSignUpCode({ username: email });
    console.log('✅ resendSignUpCode: New confirmation code sent.');
  } catch (error) {
    console.error('❌ resendSignUpCode: Failed to resend code:', error);

    if (error instanceof Error) {
      const message = error.message;
      if (message.includes('LimitExceededException') || message.includes('Attempt limit')) {
        throw new Error('Too many requests. Please wait a few minutes and try again.');
      }
      if (message.includes('UserNotFoundException')) {
        throw new Error('We could not find an account for this email. Please sign up again.');
      }
    }

    throw new Error('Could not resend the code. Please try again.');
  }
}

/**
 * Sign out the current user
 * Clears all tokens and ends the session
 */
export async function signOut(): Promise<void> {
  try {
    console.log('signOut: Signing out...');
    await amplifySignOut();
    console.log('✅ signOut: User signed out successfully.');
  } catch (error) {
    console.error('❌ signOut: Sign-out error:', error);
    throw error;
  }
}

/**
 * Check if the user is authenticated
 * Returns true if there is a valid Cognito session
 */
export async function isAuthenticated(): Promise<boolean> {
  try {
    await amplifyGetCurrentUser();
    return true;
  } catch (error) {
    return false;
  }
}

/**
 * Get the current authenticated user
 * Returns the user object if authenticated, throws error otherwise
 */
export async function getCurrentUser() {
  try {
    return await amplifyGetCurrentUser();
  } catch (error) {
    console.error('getCurrentUser error:', error);
    return null;
  }
}

/**
 * Fetch the current auth session
 * Returns session object with access token if authenticated
 * Used to verify that user has a valid access token for API calls
 */
export async function getAuthSession() {
  try {
    return await fetchAuthSession();
  } catch (error) {
    console.error('getAuthSession error:', error);
    return null;
  }
}

/**
 * Request a password reset code for a user
 * Sends a reset code to the user's registered email
 *
 * @param email - User's email address (Cognito username)
 * @throws Error if the reset request fails
 */
export async function resetPassword(email: string): Promise<void> {
  try {
    console.log('resetPassword: Requesting password reset code...');
    await amplifyResetPassword({ username: email });
    console.log('✅ resetPassword: Reset code sent to email.');
  } catch (error) {
    console.error('❌ resetPassword: Reset request failed:', error);

    if (error instanceof Error) {
      const message = error.message;

      // Security: Do not expose whether email exists (prevent enumeration)
      if (message.includes('UserNotFoundException')) {
        throw new Error('We sent a 6-digit code to your email address.');
      }
      if (message.includes('LimitExceededException') || message.includes('Attempt limit')) {
        throw new Error('Too many requests. Please wait a few minutes and try again.');
      }
      if (message.includes('InvalidParameterException')) {
        throw new Error('Invalid email address. Please check and try again.');
      }
      if (message.includes('NetworkError') || message.includes('Network')) {
        throw new Error('Network error. Please check your connection and try again.');
      }
    }

    throw new Error('Unable to send code. Please check your email and try again.');
  }
}

/**
 * Confirm password reset with verification code
 * Completes the password reset process with the code received via email
 *
 * @param email - User's email address (Cognito username)
 * @param confirmationCode - Verification code from email
 * @param newPassword - New password for the account
 * @throws Error if confirmation fails
 */
export async function confirmResetPassword(
  email: string,
  confirmationCode: string,
  newPassword: string
): Promise<void> {
  try {
    console.log('confirmResetPassword: Confirming password reset...');
    await amplifyConfirmResetPassword({
      username: email,
      confirmationCode,
      newPassword,
    });
    console.log('✅ confirmResetPassword: Password reset successfully.');
  } catch (error) {
    console.error('❌ confirmResetPassword: Password reset confirmation failed:', error);

    if (error instanceof Error) {
      const message = error.message;

      if (message.includes('ExpiredCodeException') || message.includes('expired')) {
        throw new Error('Reset code has expired. Please request a new one.');
      }
      if (message.includes('CodeMismatchException') || message.includes('Mismatch')) {
        throw new Error('Invalid code. Please check and try again.');
      }
      if (message.includes('LimitExceededException') || message.includes('Attempt limit')) {
        throw new Error('Too many failed attempts. Please wait a few minutes and try again.');
      }
      if (message.includes('InvalidPasswordException')) {
        throw new Error(
          'Password must be at least 12 characters with 1 uppercase, 1 lowercase, and 1 number.'
        );
      }
      if (message.includes('NetworkError') || message.includes('Network')) {
        throw new Error('Network error. Please check your connection and try again.');
      }
    }

    throw new Error('Invalid code or password reset failed. Please try again.');
  }
}

/**
 * Change the authenticated user's password via Cognito
 *
 * @param oldPassword - The user's current password
 * @param newPassword - The desired new password
 * @throws Error with a user-friendly message on failure
 */
export async function changePassword(oldPassword: string, newPassword: string): Promise<void> {
  try {
    console.log('changePassword: Updating password...');
    await amplifyUpdatePassword({ oldPassword, newPassword });
    console.log('✅ changePassword: Password updated successfully.');
  } catch (error) {
    console.error('❌ changePassword: Password change failed:', error);

    if (error instanceof Error) {
      const message = error.message;

      if (message.includes('NotAuthorizedException') || message.includes('Incorrect username or password')) {
        throw new Error('Current password is incorrect.');
      }
      if (message.includes('InvalidPasswordException') || message.includes('Password does not conform')) {
        throw new Error(
          'Password must be at least 12 characters with 1 uppercase, 1 lowercase, and 1 number.'
        );
      }
      if (message.includes('LimitExceededException') || message.includes('Attempt limit')) {
        throw new Error('Too many attempts. Please wait a few minutes and try again.');
      }
      if (message.includes('NetworkError') || message.includes('Network')) {
        throw new Error('Network error. Please check your connection and try again.');
      }
    }

    throw new Error('Password change failed. Please try again.');
  }
}
