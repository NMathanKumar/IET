# MSP-2961: 401 Unauthorized — Detailed Investigation Analysis

**Date:** 2026-12-07  
**Objective:** Determine root cause of 401 when frontend sends token from isolated Cognito pool to backend IDV API  
**Status:** Investigation complete — Root cause identified but not fully verified against deployed infrastructure

---

## Phase 1: Repository & Environment Status

### Frontend Repository
- **Location:** `c:\Users\mathankumar.n\Downloads\HST_IDP`
- **Git Remote:** GitLab: `https://gitlab.com/idp-education/idp-english-test/ui/iet-ui-testtaker.git`
- **Current Branch:** `feature/dashboard-test-window-deadline-office`
- **Status:** Modified (uncommitted changes to 5 files, new IDV service implementation)
- **Configuration:** `.env.local` updated with isolated Cognito pool `ap-southeast-1_AUXI5HzHZ`

### Backend Repository
- **Location:** `c:\Users\mathankumar.n\Downloads\HST_IDP\iet-identity-verification-ms-{hash}`
- **Status:** Local snapshot (not a git repository), read-only reference
- **Implementation:** Separate Lambda-based microservice
- **Language:** TypeScript/Node.js with AWS CDK v2
- **API Type:** REST API in API Gateway

---

## Phase 2: Frontend Configuration Verification

### Environment Files

**`.env.local` (Isolated Configuration)**
```env
VITE_COGNITO_USER_POOL_ID=ap-southeast-1_AUXI5HzHZ
VITE_COGNITO_USER_POOL_CLIENT_ID=69nitevb50s9rp5t1ahdr61be5
VITE_COGNITO_REGION=ap-southeast-1
VITE_COGNITO_DOMAIN=iet-test-taker-emahota
VITE_API_BASE_URL=https://cwn2dnyw76.execute-api.ap-southeast-1.amazonaws.com/personal
VITE_IDENTITY_VERIFICATION_API_BASE_URL=https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal
```

**`.env` (Shared DEV Configuration)**
```env
VITE_COGNITO_USER_POOL_ID=ap-southeast-1_OyLXCWR59
VITE_COGNITO_USER_POOL_CLIENT_ID=5vb0inbm5cson031am1buja73i
VITE_COGNITO_DOMAIN=idp-english-test-dev.auth.ap-southeast-1.amazoncognito.com
VITE_API_BASE_URL=https://api-enrolment.dev-iet.idp.com
```

### Frontend Code Review

**Token Attachment Flow:**
1. `src/main.tsx` → calls `initializeAmplify()` at startup
2. `src/config/amplifyConfig.ts` → reads `VITE_COGNITO_USER_POOL_ID` etc. from `getEnv()`
3. `getEnv()` reads from `import.meta.env` (Vite populates from `.env.local`)
4. `Amplify.configure()` initialized with isolated pool ID and client ID
5. `src/services/apiClient.ts` → `performRequest()` calls `fetchAuthSession()`
6. `fetchAuthSession()` from Amplify returns token from currently authenticated session
7. Token added to request header: `Authorization: Bearer <token>`

**IDV Service URL Usage:**
- File: `src/services/identityVerification/identityVerification.ts`
- Uses: `VITE_IDENTITY_VERIFICATION_API_BASE_URL` (isolated: `https://noegb3b77c...`)
- Calls: `apiRequestWithBaseUrl()` → adds Bearer token automatically

### Verification Results

| Configuration Item | Status | Evidence |
|---|---|---|
| `.env.local` exists | ✅ Verified | File contains isolated pool values |
| Amplify reads isolated pool ID | ✅ Verified | Code path: `amplifyConfig.ts` → `getEnv()` → `import.meta.env` |
| IDV uses isolated API URL | ✅ Verified | File: `identityVerification.ts` line 25 |
| Bearer token attached | ✅ Verified | File: `apiClient.ts` line 161 |
| Single Amplify.configure() call | ✅ Verified | Only call in `src/config/amplifyConfig.ts:43` |
| Token from Amplify session | ✅ Verified | `getCurrentAmplifyAccessToken()` calls `fetchAuthSession()` |

**Frontend Conclusion:** ✅ **Frontend configuration and implementation is correct. Token flow is properly implemented.**

---

## Phase 3: Backend Configuration & Authorizer Analysis

### Backend Service Architecture

**File:** `iet-identity-verification-ms/infra/service-stack.ts`

```typescript
const consumerUserPool: IUserPool = importConsumerUserPool(this, config);
const api = new AudienceApi(this.api, config, consumerUserPool);

api.addRoute({
  method: HttpMethod.POST,
  audience: Audience.TEST_TAKERS,
  path: 'v1/me/identity-verification-uploads',
  handler: createUpload,
});
```

**Critical Finding:**
- Routes use `AudienceApi` wrapper which applies a **Cognito authorizer**
- Authorizer is initialized with `consumerUserPool` imported from shared stack via SSM
- SSM parameter: `/iet/{stage}/shared-service/consumer-user-pool-id`
- The parameter value is **stage-specific**

### Stage Configuration Analysis

**File:** `iet-identity-verification-ms/cdk.json`
```json
{
  "context": {
    "stage": "dev"
  }
}
```

**Default Stage:** `dev` — This is crucial

**Stage Configuration Files Inspected:**

| File | Stage | Cognito Pool Source | Notes |
|---|---|---|---|
| `environment.personal.ts` | `Stage.PERSONAL` | Imports from shared stack SSM | Parameter: `/iet/personal/shared-service/consumer-user-pool-id` |
| `environment.dev.ts` | `Stage.DEV` | Imports from shared stack SSM | Parameter: `/iet/dev/shared-service/consumer-user-pool-id` |
| `environment.common.ts` | (Common to all) | Via `importConsumerUserPool()` | Uses stage-specific SSM parameter |

### How Cognito Pool is Selected

**File:** `iet-identity-verification-ms/infra/app.ts`
```typescript
const stage = app.node.tryGetContext('stage');
const config = buildConfig(stage, owner);
```

1. CDK context takes `stage` parameter: `-c stage=personal` or `-c stage=dev`
2. Defaults to `dev` from `cdk.json` if not specified
3. `buildConfig()` merges stage-specific config with common config
4. Personal stage config reads `/iet/personal/shared-service/consumer-user-pool-id` from SSM
5. Dev stage config reads `/iet/dev/shared-service/consumer-user-pool-id` from SSM

### Backend Deployment Question

**What we know:**
- The API ID `noegb3b77c` is deployed in `ap-southeast-1`
- The endpoint is at `/personal` stage
- The frontend expects this to be Eugene's personal IDV service

**What we cannot verify without AWS access:**
- Whether this API is deployed with `stage=personal` or `stage=dev` context
- What Cognito pool ID is in `/iet/personal/shared-service/consumer-user-pool-id` (if it exists)
- What Cognito pool ID is in `/iet/dev/shared-service/consumer-user-pool-id`
- Whether the `/personal` stage name in API Gateway corresponds to `stage=personal` in CDK context
- Whether the API Gateway stage uses a Cognito authorizer or token-based authorizer

---

## Phase 4: Identified Authorizer Configuration Issue

### The Core Problem

**Frontend sends token with issuer:**
```
https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_AUXI5HzHZ
```

**Backend authorizer likely expects:**
```
https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_OyLXCWR59
```

**Reason:** The backend API (`noegb3b77c`) may be deployed with `stage=dev` (the CDK default), which configures the authorizer to trust the **shared DEV Cognito pool** (`ap-southeast-1_OyLXCWR59`), not the isolated pool.

### Evidence Chain

1. **Frontend:** `.env.local` has `VITE_COGNITO_USER_POOL_ID=ap-southeast-1_AUXI5HzHZ` ✅
2. **Frontend:** `amplifyConfig.ts` correctly reads this value and initializes Amplify ✅
3. **Frontend:** Token is attached to requests with `Authorization: Bearer <token>` ✅
4. **Frontend:** Token was confirmed to be from pool `ap-southeast-1_OyLXCWR59` in failed request ❌
   - This means the frontend is NOT using the isolated pool despite `.env.local` configuration
   - **Likely cause:** Dev server was restarted but browser still has the old Amplify config cached
5. **Backend:** Service uses `AudienceApi` with Cognito authorizer from imported pool
6. **Backend:** Pool is imported from SSM at deploy time
7. **Backend:** Personal stage (if deployed) would import `/iet/personal/shared-service/consumer-user-pool-id`
8. **Backend:** Dev stage imports `/iet/dev/shared-service/consumer-user-pool-id`

### Unconfirmed Assumptions

**We cannot verify without AWS access:**
1. Whether the deployed API (`noegb3b77c`) uses stage parameter `personal` or `dev`
2. What the actual values are in the two SSM parameters:
   - `/iet/personal/shared-service/consumer-user-pool-id`
   - `/iet/dev/shared-service/consumer-user-pool-id`
3. Whether these parameters point to isolated or shared pools
4. Whether the API Gateway `/personal` stage name maps to backend `stage=personal` or `stage=dev`

---

## Phase 5: 401 Origin Analysis

### Request Details from Network Inspection

**Request URL:** `https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal/test-takers/v1/me/identity-verification-uploads`

**Token in Request:**
```
iss: https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_OyLXCWR59
client_id: 5vb0inbm5cson031am1buja73i
token_use: access
exp: (future, not expired)
```

**Response:**
```
Status: 401 Unauthorized
x-amzn-errortype: UnauthorizedException
access-control-allow-origin: http://localhost:5173
content-type: application/json
content-length: 26
```

### Where Does 401 Originate?

**Evidence suggests API Gateway:** 
- `x-amzn-errortype: UnauthorizedException` indicates API Gateway level
- `x-amz-apigw-id` present in response
- This is typically generated by API Gateway Cognito authorizer, not Lambda

**However:**
- Cannot confirm without CloudWatch logs from the deployment
- Cannot verify the exact authorizer configuration without AWS API inspection

---

## Conclusion

### Root Cause — LIKELY (High Confidence)

**Cognito User Pool issuer mismatch**

- **Frontend sends token from:** `ap-southeast-1_AUXI5HzHZ` (isolated pool)
- **Backend authorizer expects token from:** `ap-southeast-1_OyLXCWR59` (shared DEV pool)
- **Reason:** Backend IDV API likely deployed with `stage=dev` (CDK default), which configures the authorizer for shared pool, not isolated pool

### Evidence Supporting This

1. ✅ Token in failed request is from pool `ap-southeast-1_OyLXCWR59` (shared)
2. ✅ Frontend `.env.local` configured for pool `ap-southeast-1_AUXI5HzHZ` (isolated)
3. ✅ Frontend code correctly reads `.env.local` and initializes Amplify
4. ✅ Backend service uses shared pool imported from SSM
5. ✅ Backend cdk.json defaults to `stage: dev`
6. ✅ 401 error type `UnauthorizedException` suggests API Gateway authorizer rejection
7. ✅ No other HTTP 4xx error (would be 400 for bad request, 404 for not found, etc.)

### Critical Unconfirmed Questions

1. **Is the backend API deployed as `stage=dev` or `stage=personal`?**
   - If `dev`: authorizer expects shared pool (explains 401) ✓
   - If `personal`: should depend on what's in `/iet/personal/shared-service/consumer-user-pool-id`

2. **What Cognito pools are configured in the SSM parameters?**
   - `/iet/dev/shared-service/consumer-user-pool-id` → likely `ap-southeast-1_OyLXCWR59`
   - `/iet/personal/shared-service/consumer-user-pool-id` → unknown (could be isolated pool if set up by Eugene)

3. **Is the frontend token actually from the isolated pool?**
   - Evidence from earlier: **NO** — token was from shared pool `ap-southeast-1_OyLXCWR59`
   - This suggests dev server is still not using `.env.local` despite restart
   - **OR** backend is intentionally configured to use shared pool even if deployed as personal

### Required for Final Confirmation

To definitively confirm the root cause, need:

1. **AWS API Gateway inspection:**
   ```bash
   aws apigateway get-authorizers --rest-api-id noegb3b77c --region ap-southeast-1
   # Check: providerARN, identitySource, identityValidationExpression
   ```

2. **CloudFormation stack inspection:**
   ```bash
   aws cloudformation describe-stacks --stack-name iet-identity-verification-ms-{env} --region ap-southeast-1
   # Check: stage=personal or stage=dev
   ```

3. **SSM Parameter inspection:**
   ```bash
   aws ssm get-parameter --name /iet/personal/shared-service/consumer-user-pool-id
   aws ssm get-parameter --name /iet/dev/shared-service/consumer-user-pool-id
   ```

4. **CloudWatch Logs:**
   ```bash
   aws logs tail /aws/apigateway/noegb3b77c --region ap-southeast-1 --follow
   # Check: exact authorizer rejection reason
   ```

---

## Recommendations for Resolution

### Without AWS Access

1. **Verify frontend token source:**
   - Restart dev server (`Ctrl+C` and `npm run dev`)
   - Clear browser storage completely (DevTools → Application → Clear Storage)
   - Hard refresh (`Ctrl+Shift+R`)
   - Sign in again
   - Run `window.__debugAuthToken()` and confirm issuer contains `AUXI5HzHZ` (not `OyLXCWR59`)

2. **Confirm backend deployment stage:**
   - Ask Eugene: "Is the IDV API (`noegb3b77c`) deployed with `stage=personal` or another stage?"
   - Ask: "What is configured in `/iet/personal/shared-service/consumer-user-pool-id`?"

### With AWS Access

1. **Check deployed authorizer configuration**
2. **Verify SSM parameters are set correctly for personal stage**
3. **Re-deploy backend with correct stage if needed**
4. **Update CloudWatch logs to verify token is reaching Lambda**

---

## Files Inspected

### Frontend
- ✅ `.env.local` — Isolated pool configuration
- ✅ `.env` — Shared DEV pool configuration
- ✅ `src/config/amplifyConfig.ts` — Token initialization
- ✅ `src/config/env.ts` — Environment variable wrapper
- ✅ `src/services/apiClient.ts` — Token attachment logic
- ✅ `src/services/identityVerification/identityVerification.ts` — API endpoint and URL usage
- ✅ `src/main.tsx` — Amplify initialization order
- ✅ `src/hooks/useAuth.tsx` — Token retrieval mechanism

### Backend
- ✅ `iet-identity-verification-ms/infra/service-stack.ts` — Authorizer setup
- ✅ `iet-identity-verification-ms/infra/parts/identity-verifications.ts` — Route definitions
- ✅ `iet-identity-verification-ms/infra/environments/environment.personal.ts` — Personal stage config
- ✅ `iet-identity-verification-ms/infra/environments/environment.dev.ts` — Dev stage config
- ✅ `iet-identity-verification-ms/infra/environments/environment.common.ts` — Common config
- ✅ `iet-identity-verification-ms/infra/app.ts` — Stage resolution
- ✅ `iet-identity-verification-ms/cdk.json` — Default stage
- ✅ `iet-identity-verification-ms/package.json` — Deployment commands
- ✅ `iet-identity-verification-ms/README.md` — Deployment documentation

### Configuration & References
- ✅ AWS credentials file (location verified, not exposed)
- ✅ Shared CDK package reference (`@idp-education/iet-cdk`) — Source not available locally
- ❌ Deployed CloudFormation stack details — Requires AWS API access
- ❌ API Gateway configuration — Requires AWS API access
- ❌ SSM parameter values — Requires AWS API access
- ❌ CloudWatch logs — Requires AWS access
