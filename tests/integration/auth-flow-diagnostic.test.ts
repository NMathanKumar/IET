/**
 * MSP-2961 Authentication Flow Diagnostic
 * 
 * Purpose: Verify the authentication flow against isolated Cognito and Enrolment API
 * This test is NOT executed — it's a diagnostic guide for manual testing and debugging
 * 
 * What to verify:
 * 1. Cognito pool + client ID are correct (isolated stack)
 * 2. Access token is successfully obtained from isolated Cognito
 * 3. Token issuer matches API authorizer expectation
 * 4. Enrolment API accepts token with 2xx (success) or expected error (not 401 auth failure)
 * 5. If 401 occurs, capture exact request/response for debugging
 */

/**
 * MANUAL TEST STEPS (in browser console or programmatically):
 * 
 * Step 1: Verify Amplify config is using isolated stack
 * ```
 * import { getEnv } from './config/env.ts'
 * const env = getEnv()
 * console.log('Cognito Pool ID:', env.VITE_COGNITO_USER_POOL_ID)
 * console.log('Cognito Client ID:', env.VITE_COGNITO_USER_POOL_CLIENT_ID)
 * console.log('Region:', env.VITE_COGNITO_REGION)
 * // Expected: ap-southeast-1_AUXI5HzHZ, 69nitevb50s9rp5t1ahdr61be5, ap-southeast-1
 * ```
 * 
 * Step 2: Sign in and check token
 * ```
 * import { signIn, getAuthSession } from './services/auth.ts'
 * import { isAuthenticated } from './services/auth.ts'
 * 
 * // Sign in with test user (email/password matching isolated Cognito)
 * await signIn({ email: 'test@example.com', password: 'Password123!!' })
 * 
 * // Check if authenticated
 * console.log('Authenticated:', await isAuthenticated())
 * 
 * // Get session and token
 * const session = await getAuthSession()
 * console.log('Session:', session)
 * console.log('Access Token:', session?.tokens?.accessToken?.toString())
 * ```
 * 
 * Step 3: Inspect token claims (decode JWT manually or use jwt.io)
 * ```
 * // Copy token from console and inspect at https://jwt.io (do NOT submit to public server)
 * // Check these claims:
 * // - iss (issuer): should match isolated Cognito pool issuer
 * // - aud (audience): should match isolated Cognito client ID
 * // - token_use: should be 'access'
 * ```
 * 
 * Step 4: Test Enrolment API with token
 * ```
 * import { apiGet } from './services/apiClient.ts'
 * 
 * // This endpoint requires authentication and should accept isolated token
 * const response = await apiGet('/test-takers/v1/me')
 * console.log('Enrolment API Response:', response)
 * 
 * // Expected outcomes:
 * // - 200: API accepted token (success)
 * // - 400/404/422: API accepted token but returned validation error (not auth failure)
 * // - 401: Authentication failure — token rejected or invalid
 * // - 403: Authorization failure — token valid but not authorized for resource
 * ```
 * 
 * Step 5: If 401, capture diagnostic info
 * ```
 * // Open browser DevTools Network tab
 * // Inspect the failed request:
 * // - Headers: Authorization header present and format correct (Bearer <token>)
 * // - Response: 401 status
 * // - Response body: may contain error message (e.g., 'Unauthorized', 'Invalid token')
 * // 
 * // Decode the token and compare issuer with what API expects
 * // If mismatch: token was issued by different Cognito pool than API authorizer expects
 * ```
 */

describe('Auth Flow Diagnostic (Manual Test Guide)', () => {
  it('provides manual verification steps for MSP-2961 auth integration', () => {
    // This test does not execute — it's documentation
    // Follow the steps above in browser console or test runner
    expect(true).toBe(true);
  });
});

/**
 * Token Payload Example (after decoding):
 * 
 * ```json
 * {
 *   "sub": "12345678-1234-1234-1234-123456789012",
 *   "cognito:groups": [],
 *   "cognito:username": "test@example.com",
 *   "aud": "69nitevb50s9rp5t1ahdr61be5",
 *   "event_id": "...",
 *   "token_use": "access",
 *   "scope": "aws.cognito.signin.user.admin",
 *   "auth_time": 1234567890,
 *   "iss": "https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_AUXI5HzHZ",
 *   "exp": 1234571490,
 *   "iat": 1234567890,
 *   "jti": "...",
 *   "client_id": "69nitevb50s9rp5t1ahdr61be5",
 *   "username": "test@example.com"
 * }
 * ```
 * 
 * Key claims to verify:
 * - `iss`: Must match the API's authorizer expected issuer (isolated Cognito pool)
 * - `aud` / `client_id`: Should match 69nitevb50s9rp5t1ahdr61be5 (isolated client)
 * - `token_use`: Should be 'access'
 * - `exp`: Should be in future (not expired)
 */
