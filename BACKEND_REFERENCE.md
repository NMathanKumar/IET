# Backend Reference: Identity Verification Microservice

**Repo:** `iet-identity-verification-ms`  
**Status:** Read-only reference for frontend integration  
**Language:** TypeScript/Node.js  
**Infrastructure:** AWS Lambda, DynamoDB, S3, EventBridge, SNS/SQS

---

## Architecture Overview

### Directory Structure
```
iet-identity-verification-ms/
├── contracts/                 # Event contracts (AsyncAPI)
│   ├── README.md             # Event rules and schema
│   └── asyncAPI.yaml         # Published & consumed events
├── openapi/
│   └── openapi.yaml          # REST API contract (auto-generated)
├── src/
│   ├── api/                  # HTTP handlers
│   ├── identity-verification/ # Core logic
│   │   ├── decision.ts       # Verification outcome logic
│   │   ├── images.ts         # S3 image handling
│   │   └── regula.ts         # Regula integration
│   ├── models/
│   │   └── dynamodb.ts       # DynamoDB client & utils
│   ├── events/               # Event publishing
│   └── helper/               # Utilities (HTTP errors, etc.)
├── infra/                     # CDK infrastructure
└── test/                      # Unit & integration tests
```

---

## REST API Endpoints

### POST `/test-takers/v1/me/identity-verification-uploads`
**Purpose:** Create presigned S3 forms for document and portrait upload

**Request:**
```json
{
  "enrolmentId": "uuid"
}
```

**Response (201):**
```json
{
  "uploadId": "uuid",
  "documentUpload": {
    "presignedUrl": "https://s3.amazonaws.com/bucket/key",
    "fields": {
      "Content-Type": "image/jpeg",
      "bucket": "...",
      "key": "uploads/...document.jpg",
      "Policy": "...",
      "X-Amz-Algorithm": "...",
      "X-Amz-Credential": "...",
      "X-Amz-Date": "...",
      "X-Amz-Security-Token": "...",
      "X-Amz-Signature": "..."
    }
  },
  "portraitUpload": {
    "presignedUrl": "...",
    "fields": { ... }
  },
  "expiresOn": "2026-12-04T07:30:00Z"
}
```

**Error Responses:**
- `400`: Invalid request (validation)
- `401`: Not authenticated
- `404`: Enrolment not found or belongs to another user
- `409`: Cannot verify in current state (e.g., already verified)
- `422`: Body not valid JSON

**Authentication:** Bearer token (Cognito access token)

**Flow:**
1. Frontend calls this endpoint
2. Backend validates enrolment exists and is paid (`payment.status === COMPLETED`)
3. Backend generates presigned S3 forms for document and portrait
4. Frontend uses `uploadId` for the next verification call

---

### POST `/test-takers/v1/me/identity-verifications`
**Purpose:** Submit identity verification after uploading images to S3

**Request:**
```json
{
  "enrolmentId": "uuid",
  "uploadId": "uuid"  // from createUploadForms response
}
```

**Response (201):**
```json
{
  "id": "uuid (verification ID)",
  "enrolmentId": "uuid",
  "userProfileId": "uuid",
  "status": "VERIFIED" | "FAILED" | "PENDING_REVIEW",
  "reasonCode": "DOCUMENT_NOT_GENUINE" | "DOCUMENT_EXPIRED" | "FACE_NOT_MATCHED" | "CHECK_NOT_DONE" | "NAME_MISMATCH" | "DATE_OF_BIRTH_MISMATCH",
  "documentStatus": "PROCESSED",
  "documentOverallStatus": 0 | 1 | 2,
  "documentFields": {
    "Document Number": "123456",
    ...
  },
  "faceMatchStatus": "MATCHED" | "NOT_MATCHED",
  "faceMatchSimilarity": 95.5,  // 0..100
  "createdAt": "2026-12-04T07:21:59Z",
  "updatedAt": "2026-12-04T07:21:59Z",
  "portraitS3Bucket": "bucket-name",
  "portraitS3Key": "uploads/enrolmentId/uploadId.jpg",
  "matched": true,  // true iff status === VERIFIED
  "attemptsRemaining": 2,  // max 3 attempts
  "threshold": 75  // face match threshold sent to Regula
}
```

**Status Meanings:**
- `VERIFIED`: Document is genuine, not expired, face matches, name and DOB match profile → test taker can take exam
- `FAILED`: Document/face check failed; retries allowed → show failure reason; offer retry (if attempts remain)
- `PENDING_REVIEW`: Person reviews (3rd failed attempt, name/DOB mismatch, or face comparison failed) → show pending state

**Error Responses:**
- `400`: Invalid request
- `401`: Not authenticated
- `404`: Enrolment not found or belongs to another user
- `409`: Cannot verify in current state
- `422`: Body not valid JSON
- `502`: Regula (external service) failed

**Authentication:** Bearer token

**Key Rules:**
- Max 3 attempts per enrolment (checked via `previousAttemptCount`)
- 3rd failed attempt → `PENDING_REVIEW` (person decides)
- Name match: every word of profile name must be on document (case/diacritics ignored)
- Document not read (no document on image, no name, no DOB) → `422` (not an attempt)
- Selfie stored in S3 for 90 days after verification

---

## S3 Image Upload

**Flow:**
1. Frontend receives presigned form from `createUploadForms`
2. Frontend builds multipart/form-data:
   - Add all fields from presigned form (in order)
   - Append `file` field with image
3. Frontend POSTs directly to `presignedUrl` (no API client, direct S3)
4. S3 accepts if:
   - File is JPEG only
   - Max 10 MB
   - All form fields are correct

**Location:**
- Document: `s3://bucket/uploads/{enrolmentId}/{uploadId}/document.jpg`
- Portrait (selfie): `s3://bucket/uploads/{enrolmentId}/{uploadId}/portrait.jpg`

---

## Verification Decision Logic

**File:** `src/identity-verification/decision.ts`

### Outcome Rules
```
1. Document must be readable (image has document, name, DOB)
   → If not: 422 (not an attempt)

2. If readable:
   a. Document expired? → FAILED (DOCUMENT_EXPIRED)
   b. Document not genuine? → FAILED (DOCUMENT_NOT_GENUINE)
   c. Face not matched? → FAILED (FACE_NOT_MATCHED)
   d. Face comparison not done? → PENDING_REVIEW (CHECK_NOT_DONE)
   e. Name doesn't match? → PENDING_REVIEW (NAME_MISMATCH)
   f. DOB doesn't match? → PENDING_REVIEW (DATE_OF_BIRTH_MISMATCH)
   g. All pass? → VERIFIED

3. If FAILED:
   - If this is the 3rd attempt (previousAttemptCount + 1 >= MAX_ATTEMPTS):
     → Promote to PENDING_REVIEW (keep reason code)
   - Otherwise: return FAILED as-is
```

**MAX_ATTEMPTS = 3**

**Name Matching:**
- Compare profile name (givenName + familyName) against document names
- Every word in profile must appear in document names
- Case-insensitive, diacritics-normalized
- Document can have extra words (middle names)

---

## Event Contracts (Integration Bus)

### Published: `IdentityVerificationChanged`
**When:** After `POST /identity-verifications` completes (always, success or error)

**Schema (detail-type: `IdentityVerificationChanged`):**
```json
{
  "source": "iet-identity-verification-ms",
  "detail-type": "IdentityVerificationChanged",
  "detail": {
    "metadata": {
      "eventId": "uuid",
      "region": "ap-southeast-1",
      "timestamp": "2026-12-04T07:21:59Z"
    },
    "payload": {
      "id": "uuid (uploadId)",
      "enrolmentId": "uuid",
      "userProfileId": "uuid",
      "status": "VERIFIED" | "FAILED" | "PENDING_REVIEW",
      "reasonCode": "...",
      "matched": true | false,
      "faceMatchSimilarity": 95.5,
      "portraitS3Bucket": "bucket-name",
      "portraitS3Key": "uploads/enrolmentId/uploadId.jpg",
      "attemptsRemaining": 2,
      "createdAt": "2026-12-04T07:21:59Z"
    }
  }
}
```

**Consumer:** `iet-enrolment-ms` (saves result to enrolment)

**Key Points:**
- No personal data (no names, no document fields, no enrolment copy)
- `metadata.eventId` same for retried events (idempotent)
- Selfie stored 90 days, then deleted
- Bus can deliver more than once

### Consumed: `EnrolmentChanged`
**From:** `iet-enrolment-ms`

**Triggers:** When enrolment is created, updated, or payment completed

**Used for:** Syncing enrolment data (ID, user profile name/DOB) so IDV knows who it's verifying

---

## Data Model: IdentityVerification

**Storage:** DynamoDB table `iet-identity-verification-ms-verifications-{env}`

**Attributes:**
```typescript
{
  id: string (uuid);                    // partition key: verification ID (= uploadId)
  enrolmentId: string (uuid);           // sort key
  userProfileId: string (uuid);
  status: 'VERIFIED' | 'FAILED' | 'PENDING_REVIEW';
  reasonCode?: string;
  documentStatus: 'PROCESSED';
  documentOverallStatus: 0 | 1 | 2;     // from Regula
  documentFields: Record<string, string>;
  faceMatchStatus: 'MATCHED' | 'NOT_MATCHED';
  faceMatchSimilarity: number (0..100);
  createdAt: string (ISO-8601 UTC);
  updatedAt: string (same as createdAt: immutable);
  portraitS3Bucket: string;
  portraitS3Key: string;
  matched: boolean;                     // true iff status === VERIFIED
  attemptsRemaining: number;
  threshold: number (75);
}
```

---

## External Dependencies

### Regula (Face & Document Verification)
- **Purpose:** Scan document, extract fields, compare faces
- **API:** REST (details in `src/identity-verification/regula.ts`)
- **Inputs:** Image URLs (from S3), threshold (75)
- **Outputs:** `DocumentCheck` (readability, expiry, genuineness, face match, fields)
- **Error Handling:** `502` to caller, no verification saved, no event published

### AWS S3
- **Bucket:** `iet-identity-verification-ms-verification-images-{env}`
- **Objects:** Presigned forms for upload, stored images
- **Permissions:** Lambda has `s3:PutObject`, frontend gets presigned POST URL
- **Lifecycle:** Images deleted after 90 days

### DynamoDB
- **Table:** `iet-identity-verification-ms-verifications-{env}`
- **Streams:** Trigger to SNS for event publishing
- **Keys:** `id` (partition), `enrolmentId` (sort)

### SNS / EventBridge
- **Topic:** `iet-identity-verification-ms-events-{env}`
- **Events:** `IdentityVerificationChanged` → enrolment service
- **Idempotency:** `metadata.eventId` deduplicates retries

---

## Frontend Integration Checklist

✅ **API Endpoints to Call:**
- `POST /test-takers/v1/me/identity-verification-uploads` → get presigned forms
- `POST /test-takers/v1/me/identity-verifications` → submit verification

✅ **Authentication:**
- Use Amplify `fetchAuthSession()` to get access token
- Send as `Authorization: Bearer {token}`

✅ **Image Upload:**
- Receive presigned form from API
- Build multipart/form-data with form fields + image file
- POST directly to S3 (not through API)
- File: JPEG only, max 10 MB

✅ **Verification Statuses:**
- `VERIFIED`: Test taker can proceed to exam
- `FAILED`: Show reason code; offer retry if attempts remain
- `PENDING_REVIEW`: Show pending message; no retry allowed

✅ **Error Handling:**
- `400`: Show validation error
- `401`: Redirect to sign in
- `404`: Show "enrolment not found" (should not happen)
- `409`: Show "cannot verify in this state"
- `422`: Show "invalid images" (not an attempt)
- `502`: Show "service error; try later"

✅ **API Error Response Format:**
```json
{
  "message": "Human-readable error",
  "code": "ERROR_CODE" (optional, machine-readable),
  "errors": ["field validation errors"] (for 400 only)
}
```

---

## Important Notes for Frontend

1. **Presigned Forms Expire:** Call `createUploadForms` → `createUploadForms` → `submitVerification` within the `expiresOn` window (typically 15 min)

2. **No Automatic Retry on 502:** 502 means Regula failed; frontend should show error and let user retry manually

3. **Attempt Limit:** Max 3 attempts per enrolment; 3rd failure automatically escalates to `PENDING_REVIEW` (no manual retry)

4. **Document Read Check:** 422 indicates image quality (no document, no name, no DOB); not an attempt, can retry immediately

5. **Name Matching is Flexible:** Document can have middle names; order doesn't matter; case/diacritics ignored

6. **Selfie Stored 90 Days:** `portraitS3Key` points to S3 bucket for 90 days, then deleted by lifecycle policy

7. **No Manual Backend Changes Needed:** Frontend uses published API; contract is stable

---

**Last Updated:** Dec 4, 2026  
**Contract Version:** 0.1.0  
**Generated from OpenAPI:** `iet-identity-verification-ms/openapi/openapi.yaml`
