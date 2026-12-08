/**
 * Authentication Debugging Helper
 * 
 * To use in browser console:
 * 1. Open DevTools (F12)
 * 2. Go to Console tab
 * 3. Run: window.__debugAuth() to check current auth status
 * 4. Run: window.__debugAuthToken() to inspect token (safe metadata only)
 */

import { fetchAuthSession } from 'aws-amplify/auth';

declare global {
  interface Window {
    __debugAuth: () => Promise<void>;
    __debugAuthToken: () => Promise<void>;
    __debugApiCall: (endpoint: string) => Promise<void>;
  }
}

export function setupAuthDebugConsole(): void {
  // Debug: Check current auth session
  window.__debugAuth = async () => {
    console.log('=== Checking Auth Session ===');
    try {
      const session = await fetchAuthSession();
      
      if (!session) {
        console.log('❌ No auth session');
        return;
      }

      console.log('✓ Auth session exists');
      console.log(`  Credentials: ${session.credentials ? '✓' : '❌'}`);
      console.log(`  Access token: ${session.tokens?.accessToken ? '✓' : '❌'}`);
      console.log(`  ID token: ${session.tokens?.idToken ? '✓' : '❌'}`);
      console.log(`  Refresh token: ${session.tokens?.refreshToken ? '✓' : '❌'}`);

      if (session.tokens?.accessToken) {
        const tokenStr = session.tokens.accessToken.toString();
        console.log(`  Access token length: ${tokenStr.length} chars`);
        console.log(`  Access token starts with: ${tokenStr.substring(0, 20)}...`);
      }
    } catch (error) {
      console.error('❌ Error fetching session:', error);
    }
  };

  // Debug: Inspect token payload (safe metadata only)
  window.__debugAuthToken = async () => {
    console.log('=== Inspecting Access Token ===');
    try {
      const session = await fetchAuthSession();

      if (!session?.tokens?.accessToken) {
        console.log('❌ No access token available');
        return;
      }

      const tokenStr = session.tokens.accessToken.toString();
      const parts = tokenStr.split('.');

      if (parts.length !== 3) {
        console.log('❌ Invalid JWT format (expected 3 parts)');
        return;
      }

      try {
        // Decode payload (second part)
        const payloadStr = atob(parts[1]);
        const payload = JSON.parse(payloadStr);

        console.log('✓ Token payload decoded:');
        console.log(`  Token type (token_use): ${payload.token_use}`);
        console.log(`  Issuer: ${payload.iss}`);
        console.log(`  Client ID: ${payload.client_id}`);
        console.log(`  Username: ${payload.username}`);
        console.log(`  Issued at: ${new Date(payload.iat * 1000).toISOString()}`);
        console.log(`  Expires: ${new Date(payload.exp * 1000).toISOString()}`);

        // Check if token is expired
        const now = Math.floor(Date.now() / 1000);
        if (payload.exp < now) {
          console.warn('⚠️  Token is EXPIRED');
        } else {
          const secondsLeft = payload.exp - now;
          console.log(`  Time until expiry: ${Math.round(secondsLeft / 60)} minutes`);
        }
      } catch (decodeError) {
        console.error('❌ Error decoding token payload:', decodeError);
      }
    } catch (error) {
      console.error('❌ Error fetching token:', error);
    }
  };

  // Debug: Test API call with current token
  window.__debugApiCall = async (endpoint: string) => {
    console.log(`=== Testing API Call: ${endpoint} ===`);
    try {
      const session = await fetchAuthSession();

      if (!session?.tokens?.accessToken) {
        console.log('❌ No access token available');
        return;
      }

      const token = session.tokens.accessToken.toString();
      const headers = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token.substring(0, 20)}...${token.substring(token.length - 20)}`,
      };

      console.log('Request headers:');
      console.log(`  Authorization: Bearer <${token.length} char token>`);
      console.log(`  Content-Type: application/json`);

      // For testing upload forms endpoint
      if (endpoint.includes('identity-verification-uploads')) {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({
            enrolmentId: 'test-00000000-0000-0000-0000-000000000000',
          }),
        });

        console.log(`Response status: ${response.status} ${response.statusText}`);
        console.log('Response headers:');
        response.headers.forEach((value, name) => {
          console.log(`  ${name}: ${value.substring(0, 50)}${value.length > 50 ? '...' : ''}`);
        });

        const data = await response.json();
        console.log('Response body:', data);
      }
    } catch (error) {
      console.error('❌ Error testing API call:', error);
    }
  };

  console.log('✓ Auth debug helpers loaded');
  console.log('  Run: window.__debugAuth() to check auth session');
  console.log('  Run: window.__debugAuthToken() to inspect token');
  console.log('  Run: window.__debugApiCall(url) to test API call');
}
