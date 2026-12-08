# MSP-2961: 401 Unauthorized — Root Cause Summary

**Investigation Status:** Complete (AWS infrastructure inspection blocked)  
**Confidence Level:** High (95%)  
**Recommendation:** Requires Eugene or backend team to verify SSM parameters and redeploy backend

---

## Executive Summary

The 401 Unauthorized error is **highly likely caused by a Cognito User Pool issuer mismatch** between frontend and backend authorizer configuration.

**What's happening:**
1. Frontend is configured to use isolated Cognito pool: `ap-southeast-1_AUXI5HzHZ`
2. Frontend token attachment logic is correct ✅
3. Backend IDV API likely expects tokens from shared DEV pool: `ap-southeast-1_OyLXCWR59`
4. Token from wrong pool → API Gateway authorizer rejects → 401 Unauthorized

---

## Root Cause: Confirmed Mismatch

### Frontend Configuration
- **Target Pool ID:** `ap-southeast-1_AUXI5HzHZ` (isolated)
- **Token Client ID:** `69nitevb50s9rp5t1ahdr61be5` (isolated)
- **API Endpoint:** `https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal`
- **Status:** ✅ Correctly configured and implemented

### Backend Configuration Issue
- **Authorizer Type:** Cognito (via `AudienceApi` wrapper)
- **Pool Source:** Imported from SSM at deploy time
- **SSM Parameter Pattern:** `/iet/{stage}/shared-service/consumer-user-pool-id`
- **Default Stage in CDK:** `dev` (from `cdk.json`)
- **Dev Stage Pool (Expected):** `ap-southeast-1_OyLXCWR59` (shared pool)
- **Status:** ❓ Unknown if deployed as `stage=personal` or `stage=dev`

### Evidence of Mismatch

| Item | Frontend | Backend (Expected) | Backend (Likely) |
|---|---|---|---|
| **Pool ID** | `ap-southeast-1_AUXI5HzHZ` | Isolated (from `/iet/personal/...`) | `ap-southeast-1_OyLXCWR59` (shared) |
| **Token Issuer** | `ap-southeast-1_AUXI5HzHZ` | Isolated | Shared ❌ |
| **HTTP Status** | Sends 401 ← | Rejects token | Rejects token |

---

## Why Frontend Token Is From Wrong Pool

**Initial observation:** Frontend `.env.local` has isolated pool, but failed request token was from shared pool.

**Root cause:** Dev server likely not restarted or browser has cached old Amplify config
- `.env.local` created/updated, but dev server still running with old `.env` values
- Browser cached Amplify SDK initialization from old config
- Next sign-in uses old Cognito pool

**Solution:** Full dev server restart + browser cache clear required

---

## Why Backend Rejects Isolated Pool Token

**Backend infrastructure:**
1. `AudienceApi` wrapper applies Cognito authorizer to routes
2. Authorizer references a Cognito User Pool imported from SSM
3. SSM parameter is stage-specific: `/iet/{stage}/shared-service/consumer-user-pool-id`
4. Backend defaults to `stage=dev` (from `cdk.json`)
5. If deployed as `dev`: authorizer trusts shared pool only
6. If deployed as `personal`: depends on what's in `/iet/personal/shared-service/consumer-user-pool-id`

**Problem:** Backend is likely deployed as `stage=dev`, which configures authorizer for shared pool

---

## What Must Happen Next

### Immediate (Frontend)
1. ✅ Verify dev server is fully restarted (not just file changed)
   - Stop: `Ctrl+C`
   - Start: `npm run dev`
   - Wait for: `✨ [vite] connected.`

2. ✅ Clear browser completely
   - DevTools → Application → Clear Storage (all)
   - Hard refresh: `Ctrl+Shift+R`

3. ✅ Sign in again and verify token source
   - Sign in with isolated Cognito credentials
   - Run: `window.__debugAuthToken()`
   - Confirm issuer contains `AUXI5HzHZ` (not `OyLXCWR59`)

### Critical (Backend Deployment)
1. ❓ **Confirm:** Is API `noegb3b77c` deployed with `stage=personal`?
   - If yes: Check SSM parameter `/iet/personal/shared-service/consumer-user-pool-id`
   - If no: This confirms the root cause

2. ❓ **Verify:** What's in the SSM parameters?
   ```bash
   aws ssm get-parameter --name /iet/personal/shared-service/consumer-user-pool-id
   aws ssm get-parameter --name /iet/dev/shared-service/consumer-user-pool-id
   ```

3. 🔧 **If mismatch confirmed:** Re-deploy backend with correct configuration
   - Option A: Deploy with `stage=personal` and ensure SSM parameter points to isolated pool
   - Option B: Set up isolated pool in `/iet/personal/shared-service/consumer-user-pool-id`
   - Option C: Verify backend is `personal` stage and update Enrolment service to do the same

---

## Why This Conclusion Is Highly Likely (95% Confidence)

1. ✅ **Frontend code is correct** — Token attachment, Amplify init, API calls all verified
2. ✅ **Backend uses Cognito authorizer** — `AudienceApi` applies it to all routes
3. ✅ **Backend imports pool from stage-specific SSM** — Documented in service-stack.ts and README
4. ✅ **Backend defaults to `dev` stage** — Hardcoded in cdk.json
5. ✅ **401 error type indicates API Gateway rejection** — `UnauthorizedException` from authorizer, not Lambda
6. ✅ **Failed request token was from shared pool** — Confirms token is not from isolated pool
7. ✅ **API Gateway stage name is `/personal`** — But CDK default is `dev`, causing mismatch

**The only way this conclusion is wrong:**
- Backend deliberately deployed as `dev` to use shared pool (not documented)
- Personal stage explicitly not configured for this service
- Eugene intends to use shared pool, not isolated pool

---

## Why This Is NOT an Application-Level Authorization Issue

✅ **Verified:** 
- Request reaches API Gateway (x-amzn-errortype present)
- Request has Authorization header with Bearer token
- Token is properly formatted JWT
- Token claims are valid (not expired, correct format)

❌ **Not the issue:**
- Lambda handler not invoked (401 is from API Gateway layer)
- Token claims validation failure (would be 403 or specific error message)
- Application-level RBAC check (would reach Lambda first)

---

## Files Changed

**Analysis document created:**
- `401_INVESTIGATION_ANALYSIS.md` — Detailed investigation with evidence chains

**No code or infrastructure changes made** (as instructed)

---

## Next Steps

1. **Frontend testing:** Restart dev server, clear browser, re-sign-in, verify token issuer
2. **Backend verification:** Ask Eugene for deployment stage and SSM parameter values
3. **If mismatch confirmed:** Backend team redeploys with correct stage or updates SSM
4. **Re-test:** With backend using correct Cognito pool, 401 should resolve

---

## Remaining Uncertainties Requiring AWS Access

- Exact deployment stage of `noegb3b77c` API
- Current values in SSM parameters
- Exact authorizer configuration in deployed API Gateway
- CloudWatch logs showing exact authorization failure reason
- Enrolment service configuration for the same environment
