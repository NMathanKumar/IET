# Inspection Findings: MSP-2919 Frontend Implementation Review

**Review Date:** December 4, 2026  
**Reviewer:** Kiro (Read-Only Inspection)  
**Repository:** HST_IDP (iet-ui-testtaker), frontend only  
**Status:** No changes made; findings only

---

## Overview

Completed detailed inspection of:
1. ✅ `src/services/apiClient.ts` — API client core logic
2. ✅ `src/services/identityVerification/identityVerification.ts` — IDV service layer
3. ✅ `src/services/enrolment/types/identityVerification.types.ts` — Type definitions
4. ✅ `src/pages/CheckInIdentity/CheckInIdentity.tsx` — UI component
5. ✅ `tests/services/identityVerification/identityVerification.test.ts` — Test suite

**Compared Against:** Backend `iet-identity-verification-ms` OpenAPI v0.1.0 contract

---

## Key Findings

### ✅ Core Implementation: CORRECT (10/10 points)

**All fundamental requirements met:**

| Item | Status | Evidence |
|------|--------|----------|
| POST `/identity-verification-uploads` | ✅ Correct | Service line 48, `'POST'` method, correct path |
| POST `/identity-verifications` | ✅ Correct | Service line 72, `'POST'` method, correct path |
| Request body types | ✅ Correct | Both `enrolmentId` and `uploadId` required |
| Response types | ✅ Correct | All 15 fields in `VerificationStatus` captured |
| Bearer token auth | ✅ Correct | Amplify `fetchAuthSession()` integration |
| S3 multipart upload | ✅ Correct | FormData with correct field order |
| File field name | ✅ Correct | `formData.append('file', imageFile)` |
| JPEG validation | ✅ Correct | `['image/jpeg', 'image/jpg']` enforced |
| 10 MB limit | ✅ Correct | `MAX_FILE_SIZE_BYTES` = 10 * 1024 * 1024 |
| Error handling | ✅ Correct | `ApiError` catches 400, 401, 404, 409, 422, 502 |

**Type System: 100% Complete**
- ✅ `VerifyIdentityRequest` — 2 fields, exact match
- ✅ `IdentityVerificationUpload` — 4 fields, all present
- ✅ `IdentityVerificationUploadForm` — 2 fields, correct
- ✅ `VerificationStatus` — 15 fields, all present
- ✅ `IdentityVerificationStatus` enum — 3 values, exact match
- ✅ `FaceMatchStatus` enum — 2 values, exact match

---

### ⚠️ Missing Frontend Behaviour: 3 Issues Identified

#### Issue #1: No Distinct UI for FAILED vs PENDING_REVIEW

**Problem:**
- Backend returns 3 distinct statuses with different meanings
- Frontend treats all identically → navigates to dashboard regardless
- User can't distinguish retry-able failure from pending review

**Backend Contract:**
- `VERIFIED` → Document valid, test taker can proceed
- `FAILED` (with `reasonCode`) → Retry allowed if attempts remain
- `PENDING_REVIEW` (with `reasonCode`) → Person reviews, no retry allowed

**Current Frontend (CheckInIdentity.tsx, lines 220-237):**
```typescript
const verificationResult = await submitVerification(...);
setVerificationStatus(verificationResult);

if (verificationResult.status === IdentityVerificationStatus.VERIFIED) {
  completeCheckIn(enrolmentId);
}

navigate('/dashboard', { replace: true });  // ALL STATUSES → DASHBOARD
```

**What's Missing:**
- ❌ No UI branch for `FAILED` status
- ❌ No UI branch for `PENDING_REVIEW` status
- ❌ No display of `reasonCode` (e.g., "FACE_NOT_MATCHED", "NAME_MISMATCH")
- ❌ No conditional navigation (should stay on page for FAILED/PENDING_REVIEW)
- ❌ No retry offer for FAILED status

**Impact:** High (user experience degraded, confused about next steps)

**Severity:** Medium (doesn't break functionality, but affects usability)

---

#### Issue #2: Attempt Limit Not Displayed or Enforced

**Problem:**
- Backend returns `attemptsRemaining: number (0-3)`
- Frontend ignores this field completely
- User unaware of attempt limit
- Retry button always enabled, even when attempts exhausted

**Backend Behavior:**
- Max 3 attempts per enrolment
- 3rd failed attempt → automatic `PENDING_REVIEW` (escalation)
- `attemptsRemaining: 0` → no more attempts possible
- Backend enforces; frontend should display and honor

**Current Frontend:**
```typescript
// No state for attemptsRemaining
// No display of attempt count
// No button disable logic based on attempts
// No feedback when user exhausts attempts
```

**What's Missing:**
- ❌ No `attemptsRemaining` state variable
- ❌ No display of remaining attempts
- ❌ No button disable when `attemptsRemaining === 0`
- ❌ No warning message before final attempt
- ❌ No explanation when escalated to `PENDING_REVIEW` (3rd failure)

**Impact:** High (user experience, confusion about attempt limits)

**Severity:** Medium (backend enforces the limit, frontend just doesn't reflect it)

---

#### Issue #3: Error Codes Not Utilized (Low Priority)

**Problem:**
- Backend returns machine-readable `code` and `validationErrors` array
- Frontend only displays generic message text
- Error messages lack specificity

**Backend Contract:**
```json
// 400 Validation Error
{
  "errors": ["enrolmentId must be a valid UUID", "enrolmentId is required"]
}

// 409 Conflict
{
  "code": "PURCHASE_LIMIT_REACHED",
  "message": "...",
  "nextEligibleAt": "2026-12-31T23:59:59Z"
}

// Error Response
{
  "message": "Human-readable error",
  "code": "OPTIONAL_ERROR_CODE"
}
```

**Current Frontend (CheckInIdentity.tsx, lines 240-247):**
```typescript
catch (error: any) {
  if (error instanceof ApiError) {
    setUploadError(error.message);  // Message only, ignores code and validationErrors
  } else if (error instanceof Error) {
    setUploadError(error.message);
  } else {
    setUploadError('Identity verification failed. Please try again.');
  }
}
```

**What's Missing:**
- ⚠️ Not using `ApiError.code` for specific error handling
- ⚠️ Not displaying `ApiError.validationErrors` array
- ⚠️ Not extracting `nextEligibleAt` for purchase limit cases
- ⚠️ Generic error message instead of detailed one

**Impact:** Low (messages are still readable and functional)

**Severity:** Low (nice-to-have for better UX, not a blocker)

---

### ✅ Correctly Implemented: Everything Else

| Feature | Status | Notes |
|---------|--------|-------|
| POST methods | ✅ Both endpoints POST | No GET assumptions |
| Authentication | ✅ Bearer token via Amplify | Correctly integrated |
| S3 Direct Upload | ✅ Multipart/form-data | Field order preserved |
| File Validation | ✅ JPEG, 10 MB max | Enforced client-side |
| Error Catching | ✅ All status codes | 400, 401, 404, 409, 422, 502 |
| Type Safety | ✅ 100% coverage | All 11 types correct |
| No Undocumented APIs | ✅ No GET endpoints assumed | Only documented endpoints used |
| No Status Polling | ✅ Single POST, response has result | No automatic retry loops |
| Test Coverage | ✅ 15+ test cases | createUploadForms, submitVerification, uploadToS3 |

---

## Code Quality Assessment

### Strengths

1. ✅ **Type Safety:** Full TypeScript, generated from OpenAPI
2. ✅ **Authentication:** Proper Amplify integration with fallback
3. ✅ **Error Handling:** Comprehensive `ApiError` class with status/code/message
4. ✅ **Separation of Concerns:** Service layer isolated from UI
5. ✅ **Testing:** Unit tests cover happy path and all error codes
6. ✅ **Documentation:** JSDoc comments on functions
7. ✅ **Configuration:** Environment-driven API base URL with smart fallback

### Weaknesses

1. ⚠️ **Incomplete UI Logic:** Missing status-based branching
2. ⚠️ **No Attempt Tracking:** UI doesn't reflect backend limits
3. ⚠️ **Generic Error Messages:** Code/validation details ignored
4. ⚠️ **Limited Test Coverage:** No tests for FAILED/PENDING_REVIEW scenarios
5. ⚠️ **No E2E Tests:** No integration tests with mock backend

---

## Technical Details

### Authentication Flow (Correct)

```
1. CheckInIdentity calls submitVerification()
2. submitVerification() calls apiRequestWithBaseUrl()
3. apiRequestWithBaseUrl() calls performRequest()
4. performRequest() calls getCurrentAmplifyAccessToken()
5. Amplify returns JWT access token
6. Token added to request header: Authorization: Bearer <token>
7. Backend validates token, allows request
```

**Result:** ✅ Correct bearer token injection

---

### S3 Upload Flow (Correct)

```
1. CheckInIdentity calls createUploadForms()
2. API returns presigned forms with fields (Policy, Signature, etc.)
3. CheckInIdentity calls uploadToS3() twice (document + portrait)
4. uploadToS3() builds FormData:
   - Adds all fields from presigned form (unchanged)
   - Adds file as 'file' field (last)
   - POSTs directly to S3 (not through API)
5. S3 accepts if file is JPEG and ≤10 MB
6. S3 responds 200 OK
```

**Result:** ✅ Correct presigned form handling

---

### Error Handling Flow (Partial)

```
Success Path:
  ✅ POST returns 201 with VerificationStatus
  ✅ All 15 response fields captured
  ✅ Type-safe access to result

Error Path (Complete):
  ✅ HTTP error (400, 401, 404, 409, 422, 502) thrown as ApiError
  ✅ ApiError captures status, statusText, message
  ✅ ApiError captures code (unused), validationErrors (unused)
  ⚠️ Only message displayed to user
  ⚠️ Code and validationErrors ignored

Status Handling (Incomplete):
  ✅ VERIFIED → completeCheckIn(), navigate to dashboard
  ❌ FAILED → no distinct handling, navigates to dashboard anyway
  ❌ PENDING_REVIEW → no distinct handling, navigates to dashboard anyway
```

**Result:** ⚠️ Partial (happy path correct, error/status branches incomplete)

---

## Existing vs Missing Behaviour Matrix

| Behaviour | Backend | Frontend | Status |
|-----------|---------|----------|--------|
| POST to upload endpoint | ✅ | ✅ | ✅ |
| POST to verification endpoint | ✅ | ✅ | ✅ |
| Bearer token injection | ✅ | ✅ | ✅ |
| S3 presigned form handling | ✅ | ✅ | ✅ |
| VERIFIED status → proceed | ✅ | ✅ | ✅ |
| FAILED status → show error, offer retry | ✅ | ❌ | ⚠️ |
| PENDING_REVIEW status → show pending | ✅ | ❌ | ⚠️ |
| Display reasonCode | ✅ | ❌ | ⚠️ |
| Display attemptsRemaining | ✅ | ❌ | ❌ |
| Disable retry when attempts = 0 | ✅ | ❌ | ❌ |
| Error code handling (PURCHASE_LIMIT_REACHED) | ✅ | ❌ | ⚠️ |
| Validation error display | ✅ | ❌ | ⚠️ |

---

## No Breaking Issues Identified

✅ **No type mismatches found**  
✅ **No authentication failures**  
✅ **No S3 integration blockers**  
✅ **No undocumented API assumptions**  
✅ **No breaking changes to existing code**  
✅ **No data integrity issues**

---

## Recommendation

### Proceed with MSP-2919 Implementation

**Current State:**
- ✅ Core implementation is correct (API calls, types, auth, S3)
- ⚠️ UI handling is incomplete (missing status branches and attempt display)
- ✅ No breaking issues or data integrity problems

**Next Steps:**

1. **Implement Issue #1 (High Priority):**
   - Add `switch` statement for 3 statuses
   - Add error state for FAILED (allow retry)
   - Add pending state for PENDING_REVIEW (disable retry)
   - Display `reasonCode` to user

2. **Implement Issue #2 (High Priority):**
   - Add `attemptsRemaining` state
   - Display remaining attempts
   - Disable retry button when attempts exhausted
   - Show warning on final attempt

3. **Implement Issue #3 (Low Priority - Optional):**
   - Add code-aware error handling
   - Display validation errors as list
   - Extract and format `nextEligibleAt` for purchase limits

4. **Add Missing Tests:**
   - Test FAILED status scenario
   - Test PENDING_REVIEW status scenario
   - Test attempt limit enforcement
   - Test error code handling

5. **Integration Testing:**
   - Test full flow with real IDV API
   - Verify all 3 statuses end-to-end
   - Verify attempt limits work
   - Verify error messages display correctly

**Estimated Effort:** 8-11 hours (implementation + testing)

**Risk Level:** Low (changes are additive; existing functionality unaffected)

---

## Files Under Review (No Changes Made)

1. ✅ `src/services/apiClient.ts` — Read-only
2. ✅ `src/services/identityVerification/identityVerification.ts` — Read-only
3. ✅ `src/services/enrolment/types/identityVerification.types.ts` — Read-only
4. ✅ `src/pages/CheckInIdentity/CheckInIdentity.tsx` — Read-only
5. ✅ `tests/services/identityVerification/identityVerification.test.ts` — Read-only
6. ✅ Backend reference directory — Read-only

**Staged Work:** ✅ Preserved (no modifications, commits, or pushes)

---

**Report Completed:** December 4, 2026  
**Reviewer:** Kiro  
**Status:** Ready for implementation planning
