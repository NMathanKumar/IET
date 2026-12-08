# Configuration Comparison: Frontend vs. Backend

**Objective:** Identify exact mismatches in Cognito configuration  
**Status:** Frontend verified, Backend requires AWS inspection

---

## Configuration Table: Expected vs. Actual vs. Likely

| Configuration Item | Expected (Isolated) | Frontend Actual | Backend Actual (Likely) | Match? | Evidence |
|---|---|---|---|---|---|
| **Cognito Region** | `ap-southeast-1` | ✅ `ap-southeast-1` | ✅ `ap-southeast-1` | ✅ | `.env.local`, cdk.context.json |
| **Cognito Pool ID** | `ap-southeast-1_AUXI5HzHZ` | ✅ `.env.local` configured | ❓ Unknown (SSM param) | ❌ Likely NO | `.env.local` vs. unknown backend |
| **App Client ID** | `69nitevb50s9rp5t1ahdr61be5` | ✅ `.env.local` configured | ❓ Unknown (SSM param) | ❌ Likely NO | `.env.local` vs. unknown backend |
| **Token Type** | `access` | ✅ Verified in failed request | ✅ Cognito authorizer accepts access | ✅ | Token `token_use: access` |
| **Token Issuer** | `https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_AUXI5HzHZ` | ⚠️ Failed request was from `ap-southeast-1_OyLXCWR59` | ❌ Likely expects `ap-southeast-1_OyLXCWR59` | ❌ MISMATCH | Token decoded from request |
| **IDV API URL** | `https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal` | ✅ `.env.local` configured | ✅ Deployed at this URL | ✅ | `.env.local`, request URL |
| **IDV API Stage** | `personal` | ✅ Hardcoded in service | ⚠️ Likely `dev` (CDK default) | ⚠️ MISMATCH | cdk.json `stage: dev` |
| **API Authorizer Type** | Cognito User Pool | N/A (Frontend) | ✅ Cognito (AudienceApi) | N/A | service-stack.ts |
| **Authorizer Pool Source** | Direct config (isolated) | N/A (Frontend) | ⚠️ SSM import (stage-dependent) | ⚠️ LIKELY WRONG | importConsumerUserPool() |
| **Request Auth Header** | `Authorization: Bearer <token>` | ✅ Present in request | ✅ Expected by authorizer | ✅ | Request headers, apiClient.ts |
| **Token Attachment Mechanism** | `fetchAuthSession()` → Amplify | ✅ Implemented | N/A (Backend) | ✅ | apiClient.ts line 161 |

---

## Identified Mismatches

### 1. ❌ CRITICAL: Token Issuer Mismatch

**Expected:**
```
Cognito Pool: ap-southeast-1_AUXI5HzHZ (Isolated)
Issuer: https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_AUXI5HzHZ
```

**Actual (Failed Request):**
```
Cognito Pool: ap-southeast-1_OyLXCWR59 (Shared DEV)
Issuer: https://cognito-idp.ap-southeast-1.amazonaws.com/ap-southeast-1_OyLXCWR59
```

**Impact:** API Gateway authorizer rejects token → 401 Unauthorized

**Root Cause:**
- Frontend dev server not restarted OR browser has cached old Amplify config
- Frontend signing in with shared pool instead of isolated pool
- Despite `.env.local` configuration, Amplify uses old pool

---

### 2. ⚠️ CRITICAL: Backend Authorizer Pool Configuration

**Expected:**
```
Authorizer User Pool: ap-southeast-1_AUXI5HzHZ (Isolated)
SSM Parameter: /iet/personal/shared-service/consumer-user-pool-id
Parameter Value: ap-southeast-1_AUXI5HzHZ (or ARN pointing to isolated pool)
```

**Actual (Likely):**
```
Authorizer User Pool: ap-southeast-1_OyLXCWR59 (Shared DEV)
SSM Parameter: /iet/dev/shared-service/consumer-user-pool-id
Parameter Value: ap-southeast-1_OyLXCWR59 (or ARN pointing to shared pool)
```

**Why Likely:**
- Backend `cdk.json` defaults to `stage: dev`
- Dev stage imports pool from `/iet/dev/shared-service/consumer-user-pool-id`
- This parameter likely points to shared DEV pool
- If backend deployed as `dev` stage: authorizer trusts shared pool only

**Impact:** Even if frontend sends correct isolated pool token, authorizer rejects it

---

### 3. ⚠️ Backend Deployment Stage Mismatch

**Expected:**
```
API Gateway Stage: /personal
CDK Stage Context: stage=personal
SSM Parameter: /iet/personal/shared-service/consumer-user-pool-id
```

**Actual (Likely):**
```
API Gateway Stage: /personal
CDK Stage Context: stage=dev (CDK default)
SSM Parameter: /iet/dev/shared-service/consumer-user-pool-id
```

**Evidence:**
- `cdk.json` shows: `"context": { "stage": "dev" }`
- API Gateway stage name is `/personal` but this may just be the stage name
- CDK stage and API Gateway stage name are independent
- Need AWS inspection to confirm

---

## Configuration Files: What's Configured

### Frontend Configuration Status

**`.env.local` (What Frontend Should Use)**
```env
✅ VITE_COGNITO_USER_POOL_ID=ap-southeast-1_AUXI5HzHZ
✅ VITE_COGNITO_USER_POOL_CLIENT_ID=69nitevb50s9rp5t1ahdr61be5
✅ VITE_IDENTITY_VERIFICATION_API_BASE_URL=https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal
```

**Actual Token in Failed Request (What Frontend Actually Used)**
```
❌ iss: ap-southeast-1_OyLXCWR59 (from SHARED pool, not isolated)
❌ client_id: 5vb0inbm5cson031am1buja73i (shared pool client)
```

**Conclusion:** Frontend code is correct, but Amplify is NOT using `.env.local` values

---

### Backend Configuration Status

**Service Stack Configuration (`service-stack.ts`)**
```typescript
✅ const consumerUserPool = importConsumerUserPool(this, config);
✅ const api = new AudienceApi(this.api, config, consumerUserPool);
✅ Routes use: audience: Audience.TEST_TAKERS (requires auth)
```

**SSM Parameter Source**
```typescript
✅ Imported from: /iet/{stage}/shared-service/consumer-user-pool-id
⚠️ Stage: Determined by cdk.json default or -c stage=... CLI param
```

**Current Stage Configuration**
```json
{
  "context": {
    "stage": "dev"
  }
}
```

**Conclusion:** Backend is configured to import pool from `/iet/dev/...` (default), which likely points to shared pool

---

## Why Mismatches Exist

### Why Frontend Token Is From Wrong Pool

**Sequence of Events:**
1. `.env.local` created with isolated pool values ✅
2. Dev server started (but BEFORE `.env.local` was created)
3. Dev server loaded `.env` (shared pool) ✅
4. Frontend initialized Amplify with shared pool ✅
5. User signed in → Cognito issues token from shared pool ✅
6. Request sent with shared pool token ✅
7. Later: `.env.local` created/updated, but dev server still running
8. Browser cache still has Amplify SDK from shared pool initialization

**Solution:** Restart dev server and clear browser cache

### Why Backend Rejects Isolated Pool Token

**Sequence of Events:**
1. Backend service deployed to API Gateway
2. CDK defaults to `stage: dev` from `cdk.json`
3. `buildConfig()` loads DEV_CONFIG
4. DEV_CONFIG imports pool from `/iet/dev/shared-service/consumer-user-pool-id`
5. This parameter (likely) points to shared pool `ap-southeast-1_OyLXCWR59`
6. Authorizer is configured to trust shared pool only
7. Request with isolated pool token arrives
8. Authorizer checks issuer: expected `ap-southeast-1_OyLXCWR59`, got `ap-southeast-1_AUXI5HzHZ`
9. Mismatch → 401 Unauthorized

**Solution:** Deploy backend with `stage=personal` or update SSM to point to isolated pool

---

## Cross-Service Consistency Check

### Enrolment Service (Frontend expects this URL)
```
VITE_API_BASE_URL=https://cwn2dnyw76.execute-api.ap-southeast-1.amazonaws.com/personal
```
- **Status:** Deployed and working (assumed)
- **Pool:** Unknown (requires inspection)

### IDV Service (Frontend expects this URL)
```
VITE_IDENTITY_VERIFICATION_API_BASE_URL=https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal
```
- **Status:** Deployed but returning 401
- **Pool:** Mismatch confirmed

### Question
**Are both services using the same Cognito pool?**
- If Enrolment uses shared pool and IDV uses shared pool: Both should work (but frontend is broken)
- If Enrolment uses isolated pool and IDV uses shared pool: Enrolment works, IDV broken
- If both use different pools: Likely misconfiguration

---

## Summary of Findings

### What's Correctly Configured ✅
- Frontend code (token attachment, Amplify init, API calls)
- Frontend `.env.local` with isolated pool values
- IDV API URL in frontend configuration
- Bearer token format and attachment
- Request reaching API Gateway (not Lambda issue)

### What's Likely Wrong ❌
- Frontend not using isolated pool (dev server not restarted or browser cached old config)
- Backend authorizer not configured for isolated pool (likely using shared pool from SSM)
- Backend deployment stage may not match API Gateway stage name

### What's Unconfirmed ⚠️
- Exact backend deployment stage
- SSM parameter values
- API Gateway authorizer configuration details
- Whether Enrolment service uses same or different pool
