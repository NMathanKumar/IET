# Design: Test Taker and RO Business Rules

## 1. Status and intent
This is a product-aligned reference design. Engineering must map it to the existing repository, stack, persistence model and naming conventions before implementation. Do not introduce a new framework.

## 2. Mapping to this codebase
**Completed for non-Phase-5 scope plus reopened Phase 5 (`T28–T33`) classification and `FE READY` Results hardening. Cross-repo product/API sign-off remains open where noted below and in `decisions.md`.**

> **Documentation note (latest review):** "Completed" above describes the documentation and FE mapping work only. No decision `DEC-01`–`DEC-11` has FE, BE and Product sign-off, and `T3` remains an open manual checkpoint. `D:\HST` and `D:\iet-enrolment-ms` are earlier authors' local paths that do not exist on the machine used for the latest review; backend references below could not be re-verified. All test counts and results quoted in this document are earlier recorded claims that were not reproduced and are not tied to a verified commit SHA (see `verification.md`). The branch is `feature/test-taker-business-rules-fe`.

### 2.1 Architecture, Conventions & Ownership Boundary (`iet-ui-testtaker` / `D:\HST`)

- **Repository scope:** `D:\HST` (`iet-ui-testtaker`) is the React 18.2 + TypeScript 5.4 + Vite 6.4 Test Taker SPA. Server-side rule evaluation, DynamoDB persistence/locking, Stripe Checkout Session creation & webhooks, OpenAPI/Zod generation (`D:\iet-enrolment-ms\tools\generate-openapi.ts`), lifecycle transitions, and Recognising Organisations (RO) portals live outside this repository (`D:\iet-enrolment-ms` inspected read-only; RO portal repositories outside workspace).
- **Existing FE layers & conventions:**
  - **Config & injectable clock/env helpers:** `src/config/env.ts` (`getEnv`, `VITE_MIN_TEST_TAKER_AGE_YEARS`, `VITE_API_BASE_URL`), `src/utils/ageEligibility.ts` (accepts optional `referenceDate: Date`), `src/utils/paymentErrors.ts` (`getTestWindowStatus` accepts optional `now: Date`).
  - **API transport:** `src/services/apiClient.ts` (`apiRequest`, `apiGet`, `apiPost`, `apiPatch`, `apiPut`, `apiDelete`, `ApiError` extracting `status`, `code`, `title`, `nextEligibleAt`, `validationErrors`). *(Legacy `src/services/types/api.types.ts` defines a simpler `ApiError` without those structured fields; callers import `ApiError` from `@services/apiClient`.)*
  - **Domain & service modules:** `src/services/auth.ts`, `src/services/product.ts` (`getProducts`), `src/services/enrolment/enrolment.ts` (`createEnrolment`, `getEnrolments`, `updateCheckInDetails`), `src/services/enrolment/payment.ts` (`createPaymentSession`, `retryFailedPayment`, deprecated stub `resumePendingPayment` with `supported: false`), `src/services/enrolment/testtaker.ts` (`getTestTaker`, `createTestTaker`, `updateTestTaker`, `deleteTestTaker`, `getEnrolments`), `src/services/enrolment/health.ts` (`checkHealth`).
  - **Contracts & models:** Root `openAPI.yaml` in `D:\HST` matches `D:\iet-enrolment-ms\openapi\openapi.yaml` (`0.1.0`; no AsyncAPI files exist in `D:\HST`); TypeScript contracts are mirrored manually in `src/services/enrolment/types/{shared.types.ts,enrolment.types.ts,payment.types.ts,testtaker.types.ts,index.ts}` and `src/types/product.ts`. (`testtaker.types.ts` retains unreferenced legacy duplicates isolated by `types/index.ts` exports.)
  - **Shared UI & error recovery primitives:** `src/components/common/{Alert/Alert.tsx,Button/Button.tsx}`, `src/components/PaymentErrorActions.tsx`, `src/components/PaymentFailureCard.tsx`, `src/components/DuplicatePurchaseWarningModal/DuplicatePurchaseWarningModal.tsx`, and `src/utils/paymentErrors.ts` (`mapPaymentApiError`, `isRetryDisabledForError`, `getPaymentErrorGuidance`, `formatLocalDateDDMMYYYY`, `formatPurchaseLimitMessage`, `findExistingUnpaidEnrolmentForProduct`, `getTestWindowStatus`, `resolveSafeExternalTestUrl`).
  - **Client storage (no server DB in FE):** `sessionStorage` (`PENDING_ENROLMENT_KEY` in `paymentErrors.ts`, `ACTIVE_ENROLMENT_KEY` in `checkIn.ts`, `__IDP_PENDING_PROFILE_DATA__` in `pendingProfileStorage.ts`), `localStorage` (`CHECK_IN_STORAGE_KEY` in `checkIn.ts`). `src/utils/onboarding.ts` persists `preferences.hasSeenGuide` remotely via `PUT /test-takers/v1/me`.
  - **Statuses in current contracts (`shared.types.ts` / `openAPI.yaml`):**
    - `EnrolmentStatus`: `IN_PROGRESS | CONFIRMED | COMPLETED`
    - `PaymentStatus`: `PENDING | COMPLETED | FAILED | EXPIRED`
    - `UserProfileStatus`: `ACTIVE | INACTIVE`; `ProductStatus`: `ACTIVE | INACTIVE`
  - **Actual BE lifecycle invariant (preserved by FE):** Payment completion (`payment.status = COMPLETED`) does **not** automatically transition `enrolment.status` to `CONFIRMED`. Downstream acknowledgement transitions `enrolment.status` to `CONFIRMED` and currently creates `testWindow` (`opensOn`, `closesOn`). FE never invents `testWindow` dates when omitted by BE, never invents unsupported statuses (`EXPIRED`, `SUBMITTED`, `RESULT_PENDING`), and emits no `AuditEvent`s.

### 2.2 Detailed Mapping by Design Concern (`Steering §2`, `R1–R9`)

| Concern / Req | Existing FE Implementation & Files | Existing BE Implementation & Files (`D:\iet-enrolment-ms`, Read-Only) | Missing Implementation | Missing API / OpenAPI Contract | Responsible Owner | Current Status & Dependency |
|---|---|---|---|---|---|---|
| **BusinessRulesConfig & Clock (`Steering §2`, `§3.1`, `§3.4`)** | `src/utils/ageEligibility.ts` (`DEFAULT_MIN_TEST_TAKER_AGE_YEARS = 18`, `VITE_MIN_TEST_TAKER_AGE_YEARS`, optional `referenceDate: Date`), `src/utils/paymentErrors.ts` (`getTestWindowStatus` optional `now: Date`), `src/pages/Dashboard/Dashboard.tsx` (single `renderNow`). UTC ISO parsed via `Date.parse`. | `infra/environments/environment.common.ts` (`count = 5`, `windowDays = 30`), `src/models/enrolment/model.ts` (`TEST_WINDOW_DAYS = 21`, `.toISOString()`). | Unified typed `BusinessRulesConfig` covering `18`, `5`, `720h`, `21d`, `48h`, `24m`; injectable BE `Clock` (`model.ts` uses `new Date()`). | N/A (internal server config/clock concern; `RESULT_TARGET_HOURS = 48` and `RO_RESULT_AGE_FLAG_MONTHS = 24` have no FE rule logic). | **BE** | **IN PROGRESS** — FE clock-injection helpers passed in 50-suite run (`T39`); BE `BusinessRulesConfig` & `Clock` pending (`T4`–`T5`). |
| **Minimum Age & Registration (`Steering §2`)** | `src/utils/ageEligibility.ts` (`validateTestTakerDateOfBirth`, `isUnderMinimumAgeError`, `mapTestTakerRegistrationError`), `src/components/auth/SignUp/SignUp.tsx`, `src/routes/AppRoutes.tsx`, `src/utils/pendingProfileStorage.ts`, `src/services/enrolment/testtaker.ts`. | `src/api/test-takers/contract.ts` (`createUserProfileBody` enforces `ADULT_AGE = 18` and requires `guardian` for `<18`); `src/api/test-takers/{post,put}.ts`. | BE enforcement switching `<18` to `UNDER_MINIMUM_AGE` rejection if strict `18+` self-service is chosen over `Guardian`. | `openAPI.yaml` (`POST /test-takers/v1/me`) models `<18` `Guardian` schema and does **not** define `UNDER_MINIMUM_AGE` in error codes (`http-error.ts`). | **Product / BE** | **IN PROGRESS (`DEC-02` OPEN)** — FE dual path passed 50-suite run (`T39`); blocked on Product decision whether `<18` `Guardian` remains or is replaced by `UNDER_MINIMUM_AGE`. |
| **EligibilityService & Rolling Purchase Limit (`§3.2`, `§5.1`, `R1.1–R1.6`)** | Passthrough + error UX: `src/services/enrolment/{enrolment,payment}.ts`, `src/services/apiClient.ts`, `src/utils/paymentErrors.ts` (`formatLocalDateDDMMYYYY`, `formatPurchaseLimitMessage`, `mapPaymentApiError`), `PurchaseTest.tsx`, `Checkout.tsx`, `PaymentFailureCard.tsx`, `Dashboard.tsx`. | `src/models/enrolment/model.ts` (`assertPurchaseLimitNotReached` reading `5` in `30` days across all profile enrolments; returns `409 PURCHASE_LIMIT_REACHED` with `title`, `message`, `nextEligibleAt`); `src/api/enrolments/{post,post-payment}.ts`; `src/helper/http-error.ts`. | Atomic transactional/conditional DB locking under concurrent requests (`model.ts` L287–L288 is read-only); unified central `EligibilityService` (`start` + `RO` decisions absent); BE unit/concurrency tests (`T13`). | `openAPI.yaml` declares `409 Conflict` for `PURCHASE_LIMIT_REACHED`; `DUPLICATE_ACCOUNT` (`403`/`409`) schema is omitted from `openAPI.yaml` and `http-error.ts`. | **BE** (concurrency & `EligibilityService`), **FE** (error display done) | **BE BLOCKED (`T10` / `R1.6` / `DEC-03`)** — FE passthrough, `DD/MM/YYYY` formatting (`T35`), and single-tab guards implemented; `PurchaseTest.payment-recovery.test.tsx` (`#book-cta-error`) passed the confirmed `8`-suite rerun (`191/191`); BE concurrency locking missing. |
| **Qualifying Purchases (`§5.2`, `R2.1–R2.4`)** | `src/utils/paymentErrors.ts` (`isPaymentCompleted`, `toCheckoutProduct` preserving `0`), `PurchaseReturn.tsx`, `Dashboard.tsx`, `PurchaseTest.tsx`, `Checkout.tsx`. | `src/payments/stripe/{checkout,event-worker}.ts`, `src/models/enrolment/model.ts` (`paymentChanges` deduplicating via `payment.eventIds`; `no_payment_required` `$0` completion; `isPaid` strictly checks `PaymentStatus.COMPLETED`). | BE webhook/unit test execution (`T18`) outside `D:\HST`. | `openAPI.yaml` already captures `PaymentStatus` and `Payment.amount`; AsyncAPI event contracts live outside `D:\HST`. | **BE** (webhook), **FE** (status consumer) | **AWAITING VERIFICATION** — FE `$0` / `COMPLETED`-only consumer logic passed 50-suite run; BE runtime/webhook verification outside `D:\HST`. |
| **Stripe Promotion Codes (`R3.1–R3.6`)** | `src/pages/Checkout/Checkout.tsx` (`loadStripe`, `<EmbeddedCheckoutProvider>`, `<EmbeddedCheckout />`, zero custom voucher inputs), `src/pages/PurchaseReturn/PurchaseReturn.tsx` (polls `GET /enrolments` every `2500ms`, max `12` attempts), `src/services/enrolment/payment.ts`. | `src/payments/stripe/checkout.ts` (`allow_promotion_codes: true`, handles `no_payment_required`), `src/api/enrolments/post-payment.ts`. | Automated Stripe iframe UI tests in `D:\HST` for valid partial discount & invalid promo code feedback (`T21` — Jest mocks `@stripe/react-stripe-js`); BE promo test run (`T18`). | `openAPI.yaml` exposes `PaymentSession`; no custom promo endpoints required per MVP invariant. | **BE** (session creation), **FE** (iframe host & return polling) | **FE COMPLETE (`T19`–`T20` VERIFIED COMPLETE)** for Checkout delegation & return polling (`50`-suite & `8`-suite Checkout/Return suites passed); automated invalid/partial iframe tests (`T21`) absent from offline Jest. |
| **Unpaid Enrolment Continuation (`R4.1–R4.3`, `T22–T23`)** | `src/utils/paymentErrors.ts` (`findExistingUnpaidEnrolmentForProduct`), `src/services/enrolment/payment.ts` (`createPaymentSession`, `retryFailedPayment`, `resumePendingPayment` disabled), `PaymentFailureCard.tsx`, `PurchaseTest.tsx` (`FAILED` choice + **D3** `isPaidAndUntaken`, `PENDING` notice on `/book` without `/payments`, `EXPIRED` `Restart payment →`), `Checkout.tsx`, `Dashboard.tsx`, `PurchaseReturn.tsx`. | `src/api/enrolments/{post,post-payment}.ts` (no 1-per-product limit; reuses open `PENDING` sessions for 35 min; creates replacement Checkout Session on existing `enrolmentId` for `FAILED`/`EXPIRED`). | Resuming `PENDING` Checkout Session directly (`clientSecret` / expiry not returned on `GET /enrolments`). | `openAPI.yaml` `GET /enrolments` omits session validity/resume tokens (`clientSecret`, `publishableKey`, expiry), and `PaymentStatus` prose omits 35-min `PENDING` reuse behaviour. | **FE** (recovery UI), **Product / BE** (`PENDING` resume contract & copy) | **VERIFIED COMPLETE (FE `T23`; `DEC-05` minor copy/OpenAPI prose items `OPEN`)** — FE continuation implemented without duplicate `createEnrolment`; verified in the confirmed `8`-suite rerun (`191/191`) and `2`-suite run (`42/42`) as recorded by earlier sessions (not reproduced; see `verification.md`). **Unresolved FE/BE/Product clarification (`DEC-05`):** `Dashboard.tsx` `Complete payment` for a `PENDING` enrolment calls `POST .../payments` (asserted in `Dashboard.payment-recovery.test.tsx`), while `/book` does not and `AGENTS.md` §3.2 describes never calling it for `PENDING`; this document does not choose a behaviour. |
| **Test Window Validity & Expiry (`§5.3`, `R5.1–R5.4`, `T24–T25`)** | `src/utils/paymentErrors.ts` (`resolveTestWindowCloseDate`, `getTestWindowStatus`, `formatRemainingDaysLabel`), `Dashboard.tsx` (`getActiveEnrolmentsByDeadline` single-`renderNow` expiry & comparator fix, 7-day `region` banner, no rescheduling), `PurchaseReturn.tsx`, `PurchaseTest.tsx` (`isPaidAndUntaken`), `DuplicatePurchaseWarningModal.tsx`. | `src/models/enrolment/model.ts` (`statusChanges`, `acknowledgementChanges`, `testWindowFrom` opening 21-day `testWindow` **at `CONFIRMED`**, not payment completion). | 1) Opening `testWindow` on `payment.status = COMPLETED` (`T24` / `R5.1`). 2) `LifecycleService` automated expiry job transitioning unused credits to expired (`T25` / `R5.3`). 3) Copy alignment (`OnboardingModal` `"after purchase"`). | `openAPI.yaml` lacks `EXPIRED` in `EnrolmentStatus` (only `IN_PROGRESS \| CONFIRMED \| COMPLETED`), lacks expiry lifecycle transition, and omits `TEST_WINDOW_EXPIRED`. | **BE** (`T24` trigger & `T25` expiry transition), **Product** (`DEC-01` & onboarding copy) | **BE BLOCKED (`T24`–`T25` / `DEC-01` / `DEC-07`)** — FE honest lifecycle UI & client boundary display implemented; `Dashboard.tsx` sorting fix passed the confirmed `8`-suite rerun. |
| **Retake Sequencing & Start Eligibility (`§5.4`, `R6.1–R6.3`, `T28–T30`)** | `Results.tsx` implements `"Results not yet available"`, sanitized load error alerts/retry/`PaymentErrorActions`, `productName` fix, & empty-`skills` guard (passed in `Results.test.tsx`, `2`-suite run); `PurchaseTest.tsx` & `Checkout.tsx` keep purchasing independent (`R6.3` test passed in `PurchaseTest.test.tsx`, `2`-suite run). | Confirmed absent in read-only `iet-enrolment-ms` audit (`EnrolmentStatus` has only `IN_PROGRESS \| CONFIRMED \| COMPLETED`; no `.result` field or start-eligibility handler). | BE submission/result state, retake start-gating (`R6.1`–`R6.2`), IDV upload (`CheckInIdentity.tsx` capture only) / system-check APIs, and FE gating integration. | `openAPI.yaml` lacks `TestAttempt`, `Result`, `SUBMITTED` / `RESULT_PENDING`, start-eligibility endpoint, and `RESULT_PENDING_BEFORE_NEXT_TEST`. | **BE + Product** (`T28`–`T30`) | **BE BLOCKED (`Phase 5` / `DEC-06`, `DEC-09`–`DEC-11`)** — Results UI & `R6.3` tests passed the confirmed `2`-suite run (`42/42`); retake start-gating blocked on missing BE & IDV contracts. |
| **Lifecycle & Audit Separation (`§3.3`, `§7`, `R7.1–R7.3`, `T26`)** | `src/utils/paymentErrors.ts` (`isPaymentCompleted`, `resolveSafeExternalTestUrl` enforcing `https:`), `Dashboard.tsx` (awaiting-confirmation panel vs `CONFIRMED` + valid launch URL Step 3 external link preserving Step 2), `PurchaseReturn.tsx`, `PurchaseTest.tsx`. | `src/payments/stripe/event-worker.ts` (keeps `IN_PROGRESS` on `payment.status = COMPLETED`); `src/events/enrolment-acknowledged.ts` (sets `CONFIRMED` + `acknowledgement` + `testWindow`); entity audit fields + `EnrolmentChanged` stream pipe. | Central `LifecycleService` transition validator and unified `AuditEvent` store (`T7` / `R7.3`). | `openAPI.yaml` lacks §6 `PAYMENT_NOT_COMPLETED` & `INVALID_LIFECYCLE_TRANSITION`; AsyncAPI `EnrolmentAcknowledged` event spec outside `D:\HST`. | **BE** (`LifecycleService` & `AuditEvent`), **FE** (`T26` UX) | **FE COMPLETE (`T26` / `R7.1`–`R7.2`) / BE PARTIAL (`T7` / `R7.3`)** — FE confirmation/launch tests passed 50-suite run; `Dashboard.tsx` sorting fix passed the confirmed `8`-suite rerun. |
| **RO Result Visibility (`§5.5`, `§6`, `R8.1–R8.3`, `T31–T33`)** | None in `D:\HST` (Test Taker SPA only; canonical RO rules out of repo scope). | None in `D:\iet-enrolment-ms` (`T31–T33` belong to RO Portal & BE result services). | RO visibility filtering, 24-month flagging, and RO visibility audit. | `RESULT_NOT_AVAILABLE_TO_RO` and RO result endpoints absent from `openAPI.yaml` & `D:\HST`. | **BE + RO Portal Teams** | **OUT OF SCOPE / BE BLOCKED (`Phase 5` / `DEC-06`, `DEC-09`)**. |
| **FE Error Presentation & Accessibility (`§8`, `R9.1–R9.3`, `T34–T37`)** | `apiClient.ts`, `paymentErrors.ts` (`PURCHASE_LIMIT_REACHED_CODE`, `DUPLICATE_ACCOUNT_CODE`, whitespace/status-agnostic limit formatting, normalized `ALREADY_PAID_MESSAGE`), `ageEligibility.ts`, `Alert.tsx`, `Button.tsx`, `PaymentErrorActions.tsx`, `PaymentFailureCard.tsx`, `Checkout.tsx`, `PurchaseReturn.tsx`, `Dashboard.tsx`, `PurchaseTest.tsx`, `Results.tsx`. | `src/helper/http-error.ts` (`ErrorCode.PURCHASE_LIMIT_REACHED`); `model.ts` (`assertNotPaid` un-coded `409` `"The enrolment is already paid"`). | BE emission of stable `code` for already-paid `409` (**D4**) and §6 codes; automated `axe-core` / browser a11y scan (`T37`). | `openAPI.yaml` & BE `ErrorCode` omit `ALREADY_PAID`, `UNDER_MINIMUM_AGE`, `DUPLICATE_ACCOUNT`, and §6 domain codes (`DEC-04`). | **BE** (stable codes), **FE** (code mapping & a11y UX) | **BE BLOCKED (`T34` / `DEC-04`)**; `T35`–`T37` **VERIFIED COMPLETE** (confirmed `8`-suite and `2`-suite runs). |
| **Verification, OpenAPI & PR Docs (`§11`, `T38–T42`)** | `openAPI.yaml` (matched read-only), `.kiro/specs/test-taker-business-rules/{design.md,tasks.md,traceability.md,decisions.md,verification.md,pr-readiness.md}`, `50` non-Phase-5 test suites + `Results.test.tsx` + `tests/integration/` (excluded). | `D:\iet-enrolment-ms\openapi\openapi.yaml`, `tools/generate-openapi.ts`, AsyncAPI specs (outside `D:\HST`). | The `8`-suite and Phase 5 `2`-suite reruns have passed, but a single unfiltered full-suite run (`T39a`) has not been performed; BE integration/concurrency tests & live E2E suites remain outside `D:\HST` execution. | Synced `openAPI.yaml` matches live BE (`0.1.0`); `contracts/proposed/openapi.yaml` not yet implemented in BE. | **FE + BE** | **`T38`, `T40`, `T41`, `T42` VERIFIED COMPLETE / User-Confirmed**; **`T39` AWAITING VERIFICATION** (50-suite run `792/792` passed [`95.49%` stmts]; 8-suite and 2-suite reruns passed but overlap the 50-suite baseline and are not additive; unfiltered full run pending (`T39a`)). |

### 2.3 Backend Dependencies Summary (`D:\iet-enrolment-ms`, Read-Only)

1. **`T10` / `R1.6` Concurrency Locking (`BE BLOCKED`):** `model.ts` L287–L288 (`assertPurchaseLimitNotReached`) is read-only without atomic transaction/conditional locking across concurrent checkout completions.
2. **`T24` / `R5.1` Window Start Trigger (`OPEN` / `BE BLOCKED`):** `model.ts` opens `testWindow` at `CONFIRMED` (`statusChanges` / `acknowledgementChanges`), leaving paid `IN_PROGRESS` enrolments without `testWindow`.
3. **`T25` / `R5.3` Credit Expiry Lifecycle (`BE BLOCKED`):** `EnrolmentStatus` has no `EXPIRED` status, no automated expiry transition exists, and `TEST_WINDOW_EXPIRED` is undefined.
4. **`T34` / `R9.1` & `§6` Error Codes (`BE BLOCKED`):** BE `http-error.ts` only emits `PURCHASE_LIMIT_REACHED`; `ALREADY_PAID` (`409` `"The enrolment is already paid"`), `UNDER_MINIMUM_AGE`, `DUPLICATE_ACCOUNT`, `PAYMENT_NOT_COMPLETED`, `INVALID_LIFECYCLE_TRANSITION`, `TEST_WINDOW_EXPIRED`, `RESULT_PENDING_BEFORE_NEXT_TEST`, and `RESULT_NOT_AVAILABLE_TO_RO` are missing from BE / `openAPI.yaml`.
5. **`T7` / `R7.3` Audit & `T4`–`T6` Service Consolidation (`BE`):** No central `BusinessRulesConfig`, injectable `Clock`, `EligibilityService`, `LifecycleService`, or unified `AuditEvent` store exists in `iet-enrolment-ms`.
6. **`T28`–`T33` Retake & RO (`BE BLOCKED` / `OUT OF SCOPE`):** All `Result`, `TestAttempt`, IDV photo verification, retake start-gating, and RO visibility APIs live outside current BE & FE scope (`Results.tsx` FE availability hardening & `Results.test.tsx` / `PurchaseTest.test.tsx` `R6.3` passed the confirmed `2`-suite run; see `decisions.md`).
7. **`T43` / `R8.3` RO Visibility-Change Audit (`OWNER UNCONFIRMED`, blocked on `DEC-09`):** The audit event for result-visibility changes has no implementation task other than `T43`. Its owner is RO/BE and is **UNCONFIRMED**. `T7` covers generic lifecycle-transition audit (`R7.3`) only. The `R8.3` test must be defined by the confirmed owner (tracked as `T33`), and no `R8.3` test exists in section 11 below.
8. **`T44` OpenAPI Contract Synchronisation:** After BE contract changes, BE owns and publishes the contract change; FE owns copying the published file into root `openAPI.yaml` and verifying FE types and error mapping. This ownership split is to be confirmed by the FE and BE leads. FE contract-dependent mapping work (`25.2`, `28.2`, `34.2`, `34.3`) follows `T44`. Related: the `PAYMENT_NOT_COMPLETED` error code (section 6) is **UNOWNED, BLOCKED** (see `decisions.md`, "Open error-code ownership").

### 2.4 Verification Snapshot

- Prior full non-Phase-5 Jest + V8 coverage run (`50` suites): **`50` suites passed (`792` passed, `0` failed, `1` `R6.3` excluded by the recorded `--testNamePattern` filter, not skipped in source; recorded result, not reproduced, see `verification.md`); `95.49%` statements, `88.07%` branches, `82.75%` functions, `95.49%` lines**.
- Coverage-gap additions across `8` existing suites ran `6 passed / 2 failed` (`189` passed, `2` failed); minimal fixes in [Dashboard.tsx](../../../src/pages/Dashboard/Dashboard.tsx#L90-L106) and [PurchaseTest.payment-recovery.test.tsx](../../../tests/pages/PurchaseTest.payment-recovery.test.tsx#L756) were verified by the confirmed `8`-suite rerun (`8` suites, `191` tests, `0` failures).
- Reopened Phase 5 hardening in [Results.tsx](../../../src/pages/Results/Results.tsx) and [Results.test.tsx](../../../tests/pages/Results.test.tsx) (`6` new tests), plus `R6.3` in [PurchaseTest.test.tsx](../../../tests/pages/PurchaseTest.test.tsx), passed static checks and the confirmed `2`-suite Phase 5 run (`2` suites, `42` tests, `0` failures); these runs overlap the `50`-suite baseline and are not additive (see [verification.md](./verification.md)).
- All open policy/contract ambiguities and discrepancies are tracked in [decisions.md](./decisions.md).

## 3. Logical components

### 3.1 BusinessRulesConfig
Provides typed configuration values from the steering file. Values must be environment-configurable where the existing platform supports it, with approved MVP defaults.

### 3.2 EligibilityService
Use the existing equivalent if present.

Suggested contract:

```text
checkPurchaseEligibility(identityId, now) ->
  Allowed
  | Denied(code, title, message, data)

checkTestStartEligibility(identityId, enrolmentId, now) ->
  Allowed
  | Denied(code, title, message, data)

checkROResultVisibility(resultId, roContext, now) ->
  Visible(result)
  | Hidden(code, reason)
```

Handlers call this service. The FE never independently calculates rolling windows or retake eligibility.

### 3.3 LifecycleService
All status changes use an approved transition table and write an `AuditEvent`. Existing domain services should be extended rather than duplicated.

### 3.4 Clock
Inject a clock into rule/lifecycle services. Production uses UTC now; tests use a fixed clock.

## 4. Core data concepts
Map these concepts onto existing entities. Do not create duplicates without architectural approval.

- `Identity`: stable Test Taker identity used for limits.
- `Enrolment`: product enrolment and lifecycle state.
- `Payment`: Stripe-linked transaction with authoritative status and idempotency key/event references.
- `TestWindow`: `opensAt`, `closesAt` in UTC.
- `TestAttempt`: started/submitted/result relationship used for retake eligibility.
- `Result`: release/withheld/disqualified state and age.
- `AuditEvent`: entity, transition/decision, prior/new state, timestamp, actor/correlation metadata.

## 5. Decision algorithms

### 5.1 Rolling purchase eligibility
Within a transaction/identity-scoped lock or repository-approved equivalent:
1. Set `windowStart = now - 720 hours`.
2. Query distinct qualifying purchases for the identity where status is `COMPLETED` and completion time is `>= windowStart` and `< now` (align exact inclusivity with stored precision; a completion exactly at `windowStart` is excluded).
3. Deduplicate by payment/purchase identity.
4. If count is below 5, allow.
5. Otherwise deny with `PURCHASE_LIMIT_REACHED` and set `nextEligibleAt` to `oldestIncluded.completedAt + 720 hours`.
6. Re-check/commit atomically when a payment becomes qualifying so concurrent requests cannot exceed the limit.

### 5.2 Stripe checkout
1. Existing payment endpoint creates/reuses the intended payment flow.
2. Create Stripe Checkout Session with Promotion Codes enabled.
3. Stripe validates and calculates discount.
4. Redirect to existing return URL.
5. Authoritative webhook/server verification updates payment idempotently.
6. Zero-total successful checkout follows the same completed-payment domain path.
7. FE polls/retrieves domain state if webhook processing is not yet reflected.

### 5.3 Test window
On first successful purchase completion, set `opensAt` to the authoritative completion timestamp and `closesAt = opensAt + 21 days`, unless the existing domain contract already supplies equivalent values. Do not reset the window on refresh, retry or duplicate events.

### 5.4 Retake/start eligibility
Deny starting another test when an earlier attempt is submitted and its result is not yet available/released. This is separate from the ability to purchase credits, subject to the purchase limit.

### 5.5 RO visibility
Return only results authorised for the requesting RO and in a releasable state. Withheld/disqualified results are hidden. Results older than 24 months carry an age flag; they are not automatically hidden.

## 6. Stable error codes

| HTTP | Code | Purpose | Required data |
|---:|---|---|---|
| 409 | `PURCHASE_LIMIT_REACHED` | Five qualifying purchases in rolling window | `title`, `message`, `nextEligibleAt` |
| 409 | `RESULT_PENDING_BEFORE_NEXT_TEST` | Submitted attempt awaiting result | Existing result/attempt reference where safe |
| 409 | `TEST_WINDOW_EXPIRED` | Attempt to use expired credit | `expiredAt` |
| 409 | `PAYMENT_NOT_COMPLETED` | Action requires completed payment | Payment reference/status |
| 403 | `RESULT_NOT_AVAILABLE_TO_RO` | Result is not releasable/authorised | No sensitive reason exposed |
| 422 | `INVALID_LIFECYCLE_TRANSITION` | Transition not permitted | Current/requested status |

If equivalent stable codes already exist, engineering should map rather than duplicate and document the mapping in Section 2.

## 7. Lifecycle reference
Engineering must reconcile this with the existing transition model.

```text
Enrolment: IN_PROGRESS -> (downstream acknowledgement) -> CONFIRMED
Payment: PENDING -> COMPLETED | FAILED | EXPIRED
Test credit: AVAILABLE -> IN_USE -> SUBMITTED -> RESULT_AVAILABLE
Test credit: AVAILABLE -> EXPIRED
Result: PROCESSING -> RELEASED | WITHHELD | DISQUALIFIED
```

No caller may jump status without the lifecycle service/equivalent.

## 8. API/UI contract
`PURCHASE_LIMIT_REACHED` response:

```json
{
  "title": "Test purchase limit reached",
  "message": "You've reached the limit of 5 test purchases within 30 days. You can purchase another test from {nextEligibleAt}.",
  "code": "PURCHASE_LIMIT_REACHED",
  "nextEligibleAt": "2026-03-31T10:00:00.000Z"
}
```

FE replaces the placeholder using user's timezone and `DD/MM/YYYY`. FE branches on `code`.

## 9. Audit and observability
- Audit lifecycle transitions and visibility decisions according to existing standards.
- Log correlation IDs, payment/session IDs and rule outcome without exposing secrets or sensitive Stripe data.
- Metrics: purchase decisions allowed/denied, Stripe completion/failure, zero-total completion, webhook duplicate, lifecycle transition rejection.

## 10. Security and privacy
- Authorise all identity/enrolment/result access server-side.
- Do not expose withheld/disqualified reasons to unauthorised RO users.
- Do not log full payment details, tokens or promotion codes where existing security policy prohibits it.

## 11. Mandatory boundary tests
1. 0 and 4 qualifying purchases: allowed.
2. 5 purchases: next rejected.
3. Fifth purchase allowed; sixth denied.
4. Oldest purchase one millisecond before 720-hour boundary: counted.
5. Purchase exactly at boundary: excluded.
6. Purchases across products: combined.
7. Failed/abandoned/expired payment: excluded.
8. 100% Promotion Code completion: counted once.
9. Duplicate webhook: counted once.
10. Two concurrent qualifying completions near limit: maximum remains 5.
11. Retry/refresh does not reset 21-day window.
12. Window exact boundary expiry.
13. Submitted attempt with result pending: start denied.
14. Result released: start re-evaluated.
15. Withheld/disqualified result: not visible to RO.
16. Result older than 24 months: flagged, not automatically hidden.
