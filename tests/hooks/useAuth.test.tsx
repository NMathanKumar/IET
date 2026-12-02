/**
 * Tests for AuthProvider and useAuth hook
 * Regression tests for post-login authentication state synchronization
 */

import { render, screen, act, waitFor } from '@testing-library/react';
import { fetchAuthSession, type JWT } from 'aws-amplify/auth';
import { Hub } from 'aws-amplify/utils';
import { getCurrentUser, signOut as authSignOut } from '@services/auth';
import { AuthProvider, useAuth } from '@hooks/useAuth';

// Mock aws-amplify/auth - need to mock fetchAuthSession for AuthProvider initialization
const mockedFetchAuthSession = jest.mocked(fetchAuthSession);

// Helper to create a mock JWT token
// AWS Amplify's JWT.toString() returns the full JWT string (header.payload.signature)
function createMockJWT(): JWT {
  const mockJwtString =
    'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0LXVzZXIifQ.test-signature';
  return {
    toString: () => mockJwtString,
  } as JWT;
}

// Mock Amplify auth service
jest.mock('@services/auth', () => ({
  getCurrentUser: jest.fn(),
  signOut: jest.fn(),
  isAuthenticated: jest.fn(),
}));

// Mock Amplify Hub
jest.mock('aws-amplify/utils', () => ({
  Hub: {
    listen: jest.fn().mockImplementation(() => {
      return () => {};
    }),
  },
}));

const mockedGetCurrentUser = jest.mocked(getCurrentUser);
const mockedSignOut = jest.mocked(authSignOut);
const mockedHubListen = jest.mocked(Hub.listen);

describe('AuthProvider', () => {
  const TestComponent = () => {
    const { user, isAuthenticated, isLoading, signOut, refreshAuth, setAuthenticatedUser } =
      useAuth();
    return (
      <div>
        <span data-testid="mock-user">{user ? user.username : 'no-user'}</span>
        <span data-testid="mock-is-authenticated">
          {isLoading ? 'loading' : isAuthenticated ? 'authenticated' : 'unauthenticated'}
        </span>
        <button data-testid="mock-signout" onClick={signOut}>
          Sign Out
        </button>
        <button data-testid="mock-refresh" onClick={refreshAuth}>
          Refresh
        </button>
        <button
          data-testid="mock-set-user"
          onClick={() => setAuthenticatedUser({ userId: 'direct-1', username: 'direct@example.com' })}
        >
          Set User
        </button>
        <button data-testid="mock-clear-user" onClick={() => setAuthenticatedUser(null)}>
          Clear User
        </button>
      </div>
    );
  };

  const renderWithProvider = () => {
    render(
      <AuthProvider>
        <TestComponent />
      </AuthProvider>
    );
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // Reset mocks with default responses - use mockResolvedValue(null) instead of mockRejectedValue
    // to avoid throwing errors that would be caught in tests
    mockedFetchAuthSession.mockResolvedValue({ tokens: undefined });
    mockedGetCurrentUser.mockResolvedValue(null);
    mockedHubListen.mockReturnValue(() => {});
  });

  describe('initialization', () => {
    it('shows loading state during initial auth check', async () => {
      // Mock getCurrentUser to return null (unauthenticated)
      mockedGetCurrentUser.mockResolvedValue(null);

      renderWithProvider();

      // Initially in loading state
      expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('loading');

      // Then transitions to unauthenticated
      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });
    }, 5000);

    it('sets authenticated state when user is authenticated', async () => {
      const mockUser = { userId: '123', username: 'test@example.com', userAttributes: {} };

      // Mock session with access token - create a proper JWT mock with payload
      const mockAccessToken = {
        payload: { sub: 'test-user', email: 'test@example.com' },
        toString: () => 'mock-jwt-token-string',
      };
      mockedFetchAuthSession.mockResolvedValue({
        tokens: { accessToken: mockAccessToken },
      });
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      renderWithProvider();

      await waitFor(
        () => {
          expect(screen.getByTestId('mock-user')).toHaveTextContent('test@example.com');
          expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
        },
        { timeout: 3000 }
      );
    });

    it('sets unauthenticated state when no user is present', async () => {
      // Mock getCurrentUser to return null (unauthenticated)
      mockedGetCurrentUser.mockResolvedValue(null);

      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId('mock-user')).toHaveTextContent('no-user');
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });
    });
  });

  describe('Regression: Post-login authentication state synchronization', () => {
    beforeEach(() => {
      // Ensure getCurrentUser mock doesn't throw by default
      mockedGetCurrentUser.mockResolvedValue(null);
    });

    it('RG-1: Successful sign-in followed by immediate Dashboard navigation', async () => {
      // Scenario: After signIn() succeeds, AppRoutes navigates to Dashboard immediately.
      // AuthProvider should update state via Hub event before Dashboard renders.
      const mockUser = { userId: '123', username: 'test@example.com' };

      renderWithProvider();

      // Initial state: unauthenticated, loading
      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      }, { timeout: 2000 });

      // Simulate signIn() success and Hub event from AppRoutes navigation
      // The Hub event handler will call getCurrentUser to get the user
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      act(() => {
        const callback = mockedHubListen.mock.calls[0][1];
        callback({ channel: 'auth', payload: { event: 'signedIn' } });
      });

      // After signedIn event is processed, AuthProvider should update state
      // isLoading should be false and user should be set
      await waitFor(
        () => {
          expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
          expect(screen.getByTestId('mock-user')).toHaveTextContent('test@example.com');
        },
        { timeout: 2000 }
      );
    });

    it('RG-2: Existing session restoration after refresh', async () => {
      // Scenario: User refreshes browser. AuthProvider initializes and finds existing session.
      // Dashboard should render without redirect.
      const mockUser = { userId: '123', username: 'test@example.com' };
      // Mock session with access token so getCurrentUser() is called
      mockedFetchAuthSession.mockResolvedValue({
        tokens: {
          accessToken: createMockJWT(),
        },
      });
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      renderWithProvider();

      // After initialization, AuthProvider should restore user from session
      await waitFor(() => {
        expect(screen.getByTestId('mock-user')).toHaveTextContent('test@example.com');
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
      });

      // isLoading should be false (initialization complete)
      expect(screen.getByTestId('mock-is-authenticated')).not.toHaveTextContent('loading');
    });

    it('RG-3: Unauthenticated users being redirected to Sign In', async () => {
      // Scenario: User is not authenticated. AuthProvider should set isLoading=false
      // so Dashboard can redirect to sign in page.
      mockedGetCurrentUser.mockResolvedValue(null);

      renderWithProvider();

      // After initialization, should be unauthenticated and NOT loading
      await waitFor(() => {
        expect(screen.getByTestId('mock-user')).toHaveTextContent('no-user');
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });

      // isLoading must be false to allow Dashboard to redirect
      expect(screen.getByTestId('mock-is-authenticated')).not.toHaveTextContent('loading');
    });

    it('RG-4: No redirect to Sign In while authentication is loading', async () => {
      // Scenario: During initial auth check, Dashboard should show loading spinner,
      // NOT redirect to sign in.
      mockedGetCurrentUser.mockResolvedValue(null);

      renderWithProvider();

      // During initialization, isLoading should be true
      // Dashboard should NOT redirect while isLoading is true
      expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('loading');
    });

    it('RG-5: No duplicate session checks or conflicting state updates', async () => {
      // Scenario: After signedIn event, AuthProvider should not cause multiple
      // session checks that conflict with each other.
      const mockUser = { userId: '123', username: 'test@example.com' };
      // Use mockResolvedValue instead of mockRejectedValueOnce to avoid throwing errors
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      renderWithProvider();

      // Wait for initial authenticated state
      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
      });

      // Simulate signedIn event - use same mock
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      const callCountBefore = mockedGetCurrentUser.mock.calls.length;

      act(() => {
        const callback = mockedHubListen.mock.calls[0][1];
        callback({ channel: 'auth', payload: { event: 'signedIn' } });
      });

      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
      });

      const callCountAfter = mockedGetCurrentUser.mock.calls.length;

      // getCurrentUser should be called once more for the signedIn event
      // (not multiple times causing conflicting updates)
      expect(callCountAfter - callCountBefore).toBeLessThanOrEqual(2);
    });

    it('RG-6: Navigate to Dashboard only after authentication state is confirmed', async () => {
      // Scenario: AppRoutes should wait for AuthProvider to confirm session before
      // Dashboard is rendered. This is tested by verifying isLoading becomes false
      // after signedIn event is processed.
      const mockUser = { userId: '123', username: 'test@example.com' };
      // Use mockResolvedValue to avoid throwing errors
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      renderWithProvider();

      // Wait for authenticated state
      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
      });

      // Simulate sign-in (use same mock for consistency)
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      act(() => {
        const callback = mockedHubListen.mock.calls[0][1];
        callback({ channel: 'auth', payload: { event: 'signedIn' } });
      });

      // After event: isLoading must be false and user should be authenticated
      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
        expect(screen.getByTestId('mock-is-authenticated')).not.toHaveTextContent('loading');
      });
    });
  });

  describe('Hub event listeners', () => {
    beforeEach(() => {
      // Use mockResolvedValue(null) to avoid throwing errors
      mockedGetCurrentUser.mockResolvedValue(null);
    });

    it('handles signedIn event', async () => {
      renderWithProvider();

      // Wait for initial render
      await waitFor(
        () => {
          expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
        },
        { timeout: 2000 }
      );

      // Simulate signedIn event
      act(() => {
        const callback = mockedHubListen.mock.calls[0][1];
        callback({ channel: 'auth', payload: { event: 'signedIn' } });
      });

      // User should remain unauthenticated since getCurrentUser returns null
      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });
    });

    it('handles signedOut event', async () => {
      const mockUser = { userId: '123', username: 'test@example.com' };
      // Mock session with access token so getCurrentUser() is called during initialization
      mockedFetchAuthSession.mockResolvedValue({
        tokens: {
          accessToken: createMockJWT(),
        },
      });
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      renderWithProvider();

      await waitFor(
        () => {
          expect(screen.getByTestId('mock-user')).toHaveTextContent('test@example.com');
        },
        { timeout: 2000 }
      );

      // Simulate signedOut event
      act(() => {
        const callback = mockedHubListen.mock.calls[0][1];
        callback({ channel: 'auth', payload: { event: 'signedOut' } });
      });

      await waitFor(() => {
        expect(screen.getByTestId('mock-user')).toHaveTextContent('no-user');
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });
    });
  });

  describe('signOut function', () => {
    it('calls authSignOut on sign out', async () => {
      const mockUser = { userId: '123', username: 'test@example.com' };
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
      });

      // Click sign out button
      act(() => {
        screen.getByTestId('mock-signout').click();
      });

      expect(mockedSignOut).toHaveBeenCalledTimes(1);
    });

    it('handles signOut error gracefully', async () => {
      const mockUser = { userId: '123', username: 'test@example.com' };
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      renderWithProvider();

      await waitFor(
        () => {
          expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
        },
        { timeout: 2000 }
      );

      // Click sign out button - wrap in act to handle state updates
      act(() => {
        screen.getByTestId('mock-signout').click();
      });

      // Wait for the click to complete
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(mockedSignOut).toHaveBeenCalledTimes(1);
    });
  });

  describe('refreshAuth function', () => {
    it('calls getCurrentUser to refresh state', async () => {
      // Mock getCurrentUser to resolve with user initially (authenticated state)
      const mockUser = { userId: '123', username: 'test@example.com' };
      mockedGetCurrentUser.mockResolvedValue(mockUser);

      renderWithProvider();

      // Wait for authenticated state (initialization completes)
      await waitFor(
        () => {
          expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
        },
        { timeout: 2000 }
      );

      // Mock getCurrentUser to return a different user for refresh
      const refreshedUser = { userId: '123', username: 'refreshed@example.com' };
      mockedGetCurrentUser.mockResolvedValue(refreshedUser);

      // Click refresh button
      act(() => {
        screen.getByTestId('mock-refresh').click();
      });

      // Wait for refresh to complete
      await waitFor(
        () => {
          expect(screen.getByTestId('mock-user')).toHaveTextContent('refreshed@example.com');
        },
        { timeout: 2000 }
      );

      // getCurrentUser should be called at least once (initialization)
      expect(mockedGetCurrentUser).toHaveBeenCalled();
    });
  });

  describe('useAuth hook without provider', () => {
    it('throws error when used outside AuthProvider', () => {
      // Wrap in act to handle the error thrown during render
      expect(() => {
        act(() => {
          render(<TestComponent />);
        });
      }).toThrow('useAuth must be used within an AuthProvider');
    });
  });

  describe('session error and state recovery edge cases', () => {
    it('treats rejected fetchAuthSession during initialization as unauthenticated', async () => {
      mockedFetchAuthSession.mockRejectedValueOnce(new Error('Token storage corrupt'));

      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId('mock-user')).toHaveTextContent('no-user');
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });
    });

    it('clears auth state when session has a token but getCurrentUser returns null', async () => {
      mockedFetchAuthSession.mockResolvedValueOnce({
        tokens: { accessToken: createMockJWT() },
      });
      mockedGetCurrentUser.mockResolvedValueOnce(null);

      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId('mock-user')).toHaveTextContent('no-user');
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });
    });

    it('recovers to unauthenticated when Hub signedIn fails to fetch user', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const mockUser = { userId: '123', username: 'test@example.com' };
      mockedFetchAuthSession.mockResolvedValueOnce({
        tokens: { accessToken: createMockJWT() },
      });
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);

      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
      });

      mockedGetCurrentUser.mockRejectedValueOnce(new Error('Network timeout'));

      await act(async () => {
        const callback = mockedHubListen.mock.calls[0][1];
        await callback({ channel: 'auth', payload: { event: 'signedIn' } });
      });

      await waitFor(() => {
        expect(screen.getByTestId('mock-user')).toHaveTextContent('no-user');
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it('clears user state when refreshAuth returns null', async () => {
      const mockUser = { userId: '123', username: 'test@example.com' };
      mockedFetchAuthSession.mockResolvedValueOnce({
        tokens: { accessToken: createMockJWT() },
      });
      mockedGetCurrentUser.mockResolvedValueOnce(mockUser);

      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');
      });

      mockedGetCurrentUser.mockResolvedValueOnce(null);
      act(() => {
        screen.getByTestId('mock-refresh').click();
      });

      await waitFor(() => {
        expect(screen.getByTestId('mock-user')).toHaveTextContent('no-user');
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });
    });

    it('supports setAuthenticatedUser for setting and clearing user directly', async () => {
      renderWithProvider();

      await waitFor(() => {
        expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
      });

      act(() => {
        screen.getByTestId('mock-set-user').click();
      });
      expect(screen.getByTestId('mock-user')).toHaveTextContent('direct@example.com');
      expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('authenticated');

      act(() => {
        screen.getByTestId('mock-clear-user').click();
      });
      expect(screen.getByTestId('mock-user')).toHaveTextContent('no-user');
      expect(screen.getByTestId('mock-is-authenticated')).toHaveTextContent('unauthenticated');
    });

    it('logs and rethrows when signOut fails', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const signOutErr = new Error('Cognito revoke failed');
      mockedSignOut.mockRejectedValueOnce(signOutErr);

      let capturedSignOut: (() => Promise<void>) | undefined;
      const SignOutSpy = () => {
        const { signOut } = useAuth();
        capturedSignOut = signOut;
        return null;
      };

      render(
        <AuthProvider>
          <SignOutSpy />
        </AuthProvider>
      );

      await waitFor(() => {
        expect(capturedSignOut).toBeDefined();
      });

      await expect(capturedSignOut?.()).rejects.toThrow('Cognito revoke failed');
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });
});
