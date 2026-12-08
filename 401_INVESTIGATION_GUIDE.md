# MSP-2919 — 401 Unauthorized Investigation Guide

**Issue:** Frontend receiving 401 Unauthorized from `POST /test-takers/v1/me/identity-verification-uploads`

**Configuration:** Eugene's personal-stage backend at `https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal`

---

## Browser Diagnostic Steps

### Step 1: Verify Cognito Authentication

1. Open `http://localhost:5173` in a browser
2. Open DevTools: **F12 → Console tab**
3. Run the diagnostic command:
   ```javascript
   window.__debugAuth()
   ```
4. Expected output:
   ```
   ✓ Auth session exists
     Credentials: ✓
     Access token: ✓
     ID token: ✓
   ```

**If you see `❌ No auth session`:**
- User is not signed in
- Must complete SignIn flow first
- Try signing in with Eugene's Cognito credentials in the user pool: `ap-southeast-1_AUXI5HzHZ`

### Step 2: Inspect Access Token

1. In browser console, run:
   ```javascript
   window.__debugAuthToken()
   ```
2. Expected output:
   ```
   ✓ Token payload decoded:
     Token type (token_use): access
     Issuer: https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_AUXI5HzHZ
     Client ID: 69nitevb50s9rp5t1ahdr61be5
     ...
     Time until expiry: X minutes
   ```

**Check these safety indicators:**
- `token_use: access` ✓ (not `id`)
- Issuer contains `ap-southeast-1_AUXI5HzHZ` ✓
- Expiry shows minutes remaining (not expired) ✓

### Step 3: Test API Call with Token

1. In browser console, run:
   ```javascript
   window.__debugApiCall('https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal/test-takers/v1/me/identity-verification-uploads')
   ```
2. Expected output for valid token:
   ```
   Response status: 200 OK
   Response body: { uploadId: "...", documentUpload: {...}, ... }
   ```

3. If you see `Response status: 401`:
   ```
   Response status: 401 Unauthorized
   ```
   This indicates the token is not being accepted by the backend.

---

## Configuration Checklist

### Frontend Configuration (`.env.local`)

✓ `VITE_IDENTITY_VERIFICATION_API_BASE_URL=https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal`

✓ `VITE_COGNITO_USER_POOL_ID=ap-southeast-1_AUXI5HzHZ`

✓ `VITE_COGNITO_USER_POOL_CLIENT_ID=69nitevb50s9rp5t1ahdr61be5`

✓ `VITE_COGNITO_REGION=ap-southeast-1`

### Frontend Code Verification

✓ `src/services/apiClient.ts` calls `getCurrentAmplifyAccessToken()` before each request

✓ Token is added to `Authorization: Bearer <token>` header

✓ Access token (not ID token) is used for API calls

✓ Request is sent to correct IDV API base URL (not main enrolment API)

---

## Possible Issues & Diagnostics

### Issue 1: User Not Authenticated

**Symptom:** `window.__debugAuth()` shows `❌ No auth session`

**Root Cause:** User hasn't signed in yet

**Resolution:** 
1. Navigate to Sign In page
2. Use Eugene's test Cognito credentials
3. Verify sign-in succeeds and auth context is populated

### Issue 2: Token Expired

**Symptom:** `window.__debugAuthToken()` shows `⚠️ Token is EXPIRED`

**Root Cause:** Amplify did not refresh token before API call

**Resolution:**
1. Check if `fetchAuthSession()` is being called fresh each time (not cached)
2. Verify Cognito refresh token settings
3. Trigger a page refresh and retry

### Issue 3: Wrong Token Type

**Symptom:** `window.__debugAuthToken()` shows `token_use: id` instead of `token_use: access`

**Root Cause:** Accidentally using ID token instead of access token

**Resolution:**
1. Check `getCurrentAmplifyAccessToken()` in `apiClient.ts`
2. Ensure it returns `session.tokens?.accessToken` (not `idToken`)
3. This is a frontend code bug — verify line ~100 of `apiClient.ts`

### Issue 4: Wrong Issuer

**Symptom:** `window.__debugAuthToken()` shows issuer from wrong user pool

**Root Cause:** Signed in with wrong Cognito user pool

**Resolution:**
1. Sign out completely
2. Clear browser cookies/storage for Cognito domain
3. Sign in again with correct credentials from `ap-southeast-1_AUXI5HzHZ` pool

### Issue 5: API Returns 401 Despite Valid Token

**Symptom:** 
- `window.__debugAuthToken()` shows valid access token with correct issuer
- `window.__debugApiCall()` returns `401 Unauthorized`
- Token is not expired, is correct type, issuer matches

**Root Cause:** Backend API Gateway authorizer is misconfigured

**Resolution:**
- **This is a BACKEND issue, not frontend**
- Possible backend causes:
  - API Gateway authorizer not recognizing Cognito issuer
  - Lambda authorizer policy not allowing the access
  - API Gateway resource policy blocking requests
  - Authorizer caching stale state
- **Action:** Notify Eugene to verify:
  1. Cognito authorizer in API Gateway is configured for `ap-southeast-1_AUXI5HzHZ`
  2. Authorizer policy allows `execute-api:Invoke`
  3. CORS headers are configured if needed
  4. No firewall/WAF blocking requests

---

## Token Flow Diagram

```
User Signs In
    ↓
Cognito returns access + ID token
    ↓
Frontend stores session in Amplify
    ↓
Before API call: getCurrentAmplifyAccessToken()
    ↓
Amplify checks if token expired
    ├─ If expired: Refresh token (automatically)
    └─ If valid: Return current token
    ↓
Add to request header: "Authorization: Bearer <accessToken>"
    ↓
POST /test-takers/v1/me/identity-verification-uploads
    ↓
API Gateway receives request
    ↓
Cognito Authorizer validates token
    ├─ If valid: Allows request (200)
    └─ If invalid/expired/wrong issuer: Denies (401)
```

---

## Next Steps

1. **User is not signed in?** → Go to Sign In page and authenticate
2. **Token looks valid?** → Continue with identity verification flow test
3. **Token valid but API returns 401?** → This is a backend authorizer issue
4. **Still stuck?** → Run all diagnostic commands and share output

---

## Debug Commands Summary

```javascript
// Check if user is authenticated
window.__debugAuth()

// Inspect access token details (safe metadata only)
window.__debugAuthToken()

// Test API call with current token
window.__debugApiCall('https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal/test-takers/v1/me/identity-verification-uploads')
```

---

**Frontend Configuration:** ✓ Correct  
**Frontend Code:** ✓ Correct  
**Next:** Manual browser testing required to identify whether issue is frontend auth or backend authorizer
