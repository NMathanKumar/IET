# PR Readiness & Unresolved Dependencies (`T42` — Non-Phase-5 FE + Reopened Phase 5 Hardening)

**Repository:** `D:\HST` (`iet-ui-testtaker`, branch `develop`)  
**Scope:** Non-Phase-5 frontend business-rules work (`BE Contract & Types Alignment`, **D3**, `T19`–`T20`, `T22`, `T23`, `T24`–`T26` FE UX, `T34`, **`T35`**, **`T36`**, **`T37`**, `T38`, `T42`, plus `T39` offline Jest verification; `T40` and `T41` user-confirmed complete) **plus reopened Phase 5 (`T28`–`T33`) assessment and `FE READY` Results availability hardening (`src/pages/Results/Results.tsx`, `tests/pages/Results.test.tsx`, `R6.3` in `tests/pages/PurchaseTest.test.tsx`).**  
**Remaining External / BE Boundaries:** Canonical retake start-gating (`T28`–`T29` / `R6.1`–`R6.2`), BE test-submission/result-release contracts (`T30` start side), IDV photo upload (`CheckInIdentity.tsx`), and RO Portal visibility/audit (`T31`–`T33` / `R8.1`–`R8.3`) remain **`BE BLOCKED` / `OUT OF SCOPE`**.  
**Verification Boundary:** Historical `50`-suite non-Phase-5 Jest + V8 baseline passed (`792` passed, `1` `R6.3` skipped; `95.49%` stmts, `88.07%` branches). Subsequent confirmed targeted Jest runs after all edits **passed with `0` failures**: `2`-suite Phase 5 run (**`2` suites, `42` tests**) plus `8`-suite non-Phase-5 rerun (**`8` suites, `191` tests**) — combined **`10` suites passed, `233` tests passed, `0` failures** (see [verification.md](./verification.md) & [decisions.md](./decisions.md)).

---

## 1. Completed Frontend Implementation (Outside Phase 5)

- **Backend Contract & Type Alignment (`openAPI.yaml`, `T26`, `R7`):**
  - Updated enrolment/payment/test-taker types (`src/services/enrolment/types/{shared.types.ts,enrolment.types.ts,payment.types.ts,testtaker.types.ts,index.ts}`, `src/services/enrolment/{enrolment.ts,payment.ts}`) for `PaymentStatus.FAILED`, `Acknowledgement`, strict `UpdateTestTakerRequest` (`gender`, `hasSeenGuide`), and `GuardianAgreement[]`.
  - Updated `src/utils/onboarding.ts` (removed `as any` cast in `markGuideSeen`) and `src/pages/Settings/Settings.tsx` (`profile?.email || profile?.contactEmail || userProfile.email`).
  - Fixed `isPaidAndUntaken` in `src/pages/PurchaseTest/PurchaseTest.tsx` (**D3**) so paid `IN_PROGRESS` enrolments (`isPaymentCompleted` & `status !== 'COMPLETED'` & valid non-expired window) are handled accurately without misclassifying unpaid `IN_PROGRESS` enrolments as paid.
- **Unpaid Enrolment Continuation & No One-Active-Per-Product Rule (`T22`, `T23` / `R4.1`–`R4.3`):**
  - `src/utils/paymentErrors.ts` (`findExistingUnpaidEnrolmentForProduct`, `toCheckoutProduct`): deterministic unpaid-enrolment lookup ignoring completed (`$0` or positive) payments.
  - `src/pages/PurchaseTest/PurchaseTest.tsx`: explicit `/book` choice for `FAILED` (`Continue payment →` / embedded `PaymentFailureCard` reusing `enrolmentId` via `retryFailedPayment` + `Buy another test →`), `role="status"` informational warning for `PENDING` pointing to `/dashboard` without calling `/payments`, `Restart payment →` / `Complete payment →` for `EXPIRED` / unstarted payments reusing `enrolmentId`, non-blocking `DuplicatePurchaseWarningModal` for paid untaken tests, and no one-active-per-product restriction.
  - `src/pages/Dashboard/Dashboard.tsx`, `src/pages/Checkout/Checkout.tsx`, `src/pages/PurchaseReturn/PurchaseReturn.tsx`, `src/components/PaymentFailureCard.tsx`: recovery flows reuse existing `enrolmentId` via `POST .../payments` without calling `createEnrolment`.
- **Stripe Promotion Codes & Return Verification (`T19`, `T20` / `R2.4`, `R3.1`–`R3.6`):**
  - `src/pages/Checkout/Checkout.tsx` mounts `<EmbeddedCheckout />` via `loadStripe` / `<EmbeddedCheckoutProvider>` with zero custom voucher/promo code inputs.
  - `src/pages/PurchaseReturn/PurchaseReturn.tsx` polls `GET /enrolments` (`2500ms`, max `12` attempts) rather than inferring success from URL parameters alone, and supports `amount: 0` (`100%` promo code) `COMPLETED` payments via `isPaymentCompleted` / `toCheckoutProduct`.
- **Authoritative Window Messaging, Expiry Guards & Downstream Launch (`T24`, `T25`, `T26` / `R5`, `R7.1`–`R7.2`):**
  - `src/utils/paymentErrors.ts`: removed client-side 21-day calculation when `testWindow` is omitted (`getTestWindowStatus`, `resolveTestWindowCloseDate`, `formatRemainingDaysLabel`); enforces valid `https:` launch URLs (`resolveSafeExternalTestUrl`); resolves attempt timestamps (`resolveLastAttemptDate`).
  - `src/pages/PurchaseReturn/PurchaseReturn.tsx`, `src/pages/Dashboard/Dashboard.tsx`, `src/components/DuplicatePurchaseWarningModal/DuplicatePurchaseWarningModal.tsx`: keep paid `IN_PROGRESS` enrolments active for preparation while stating that the 21-day window opens on confirmation; single `renderNow` expiry evaluation in Dashboard; expired tests hide steps/launch links and offer only `Start a new purchase →` (`/book`) without rescheduling (`R5.4`).
  - `src/pages/Dashboard/Dashboard.tsx` (`T26`): distinguishes paid `IN_PROGRESS` confirmation wait (`"Confirming your test registration"` + `"Refresh status"`), `CONFIRMED` missing/non-`https:` `acknowledgement.testUrl` (`"Preparing your test launch link"`), and `CONFIRMED` + valid `https:` launch link (Step 3 `"Start test"` external link preserving Step 2 `"Get computer ready"`).
- **Stable Error Handling, `PURCHASE_LIMIT_REACHED`, Duplicate-Safe Recovery & Accessibility (`T34`, `T35`, `T36`, `T37` / `R9.1`–`R9.3`):**
  - `src/utils/paymentErrors.ts`: code-first `mapPaymentApiError`, `isRetryDisabledForError`, `getPaymentErrorGuidance`, `PURCHASE_LIMIT_REACHED` status-agnostic `(status === undefined || status === 409)` handling with blank-title fallback (`title?.trim() || 'Test purchase limit reached'`) and local `DD/MM/YYYY` formatting (`formatLocalDateDDMMYYYY` / `formatPurchaseLimitMessage`) (**T35**).
  - `src/components/PaymentErrorActions.tsx`, `src/components/PaymentFailureCard.tsx`, `PurchaseTest.tsx`, `Checkout.tsx`, `PurchaseReturn.tsx`, `Dashboard.tsx`: sanitized `401`/`403 DUPLICATE_ACCOUNT`/`409` `"The enrolment is already paid"`/`429`/`5xx`/network recovery; coordinated busy and terminal lock state between `/book` CTA and embedded `PaymentFailureCard` (`onSubmittingChange`, `onTerminalError`, `externalDisabled`, `isDuplicateAccountBlocked`); `Checkout.tsx` `hasInitializedCheckout` + stripped `paymentSession` history state + reload guard (`state?.enrolmentId`); `Dashboard.tsx` `pendingInFlightRef`, `refetchInFlightRef`, and terminal per-enrolment retry guard (`T36`).
  - `src/components/common/{Alert/Alert.tsx,Button/Button.tsx}` & affected screens (`T37`): `role="status"`/`aria-live="polite"` loading announcements, `aria-busy`, `role="alert"` error banners with single-alert suppression, `role="region"` for Dashboard static expiry notice, `aria-describedby` bindings, focus restoration (`tabIndex={-1}` refs), and `aria-hidden="true"` decorative elements.
- **Results Availability UI & Purchase Separation (`R6.1` / `R6.3` FE Hardening — Jest-Verified; Start-Gating Remains `BE BLOCKED` under `T28` & `T30`):**
  - `src/pages/Results/Results.tsx`: renders `"Results not yet available"` when `COMPLETED` lacks `.result`; hardened `loadEnrolments()` API error handling (`loadError` sanitized `role="alert"`, `"Try again"` via `!isRetryDisabledForError`, `<PaymentErrorActions />` + `/dashboard` link on `401`, `role="status"` loading, and error alert `tabIndex={-1}` focus restoration) instead of falling through to false `"No results yet"`; fixed filtered/unfiltered `Report.productName` mismatch; guarded detail panel against empty `skills` arrays.
  - `tests/pages/Results.test.tsx`: added `6` focused unit tests (`15` total) covering loading status + alert focus, `500` error + retry recovery, `401` sign-in + dashboard recovery, `403 DUPLICATE_ACCOUNT` primary-account + support recovery, preceded `IN_PROGRESS` `productName` accuracy, and empty `skills: []` safety (**passed** in the `2`-suite Phase 5 Jest run alongside `PurchaseTest.test.tsx` incl. `R6.3`: `2` suites, `42` tests passed, `0` failures).
- **Traceability (`T38`):** `.kiro/specs/test-taker-business-rules/traceability.md` audited `R1`–`R9` against current FE source, tests, and read-only BE state.

---

## 2. Backend-Dependent Items (Blocked / Owned Outside `D:\HST`)

- **Phases 1–3 Server Rules (`T4`–`T18`):** `BusinessRulesConfig`, injectable UTC clock, central `EligibilityService`, `LifecycleService` transition table, unified `AuditEvent` persistence (`R7.3` / `T7`), 720h cross-product rolling query/tests (`T8`–`T9`, `T13`), transactional purchase-limit concurrency locking (`R1.6` / `T10` — `D:\iet-enrolment-ms\src\models\enrolment\model.ts` L287–L288 is currently read-only), and server-side Stripe checkout/webhook handlers & tests (`T14`–`T18`).
- **Test Window Opening Trigger (`T24` / `R5.1`):** `D:\iet-enrolment-ms\src\models\enrolment\model.ts` (`statusChanges` L219–L232, `acknowledgementChanges` L242–L270, `paymentChanges` L347–L367) opens `testWindow` only when `status` transitions to `CONFIRMED`, not on `payment.status = COMPLETED`.
- **Automated Credit Expiry (`T25` / `R5.3`):** `EnrolmentStatus` (`model.ts` L13–L17) defines only `IN_PROGRESS | CONFIRMED | COMPLETED` (no `EXPIRED`), `ErrorCode` (`src/helper/http-error.ts` L5–L7) defines only `PURCHASE_LIMIT_REACHED`, and no BE expiry transition or `TEST_WINDOW_EXPIRED` error exists.
- **Phase 5 Retake Start-Gating, Result DTO, IDV Upload & RO Visibility (`T28`–`T33` / `R6.1`–`R6.2`, `R8.1`–`R8.3`):** `D:\iet-enrolment-ms` has no `SUBMITTED`/`RESULT_PENDING` statuses, no `.result` schema, no `TestAttempt`/`Result`/start-eligibility/IDV upload/verification endpoints, and no `RESULT_PENDING_BEFORE_NEXT_TEST` or `RESULT_NOT_AVAILABLE_TO_RO` error codes; RO Portal & RO BE services reside outside `D:\HST` and `D:\iet-enrolment-ms` (`DEC-06`, `DEC-09`–`DEC-11`).
- **Stable Already-Paid & Domain Error Codes (`T34` / `R9.1` / `D4`):** `assertNotPaid` (`model.ts` L321–L325) throws `Conflict('The enrolment is already paid')` without an error `code`; `ErrorCode` omits `ALREADY_PAID`, `UNDER_MINIMUM_AGE`, `DUPLICATE_ACCOUNT`, `TEST_WINDOW_EXPIRED`, `PAYMENT_NOT_COMPLETED`, `RESULT_PENDING_BEFORE_NEXT_TEST`, `RESULT_NOT_AVAILABLE_TO_RO`, and `INVALID_LIFECYCLE_TRANSITION`.
- **OpenAPI / AsyncAPI Sync & Live E2E (`T21`, `T39`–`T41`):** `tools/generate-openapi.ts` and AsyncAPI specs live outside `D:\HST`; live Stripe Promotion Code (`T21`, `R3.3`–`R3.5`), integration suites, and end-to-end staging verification (`T40` and full-repo `T39`) require deployed BE + Stripe test environment.

---

## 3. Product Decisions, Contract Ambiguities & Unresolved Doc Drift

1. **Decision `D2` — `<18` Guardian Flow vs Strict `18+` Self-Service (`Steering §2` vs `openAPI.yaml` / `SignUp.tsx`):** `src/utils/ageEligibility.ts` supports both configurable `UNDER_MINIMUM_AGE` (`18`) rejection and the existing under-18 `Guardian` path (`openAPI.yaml`). Confirm whether `Guardian` remains supported or strict `18+` enforcement should replace it.
2. **Decision `D4` — Missing `ALREADY_PAID` & §6 Error Codes (`R9.1` vs `model.ts` L321–L325):** Because `409` `"The enrolment is already paid"` returns no `code`, `mapPaymentApiError` performs a conservative normalized-message match (`ALREADY_PAID_MESSAGE`), deviating strictly from `R9.1` code-only branching until BE emits `ALREADY_PAID`.
3. **Contract Ambiguity — `TestWindow` Start Trigger (`R5.1` vs `openAPI.yaml` L884–L898 / `model.ts` L27, L206):** `requirements.md` `R5.1` states the 21-day window opens on successful payment completion unless an integration contract defines an equivalent authoritative timestamp; `openAPI.yaml` and `model.ts` currently start it at `CONFIRMED` (`acknowledgementChanges`). FE follows the actual API contract cleanly until BE changes or confirms `CONFIRMED` as authoritative.
4. **Spec Alignment Resolved (`design.md` §2 / `T2` / `T41` + Phase 5 Reopened):** `.kiro/specs/test-taker-business-rules/` (`design.md`, `tasks.md`, `traceability.md`, `decisions.md`, `verification.md`, `pr-readiness.md`) reflects non-Phase-5 FE behaviour, synced `openAPI.yaml`, read-only `D:\iet-enrolment-ms` verification, and reopened Phase 5 classification + `DEC-09`–`DEC-11`.
5. **Phase 5 Open Product / Contract Decisions (`DEC-06`, `DEC-09`–`DEC-11`):**
   - `DEC-09`: Reconcile canonical `.kiro` `T28`–`T33` (`R6.1`–`R6.3` / `R8.1`–`R8.3` RO visibility) vs reopened Phase 5 prompt labels (including `CheckInIdentity.tsx` IDV upload and `TestPrepare.tsx` system-check ownership).
   - `DEC-10`: `TestPrepare.tsx` (`L171–L172`) `"one-time test and I cannot retake it after submission"` vs `R6.1`–`R6.3` retake eligibility & `PurchaseTest.tsx` `"once per purchase"`.
   - `DEC-11`: Official BE `Result` DTO schema, Test Taker visibility for cancelled/withheld/disqualified results, and `/results` UX when older `.result` reports coexist with newer `COMPLETED` enrolments without `.result`.
6. **Untracked Spec/Doc Artifacts & Minor Copy Consistency:**
   - Root `openAPI.yaml` and `KIRO_PROMPT.md` are currently untracked in git; decide before PR creation whether `openAPI.yaml` should be committed cleanly alongside regenerated BE snapshots (`T41`) and whether `KIRO_PROMPT.md` should stay out of the PR.
   - `OnboardingModal` keeps `"You have 21 days to take the test after purchase"` to preserve existing `tests/pages/Onboarding.test.tsx` assertions until general onboarding copy is confirmed (`DEC-08`).
   - Dashboard shows `"Start a new purchase →"` for `EXPIRED` credits linking to `/book`, whereas `/book` displays `"Restart payment →"` (`POST .../payments` reusing `enrolmentId`) with a `"Purchase Test →"` option below when an `EXPIRED` unpaid enrolment is returned (`DEC-05`).

---

## 4. Verification Summary (`T39` Historical + Confirmed `8`-Suite & `2`-Suite Runs)

- **Historical Full Non-Phase-5 Unit + V8 Coverage Run (`T39` Baseline):**
  - **`50` test suites passed (`0` failed), `792` tests passed, `0` failed, `1` intentionally skipped (`R6.3`), `793` total tests (`35.296 s`).**
  - **V8 Coverage (`76` non-`Results` files):** Statements `95.49%` (`11869/12429`), Branches `88.07%` (`2039/2315`), Functions `82.75%` (`288/348`), Lines `95.49%` (`11869/12429`).
- **Confirmed Non-Phase-5 `8`-Suite Rerun (`Dashboard.tsx` & `PurchaseTest.payment-recovery.test.tsx` Fixes Verified):**
  - Earlier `8`-suite coverage-gap run (`6` passed / `2` failed: `189` passed, `2` failed in `12.206 s`) was fixed (`getActiveEnrolmentsByDeadline` comparator in `src/pages/Dashboard/Dashboard.tsx`; `#book-cta-error` targeted via `findByTestId('alert-error')` in `tests/pages/PurchaseTest.payment-recovery.test.tsx`).
  - Confirmed rerun **`node ./node_modules/jest/bin/jest.js tests/components/PaymentFailureCard.test.tsx tests/pages/Dashboard.test.tsx tests/pages/Dashboard.payment-recovery.test.tsx tests/pages/Checkout.resilience.test.tsx tests/pages/PurchaseReturn.test.tsx tests/pages/PurchaseTest.payment-recovery.test.tsx tests/hooks/useAuth.test.tsx tests/utils/checkIn.test.ts`**: **`8` suites passed, `191` tests passed, `0` failures.**
- **Confirmed Phase 5 `2`-Suite Run (`Results.test.tsx` & `PurchaseTest.test.tsx` incl. `R6.3`):**
  - Confirmed run **`node ./node_modules/jest/bin/jest.js tests/pages/Results.test.tsx tests/pages/PurchaseTest.test.tsx`**: **`2` suites passed, `42` tests passed, `0` failures.**
- **Combined Confirmed Targeted Total:** **`10` suites passed, `233` tests passed, `0` failures.** Expected React / mock / `getProducts` console warnings documented in [verification.md](./verification.md) remain non-failing test output (not globally suppressed).
- **Explicitly NOT Executed:** Full `51`-suite aggregate coverage refresh, `tests/integration/`, automated live Stripe iframe E2E (`T21`), BE suites (`D:\iet-enrolment-ms`), and blocked Phase 5 canonical retake start-gating / RO visibility (`T28`–`T33` remain incomplete due to BE/RO scope boundaries; `T40`, `T41`, `T42` confirmed completed by user).

See [verification.md](./verification.md) for the complete list of executed suites and V8 file breakdown, and [decisions.md](./decisions.md) for open product/API decisions (`DEC-01`–`DEC-11`).

---

## 5. Static Checks Executed & Results

Executed after all Phase 5 and non-Phase-5 source/test edits:
- `npm run typecheck` (`tsc -p tsconfig.build.json && tsc -p tsconfig.infra.json`): **Passed** (`exit 0`).
- Targeted ESLint (Phase 5: `npx eslint src/pages/Results/Results.tsx tests/pages/Results.test.tsx`): **Passed** (`exit 0`; `0` errors, `0` warnings).
- Targeted ESLint (non-Phase-5 fixes: `npx eslint src/pages/Dashboard/Dashboard.tsx tests/pages/PurchaseTest.payment-recovery.test.tsx`): **Passed** (`exit 0`; `0` errors; `0` warnings in `PurchaseTest.payment-recovery.test.tsx`; `5` pre-existing warnings in `Dashboard.tsx` lines `115, 116, 283, 653, 654`).
- `git diff --check`: **Passed** (`exit 0`).
- `npx tsc -p tsconfig.json --noEmit`: `0` errors across edited files (`exit 1` solely due to `2` known pre-existing errors in untouched `tests/pages/PurchaseTest.test.tsx` lines `386, 460`).
- `git -C D:\iet-enrolment-ms status --short`: **Empty** (`exit 0`, `D:\iet-enrolment-ms` unmodified).
