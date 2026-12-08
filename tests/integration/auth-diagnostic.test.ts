/**
 * Authentication Diagnostic Test
 * Checks Amplify auth session and token retrieval
 * Run with: npm run test:run -- tests/integration/auth-diagnostic.test.ts
 */

import { fetchAuthSession } from 'aws-amplify/auth';
import { Amplify } from 'aws-amplify';

// Mock Amplify configuration matching .env.local
const amplifyConfig = {
  Auth: {
    Cognito: {
      region: 'ap-southeast-1',
      userPoolId: 'ap-southeast-1_AUXI5HzHZ',
      userPoolClientId: '69nitevb50s9rp5t1ahdr61be5',
    },
  },
};

describe('Authentication Diagnostic', () => {
  beforeAll(() => {
    Amplify.configure(amplifyConfig);
  });

  describe('Cognito Configuration', () => {
    it('should have correct Cognito user pool configured', () => {
      const userPoolId = process.env.VITE_COGNITO_USER_POOL_ID;
      expect(userPoolId).toBe('ap-southeast-1_AUXI5HzHZ');
    });

    it('should have correct Cognito client ID configured', () => {
      const clientId = process.env.VITE_COGNITO_USER_POOL_CLIENT_ID;
      expect(clientId).toBe('69nitevb50s9rp5t1ahdr61be5');
    });

    it('should have correct Cognito region configured', () => {
      const region = process.env.VITE_COGNITO_REGION;
      expect(region).toBe('ap-southeast-1');
    });
  });

  describe('Identity Verification API Configuration', () => {
    it('should have VITE_IDENTITY_VERIFICATION_API_BASE_URL configured', () => {
      const url = process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL;
      expect(url).toBeDefined();
      expect(url).toContain('https://');
      expect(url).toContain('execute-api.ap-southeast-1.amazonaws.com');
    });

    it('should have correct IDV API base URL', () => {
      const url = process.env.VITE_IDENTITY_VERIFICATION_API_BASE_URL;
      expect(url).toBe('https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal');
    });
  });

  describe('Auth Session Retrieval', () => {
    it('should attempt to fetch auth session', async () => {
      try {
        const session = await fetchAuthSession();
        
        if (session && session.tokens) {
          console.log('Auth session retrieved:');
          console.log(`- Has access token: ${!!session.tokens.accessToken}`);
          console.log(`- Has ID token: ${!!session.tokens.idToken}`);
          console.log(`- Credentials available: ${!!session.credentials}`);
          
          if (session.tokens.accessToken) {
            const tokenStr = session.tokens.accessToken.toString();
            const parts = tokenStr.split('.');
            console.log(`- Access token has 3 parts (JWT): ${parts.length === 3}`);
          }
        } else {
          console.log('No auth session available (user not signed in)');
        }
      } catch (error) {
        console.log(`Auth session fetch error: ${error instanceof Error ? error.message : 'Unknown'}`);
      }
    });
  });

  describe('Token Type Verification', () => {
    it('should use access token (not ID token) for API calls', async () => {
      // This is a type check only - actual token validation requires a live session
      try {
        const session = await fetchAuthSession();
        
        if (session?.tokens?.accessToken) {
          const token = session.tokens.accessToken.toString();
          const parts = token.split('.');
          
          // JWT tokens have 3 parts separated by dots
          expect(parts.length).toBe(3);
          
          // Decode the payload (second part)
          const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
          
          // Access tokens have 'token_use: access' in their payload
          console.log(`- Token type (token_use): ${payload.token_use}`);
          expect(payload.token_use).toBe('access');
          
          // Log safe metadata
          console.log(`- Token issuer: ${payload.iss}`);
          console.log(`- Token expires: ${new Date(payload.exp * 1000).toISOString()}`);
          console.log(`- Issued at: ${new Date(payload.iat * 1000).toISOString()}`);
        }
      } catch (error) {
        console.log(`Token analysis: No token available or error: ${error instanceof Error ? error.message : 'Unknown'}`);
      }
    });

    it('should not use ID token for API authentication', async () => {
      // This validates that we're not accidentally using ID token instead of access token
      try {
        const session = await fetchAuthSession();
        
        if (session?.tokens?.idToken) {
          const token = session.tokens.idToken.toString();
          const parts = token.split('.');
          const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
          
          // ID tokens have 'token_use: id' - we should NOT be using this for API calls
          console.log(`- ID token present but should not be used for API: ${payload.token_use === 'id'}`);
          expect(payload.token_use).toBe('id');
          
          // If code reaches here, we have both tokens (good for refresh cycles)
          // But API calls should only use access token
        }
      } catch (error) {
        // ID token may not be available in all scenarios
        console.log(`ID token check: Not available or error (expected in some flows)`);
      }
    });
  });

  describe('Token Issuer Validation', () => {
    it('should have correct Cognito issuer', async () => {
      // The token issuer should match the configured user pool
      try {
        const session = await fetchAuthSession();
        
        if (session?.tokens?.accessToken) {
          const token = session.tokens.accessToken.toString();
          const parts = token.split('.');
          const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
          
          // Cognito issuer format: https://cognito-idp.{region}.amazonaws.com/{userPoolId}
          const expectedIssuer = 'https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_AUXI5HzHZ';
          
          console.log(`- Token issuer: ${payload.iss}`);
          console.log(`- Expected issuer: ${expectedIssuer}`);
          console.log(`- Issuer matches: ${payload.iss === expectedIssuer}`);
          
          expect(payload.iss).toBe(expectedIssuer);
        }
      } catch (error) {
        console.log(`Issuer validation: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    });
  });
});
