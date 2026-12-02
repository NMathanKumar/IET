/**
 * Jest setup file (setupFilesAfterEnv in jest.config.cjs)
 * Configures testing library extensions and global test utilities
 */

import '@testing-library/jest-dom';

// Mock aws-amplify/auth to prevent actual Cognito calls
jest.mock('aws-amplify/auth', () => ({
  fetchAuthSession: jest.fn(async () => ({
    tokens: null, // No session by default (unauthenticated)
  })),
  getCurrentUser: jest.fn(async () => null),
  signUp: jest.fn(),
  signIn: jest.fn(),
  confirmSignUp: jest.fn(),
  signOut: jest.fn(async () => undefined),
}));

// Mock aws-amplify/utils Hub to prevent event listener errors
jest.mock('aws-amplify/utils', () => ({
  Hub: {
    listen: jest.fn(() => () => {}),
  },
}));
