# Implementation Plan: Test Taker and RO Business Rules

Work is ordered by the `Depends on` fields and the Task Dependency Graph below, not by task number. A task is complete only when its acceptance criteria are met, its tests pass and relevant contracts/docs are updated.

**Standard Task Statuses:** `NOT STARTED` | `IN PROGRESS` | `FE COMPLETE` | `BE BLOCKED` | `AWAITING VERIFICATION` | `VERIFIED COMPLETE` | `OUT OF SCOPE` *(Phase 5 `T28–T33` reopened; see `decisions.md` `DEC-06`, `DEC-09`–`DEC-11`)*

**Ownership convention:** `FE` = `iet-ui-testtaker` (this repo). `BE` = `iet-enrolment-ms` (read-only from this workspace; BE tasks are tracked here for dependency visibility and are not FE work). `RO` = RO Portal / result services outside this workspace. `Product` = product decision owner. `Owner: unconfirmed` means no owner has been agreed and none may be assumed.

**Task field convention:** each task carries `Owner`, `Depends on`, `Gate`, `Execution`, `Action`, `Acceptance` and `_Requirements_`/`Decisions`. `Acceptance` is derived only from `requirements.md` (R1–R9, non-functional section), `design.md` §11 (mandatory boundary tests), the steering file (`.kiro/steering/test-business-rules.md`) and the evidence already recorded for the task. Where none of these defines acceptance, the field says so instead of inventing criteria. For `[x]` tasks, `Acceptance` points to the recorded evidence.

**Decision resolution:** a decision (`DEC-xx`) is `RESOLVED` only when `decisions.md` records FE, BE and Product approval for it (all three). Register status alone (`OPEN` / `BLOCKED` / `APPROVED`) is not resolution.

**Dependency labels:** `VERIFIED` = the dependency is stated in `requirements.md`, `design.md`, `decisions.md` or recorded evidence. `ASSUMED` = an engineering inference not stated in those sources, to be confirmed by the task owner. Every `Depends on` entry is marked `VERIFIED` or `ASSUMED`.

**Execution values:**
- `NON-EXECUTABLE IN FE REPOSITORY`: BE/RO-owned work; listed for dependency visibility only.
- `FE-EXECUTABLE`: can be done in this repository.
- `MANUAL GATE`: manual review/sign-off or external confirmation; not an executable task; must not be run or auto-completed.
- `MIXED (BE part NON-EXECUTABLE IN FE REPOSITORY; FE part FE-EXECUTABLE)`: the task states precisely which part is which.

**Scope guard:** No task introduces self-service refund, purchase cancellation, rescheduling/booking dates, two-test bundles, a Moonshot voucher engine, or client-side Promotion Code validation.

---

## Overview

Tracks FE, BE and RO work for requirements R1-R9. BE and RO items are listed for dependency visibility only.

## Per-decision implementation gates

`T3` is a manual gate: it stays open until `decisions.md` records FE, BE and Product approval for each of `DEC-01`–`DEC-11`. Until then, work is gated per decision rather than globally. A task may start when its own gating decisions are `RESOLVED` (per the definition above) and its `Depends on` tasks are done. Where a task's gate is a DEC with only a minor open item, the table says so.

| Decision | Gates (do not start until resolved) | Owner of resolution | Register status |
|---|---|---|---|
| `DEC-01` | T24; T27; T7 (window transitions, `ASSUMED`) | Product + BE | OPEN |
| `DEC-02` | T6 (age rule); 34.1 and 34.2 (`UNDER_MINIMUM_AGE`) | Product + BE | OPEN |
| `DEC-03` | T10; T13 | BE + Product | BLOCKED |
| `DEC-04` | T7 (`INVALID_LIFECYCLE_TRANSITION`); 25.1/25.2 (`TEST_WINDOW_EXPIRED`); 28.1/28.2 (`RESULT_PENDING_BEFORE_NEXT_TEST`); T31 (`RESULT_NOT_AVAILABLE_TO_RO`); 34.1–34.3; T44 (new codes) | BE + Product | BLOCKED |
| `DEC-05` | None blocking (T22, T23, T36 have no gate). Minor `EXPIRED` copy and OpenAPI prose items are non-blocking | Product / BE | APPROVED (register label only; unresolved, no sign-off recorded; minor items OPEN; Dashboard `PENDING` `POST .../payments` clarification OPEN) |
| `DEC-06` | T6 (test-start and RO-visibility parts); 28.1/28.2; T29; T30 (start side); T31; T32; T33; T43 | Product + BE + RO Portal | OPEN / BE BLOCKED |
| `DEC-07` | 25.1/25.2; T7 (expiry transition, `ASSUMED`) | BE | BLOCKED |
| `DEC-08` | Onboarding copy part of T24 only | Product | OPEN |
| `DEC-09` | T6 (test-start and RO-visibility parts); 28.1/28.2; T29; T30 (start side); T31; T32; T33; T43 | Product + BE + Downstream Test Platform | OPEN |
| `DEC-10` | T29 (copy in `TestPrepare.tsx` only; do not edit before Product decides); T33 | Product | OPEN |
| `DEC-11` | T6 (RO-visibility part); 28.1/28.2; T31; T32; T33; T43 | Product + BE | OPEN |

Manual gates that are not decisions: `T3` (sign-off) and the T21 E2E tooling decision (not a `DEC`; owner unconfirmed).

---

## Tasks

### Phase 0: Inspect and map
- [x] 1. **T1** — `VERIFIED COMPLETE (available scope)`: Read existing FE/BE repos, OpenAPI/AsyncAPI contracts and lifecycle/payment code. *(Reviewed: FE `D:\HST`, `openAPI.yaml`, and BE `D:\iet-enrolment-ms` handlers/models, read-only. **External dependencies, not reviewed:** AsyncAPI specs, RO portal repositories and IDV/system-check services reside outside this workspace; their contracts must be confirmed by their owners.)*
  - Owner: FE (mapping); external owners confirm AsyncAPI/RO/IDV contracts.
  - Depends on: none.
  - Gate: none.
  - Execution: FE-EXECUTABLE (done).
  - Action: none for FE (done). External owners confirm the contracts listed as not reviewed.
  - Acceptance: met for the available scope per the evidence above. AsyncAPI, RO and IDV contracts remain unconfirmed.
  - _Requirements: R1–R9 (mapping only)_
- [x] 2. **T2** — `VERIFIED COMPLETE`: Complete `design.md` Section 2 with concrete modules/files and existing error/status mappings. *(Section 2 maps existing FE/BE files, missing implementations, missing contracts, owners, and actual confirmation/window lifecycle; Phase 5 reopened and classified.)*
  - Owner: FE.
  - Depends on: T1 (VERIFIED: recorded evidence).
  - Gate: none.
  - Execution: FE-EXECUTABLE (done).
  - Action: none (done). Keep `design.md` §2 consistent with `verification.md` (see Notes).
  - Acceptance: met per the evidence above (`design.md` §2).
  - _Requirements: R1–R9 (mapping only)_
- [ ] 3. **T3** — `IN PROGRESS`: Stop and obtain FE/BE/technical review of the mapping. Do not code before review. *(Awaiting formal FE/BE/Product sign-off on `DEC-01`–`DEC-11`; see `decisions.md`.)*
  - Owner: FE, BE and Product (all three approvals required).
  - Depends on: T2 (VERIFIED: recorded evidence).
  - Gate: none (this task is the sign-off gate itself).
  - Execution: MANUAL CHECKPOINT - NON-EXECUTABLE. Requires FE, BE and Product sign-off. Must not be run, executed or auto-completed by the Run Tasks workflow or any agent.
  - Action: circulate `design.md` §2 and `decisions.md`; record FE, BE and Product approval per decision in the `decisions.md` sign-off register section. No code change. **This task stays open until all required approvals are recorded in `decisions.md`.** Process note: FE work done before this sign-off includes T19, T20, T22, T23, T26 and T35–T37, and also the FE parts of T21, T24, T25, T28, T30 and T34 recorded in `traceability.md` sections 2.5–2.7; `pr-readiness.md` discloses this.
  - Acceptance: FE, BE and Product approval recorded for each of `DEC-01`–`DEC-11` in `decisions.md` (sign-off register section).
  - _Requirements: R1–R9; Decisions: DEC-01–DEC-11_

### Phase 1: Rules foundation *(BE-owned; not FE work)*
- [ ] 4. **T4** — `NOT STARTED`: Add/extend typed `BusinessRulesConfig` with 5 purchases, 720 hours, 21 days, 48 hours and 24 months. *(BE-owned `D:\iet-enrolment-ms`; BE has partial env/model constants `5`, `30` days, `21` days without a central `BusinessRulesConfig` covering `48h`/`24m`; FE keeps age `18` config in `ageEligibility.ts`.)*
  - Owner: BE.
  - Depends on: none.
  - Gate: none.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): create one config module; replace literals in `model.ts` and `environment.common.ts`. FE must not gain rolling-window or retake literals.
  - Acceptance: one typed config holds the steering-file values (5 purchases, 720 hours, 21 days, 48 hours, 24 months); handlers contain no duplicated rule literals (Definition of done).
  - _Requirements: R1.1, R1.4, R5.1, R5.2, R8.2; Non-functional: UTC persistence_
- [ ] 5. **T5** — `IN PROGRESS`: Add/integrate an injectable UTC clock. *(FE helpers accept optional `Date` injection & parse UTC ISO; BE `model.ts` uses `new Date()` directly without an injected `Clock`.)*
  - Owner: BE (open work); FE part done.
  - Depends on: none.
  - Gate: none.
  - Execution: MIXED (BE part NON-EXECUTABLE IN FE REPOSITORY: inject `Clock` in BE; FE part FE-EXECUTABLE and done: injectable `getTestWindowStatus(now)` and `validateTestTakerDateOfBirth(referenceDate)`).
  - Action (BE): inject `Clock` into eligibility/lifecycle code. Action (FE, done): keep `getTestWindowStatus(now)` and `validateTestTakerDateOfBirth(referenceDate)` injectable.
  - Acceptance: production uses UTC now and tests use a fixed clock (`design.md` §3.4); no direct `new Date()` in rule/lifecycle code.
  - _Requirements: R1.4, R5.1–R5.3; Non-functional: injectable clock_
- [ ] 6. **T6** — `IN PROGRESS`: Add/extend the central `EligibilityService` and unit-test its public decisions. *(BE `model.ts` implements `assertPurchaseLimitNotReached`; no central `EligibilityService` covering purchase, start, and RO visibility exists.)*
  - Owner: BE.
  - Depends on: T4 (ASSUMED), T5 (VERIFIED: `design.md` §3.4).
  - Gate: `DEC-02` (age rule); `DEC-06`, `DEC-09`, `DEC-11` (test-start and RO-visibility parts).
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): extract purchase, test-start and RO-visibility decisions into one service and unit-test each decision. The purchase decision is not gated by the `DEC` list above.
  - Acceptance: handlers call one service for purchase, test-start and RO-visibility decisions (`design.md` §3.2); each public decision has unit tests.
  - _Requirements: R1.1–R1.5, R6.1–R6.3, R8.1; Decisions: DEC-02, DEC-06, DEC-09, DEC-11_
- [ ] 7. **T7** — `IN PROGRESS`: Add/extend `LifecycleService` transition validation and `AuditEvent` recording. *(BE has inline transition helpers, item audit fields, and `EnrolmentChanged` stream pipe, but no central `LifecycleService` table or `AuditEvent` store.)*
  - Owner: BE.
  - Depends on: T5 (VERIFIED: `design.md` §3.4).
  - Gate: `DEC-04` (`INVALID_LIFECYCLE_TRANSITION`); `DEC-01` and `DEC-07` for window/expiry transitions (gate `ASSUMED`).
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): add transition table, reject invalid transitions with `INVALID_LIFECYCLE_TRANSITION`, write the lifecycle `AuditEvent` (entity, prior/new status, timestamp, correlation/actor). FE emits no audit events. This task covers the generic lifecycle-transition audit (R7.3) only; the result-visibility-change audit (R8.3) belongs to T43.
  - Acceptance: every lifecycle transition passes the approved transition table and records an auditable event with entity, prior status, new status, timestamp and correlation/actor where available (R7.3).
  - _Requirements: R5.3, R7.3, R9.1; Decisions: DEC-04, DEC-01, DEC-07_

### Phase 2: Purchase limit
- [ ] 8. **T8** — `AWAITING VERIFICATION`: Implement the qualifying-purchase query using authoritative `COMPLETED` payments across all products. *(BE implemented `assertPurchaseLimitNotReached` in `model.ts`; FE passthrough passed 50-suite run; BE test verification lives outside `D:\HST`.)*
  - Owner: BE (verification evidence); FE passthrough verified.
  - Depends on: none (already implemented; verification only).
  - Gate: none.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): run/confirm BE unit tests for count `0`, `4`, `5`, cross-product, and non-`COMPLETED` exclusion.
  - Acceptance: `design.md` §11 tests 1, 2, 3, 6 and 7 pass in BE.
  - _Requirements: R1.1, R1.2, R1.5, R2.1, R2.2_
- [ ] 9. **T9** — `AWAITING VERIFICATION`: Implement exact rolling-window calculation and `nextEligibleAt`. *(BE implemented `model.ts` `windowDays = 30` & `nextEligibleAt`; FE display passed 50-suite run; BE boundary tests live outside `D:\HST`.)*
  - Owner: BE (verification evidence); FE display verified.
  - Depends on: none (already implemented; verification only).
  - Gate: none.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): confirm tests for 1 ms inside and exactly 720 h boundary; `nextEligibleAt` = oldest included completion + 720 h.
  - Acceptance: `design.md` §11 tests 4 and 5 pass in BE; `nextEligibleAt` equals the oldest included completion plus 720 hours (`design.md` §5.1).
  - _Requirements: R1.3, R1.4_
- [ ] 10. **T10** — `BE BLOCKED`: Make purchase checks/completion concurrency-safe per identity using the repository-approved transaction/locking/idempotency approach. *(BE `model.ts` L287–L288 explicitly notes read-only query with no transactional/conditional locking; FE has single-tab click guards only. `DEC-03`.)*
  - Owner: BE, with Product input on the design.
  - Depends on: T6 (ASSUMED), T8 (ASSUMED), T9 (ASSUMED), T12 (ASSUMED).
  - Gate: `DEC-03`.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): add conditional write/transaction so concurrent completions cannot exceed 5. Not solvable in FE. **The concurrency design is intentionally left open for BE and Product to decide** (for example where the guard sits relative to Stripe session creation and payment completion, per `design.md` §5.1 step 6). No refund or cancellation capability may be introduced to resolve it.
  - Acceptance: two concurrent qualifying completions near the limit never exceed 5 (`design.md` §11 test 10; R1.6).
  - _Requirements: R1.6, R2.3; Decisions: DEC-03_
- [ ] 11. **T11** — `AWAITING VERIFICATION`: Add `PURCHASE_LIMIT_REACHED` to the API contract with `title`, `message`, `code` and `nextEligibleAt`. *(Implemented in BE `model.ts`/`http-error.ts` and synced `openAPI.yaml`; FE `apiClient` + UI passed 50-suite run; BE contract test run outside `D:\HST`.)*
  - Owner: BE defines the contract and runs the contract test; FE synchronises the repo copy of `openAPI.yaml` and verifies it matches BE `openapi.yaml`. FE does not edit the contract.
  - Depends on: none (already implemented; verification only).
  - Gate: none.
  - Execution: MIXED (BE part NON-EXECUTABLE IN FE REPOSITORY: contract definition and contract test; FE part FE-EXECUTABLE: copy BE `openapi.yaml` into root `openAPI.yaml` and verify they match).
  - Action: BE confirms the contract test. FE copies the BE-published `openapi.yaml` into the FE root `openAPI.yaml` and verifies the two match.
  - Acceptance: the `409` response carries `title`, `message`, `code = PURCHASE_LIMIT_REACHED` and `nextEligibleAt` (R1.2, R1.3), and the FE copy of `openAPI.yaml` matches BE `openapi.yaml`.
  - _Requirements: R1.2, R1.3, R9.1_
- [ ] 12. **T12** — `AWAITING VERIFICATION`: Apply the decision at all endpoints/commands that can create or complete a qualifying purchase. *(Applied in BE `post.ts` & `post-payment.ts`; BE verification outside `D:\HST`.)*
  - Owner: BE.
  - Depends on: none (already implemented; verification only).
  - Gate: none.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): confirm both `POST .../enrolments` and `POST .../enrolments/{id}/payments` return `409 PURCHASE_LIMIT_REACHED`.
  - Acceptance: both endpoints reject the sixth qualifying purchase with `409 PURCHASE_LIMIT_REACHED` (R1.2; `design.md` §11 test 3).
  - _Requirements: R1.2, R1.5, R2.1_
- [ ] 13. **T13** — `BE BLOCKED`: Add unit, integration and concurrency tests for R1 and R2 boundary cases. *(FE R1/R2 single-tab/status unit tests passed 50-suite run; BE unit/integration/concurrency tests belong to `iet-enrolment-ms`, with concurrency test blocked on `T10`.)*
  - Owner: BE.
  - Depends on: T8 (ASSUMED), T9 (ASSUMED), T12 (ASSUMED), T10 (VERIFIED: recorded note that the concurrency test is blocked on T10). R2.3/R2.4 webhook and zero-total tests are owned by T18, not T13.
  - Gate: `DEC-03`.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): implement `design.md` §11 tests 1–7 and 10. FE tests already exist.
  - Acceptance: `design.md` §11 tests 1–7 and 10 pass in BE.
  - _Requirements: R1.1–R1.6, R2.1, R2.2; Decisions: DEC-03_

### Phase 3: Stripe Promotion Codes
- [ ] 14. **T14** — `AWAITING VERIFICATION`: Enable Stripe Promotion Codes when creating Checkout Sessions. Do not hard-code a code. *(BE `checkout.ts` sets `allow_promotion_codes: true`; BE unit verification outside `D:\HST`.)*
  - Owner: BE.
  - Depends on: none (already implemented; verification only).
  - Gate: none.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): confirm unit test asserting `allow_promotion_codes: true` and no literal codes.
  - Acceptance: Checkout Sessions are created with Promotion Codes enabled and no promotion code appears in application logic (R3.1; steering §3.11).
  - _Requirements: R3.1_
- [ ] 15. **T15** — `AWAITING VERIFICATION`: Confirm Stripe remains responsible for validation, discount, expiry and redemption limits. *(BE `checkout.ts` & FE `Checkout.tsx` delegate cleanly; BE/live verification outside `D:\HST`.)*
  - Owner: BE confirms BE; FE confirms `iet-ui-testtaker`.
  - Depends on: none (verification only).
  - Gate: none.
  - Execution: MIXED (BE part NON-EXECUTABLE IN FE REPOSITORY: confirm BE has no voucher engine; FE part FE-EXECUTABLE: confirm this repo has no voucher engine or client-side code validation).
  - Action: confirm no voucher engine or client-side code validation exists in either repo.
  - Acceptance: neither repo contains a voucher engine or custom promotion-code validation (R3.2).
  - _Requirements: R3.2_
- [ ] 16. **T16** — `AWAITING VERIFICATION`: Handle successful zero-total checkout through the standard completed-payment path. *(BE `checkout.ts` `no_payment_required` + `event-worker.ts`; FE `$0` `COMPLETED` unit tests passed 50-suite run; live BE webhook verification outside `D:\HST`.)*
  - Owner: BE (webhook path); FE `$0` consumer verified.
  - Depends on: none (already implemented; verification only).
  - Gate: none.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): confirm webhook test for 100% discount marking `COMPLETED` and counting once.
  - Acceptance: a 100% discounted checkout marks payment `COMPLETED` and counts once (R2.4; `design.md` §11 test 8); FE does not require a positive-value card payment (R3.5).
  - _Requirements: R2.4, R3.5_
- [ ] 17. **T17** — `AWAITING VERIFICATION`: Verify webhook/server processing is authoritative and idempotent; redirect alone never marks success. *(FE polling passed 50-suite & 8-suite `PurchaseReturn.test.tsx`; BE `payment.eventIds` deduplication verified read-only; BE webhook test suite outside `D:\HST`.)*
  - Owner: BE (webhook idempotency); FE polling already covered.
  - Depends on: none (already implemented; verification only).
  - Gate: none.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): confirm duplicate-event test. FE polling is already covered.
  - Acceptance: a duplicate Stripe event counts the purchase once (R2.3; `design.md` §11 test 9); the FE return route reads authoritative state and never infers success from the redirect (R3.6).
  - _Requirements: R2.3, R3.6_
- [ ] 18. **T18** — `AWAITING VERIFICATION`: Add BE tests for no-code, valid discount, invalid code behaviour boundary, 100% discount and duplicate webhook. *(Owned in `D:\iet-enrolment-ms`, outside `D:\HST`.)*
  - Owner: BE.
  - Depends on: T14 (ASSUMED), T16 (ASSUMED), T17 (ASSUMED).
  - Gate: none.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): confirm BE tests cover Promotion Codes enabled, the 100% discount path and duplicate-webhook idempotency. Stripe-hosted validation feedback and revised-total display (R3.3, R3.4) cannot be asserted by BE tests and belong to T21.
  - Acceptance: BE tests cover R2.3, R2.4, R3.1, R3.2 and R3.5 (`design.md` §11 tests 8 and 9).
  - _Requirements: R2.3, R2.4, R3.1, R3.2, R3.5_
- [x] 19. **T19** — `VERIFIED COMPLETE`: Expose Stripe's native Promotion Code input in the existing checkout integration; do not build a Moonshot voucher input. *(FE verified in `Checkout.tsx`, `Checkout.test.tsx`, and `Checkout.resilience.test.tsx`, passing both 50-suite and 8-suite runs.)*
  - Owner: FE.
  - Depends on: T14 (VERIFIED: BE enables Promotion Codes on the session; recorded note).
  - Gate: none.
  - Execution: FE-EXECUTABLE (done).
  - Action: none (done).
  - Acceptance: met per the evidence above. `Checkout.tsx` mounts Stripe Embedded Checkout with no Moonshot voucher input.
  - _Requirements: R3.2 (R3.1 is BE session creation, covered by T14)_
- [x] 20. **T20** — `VERIFIED COMPLETE`: Ensure the FE return route retrieves current payment/enrolment state and handles pending processing safely. *(FE verified in `PurchaseReturn.tsx`, `PurchaseReturn.test.tsx`, and `PurchaseReturn.payment-status.test.tsx`, passing both 50-suite and 8-suite runs.)*
  - Owner: FE.
  - Depends on: none.
  - Gate: none.
  - Execution: FE-EXECUTABLE (done).
  - Action: none (done).
  - Acceptance: met per the evidence above.
  - _Requirements: R3.6, R7.2_
- [ ] 21. **T21** — `IN PROGRESS`: Add FE tests for valid, invalid and 100%-discount journeys. *(`$0` promo & delegation unit tests passed in 50-suite run; automated offline Jest tests mock `@stripe/react-stripe-js`, so automated invalid/partial Stripe iframe UI journeys require live Playwright/Stripe E2E.)*
  - Owner: FE. Tooling decision owner: unconfirmed (FE lead and Product to confirm).
  - Depends on: T14 (ASSUMED), T16 (ASSUMED); **a recorded E2E tooling decision** (see below).
  - Gate: none (not a `DEC` gate); gated by the recorded E2E tooling decision.
  - Execution: FE-EXECUTABLE (blocked until the tooling decision is recorded).
  - Action (FE): **Record the E2E tooling decision first.** No E2E harness (Playwright or Cypress) is declared in `package.json` as of this review, and none may be assumed. The decision is unmade and its owner is unconfirmed. If a harness is approved, add an E2E (non-Jest) spec for invalid-code feedback and partial discount against Stripe test mode. Do not weaken the Jest mocks or add test-only code in `src/`.
  - Acceptance: R3.3, R3.4 and R3.5 each have automated coverage (non-functional requirement: every acceptance criterion has automated test coverage). No alternative acceptance path is defined. The `$0` unit coverage already exists (R3.5).
  - _Requirements: R3.3, R3.4, R3.5_

### Phase 4: Enrolment and test validity
- [ ] 22. **T22** — `FE COMPLETE`: Remove/avoid the superseded one-active-enrolment-per-product validation. *(FE implemented across `/book`, `/checkout`, `/dashboard` and verified across `50`-suite baseline + `8`-suite [`Dashboard.test.tsx`, `PurchaseTest.payment-recovery.test.tsx`] + `2`-suite [`PurchaseTest.test.tsx`] runs; BE `post.ts` inspected read-only; BE test execution outside `D:\HST`.)*
  - Owner: BE confirms BE tests; FE complete.
  - Depends on: none.
  - Gate: none (`DEC-05` minor copy/OpenAPI prose items are non-blocking).
  - Execution: MIXED (BE part NON-EXECUTABLE IN FE REPOSITORY: confirm BE test; FE part FE-EXECUTABLE and done).
  - Action (BE): confirm BE test only. No further FE change.
  - Acceptance: no one-active-enrolment-per-product validation exists in FE or BE (R4.3).
  - _Requirements: R4.3; Decisions: DEC-05_
- [x] 23. **T23** — `VERIFIED COMPLETE`: Implement continuation of an existing unpaid enrolment in the FE flow. *(FE complete across `/book`, `/checkout`, `/dashboard`, `/purchase/return` + `D3` fix; verified across `50`-suite baseline + latest `8`-suite [`191/191`] and `2`-suite [`42/42`] runs; minor `EXPIRED` copy & omitted `GET /enrolments` resume fields tracked in `DEC-05`.)*
  - Owner: FE.
  - Depends on: none.
  - Gate: none (`DEC-05` minor items are non-blocking).
  - Execution: FE-EXECUTABLE (done).
  - Action: none (done). Minor `EXPIRED` copy and OpenAPI prose remain `OPEN` in `DEC-05`.
  - Acceptance: met per the evidence above.
  - _Requirements: R4.1, R4.2, R9.3; Decisions: DEC-05_
- [ ] 24. **T24** — `BE BLOCKED`: Establish the 21-day UTC test window once, from authoritative payment completion/equivalent existing purchase timestamp. *(FE honest unopened-window messaging & zero client date invention verified across `50`-suite + `8`-suite [`Dashboard.test.tsx`] + `2`-suite runs; BE `model.ts` still opens `testWindow` at `CONFIRMED`, not payment completion — `DEC-01`.)*
  - Owner: BE; Product for `DEC-01` and onboarding copy (`DEC-08`).
  - Depends on: T4 (ASSUMED), T5 (ASSUMED), T7 (ASSUMED).
  - Gate: `DEC-01` (and `DEC-08` for onboarding copy only).
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): open `testWindow` on `payment.status = COMPLETED`, idempotent across retries/duplicate events. Onboarding copy: `DEC-08`.
  - Acceptance: the window opens at the authoritative purchase timestamp and closes exactly 21 × 24 hours later, stored in UTC (R5.1, R5.2); retry, refresh or duplicate events do not reset it (`design.md` §11 test 11); enrolment is not set to `CONFIRMED` by payment completion (R7.2).
  - _Requirements: R5.1, R5.2, R7.2; Decisions: DEC-01, DEC-08_
- [ ] 25. **T25** — `BE BLOCKED`: Implement expiry through the lifecycle service and render the expired state with purchase-new-test action. *(FE display & boundary guards verified across `50`-suite + `8`-suite [`Dashboard.test.tsx`] + `2`-suite [`PurchaseTest.test.tsx`] runs; BE `LifecycleService` expiry transition, `EXPIRED` `EnrolmentStatus`, and `TEST_WINDOW_EXPIRED` error code missing — `DEC-07`.)*
  - Owner: BE (transition, status, error code, sub-task 25.1); FE follow-up after the BE contract exists (sub-task 25.2).
  - Depends on: 25.1, 25.2 (VERIFIED: sub-tasks of this task).
  - Gate: `DEC-07`, `DEC-04` (for `TEST_WINDOW_EXPIRED`).
  - Execution: MIXED (BE part 25.1 NON-EXECUTABLE IN FE REPOSITORY; FE part 25.2 FE-EXECUTABLE).
  - Action: see sub-tasks 25.1 and 25.2. FE already hides steps and offers purchase only, never rescheduling.
  - Acceptance: an unused credit expires through the lifecycle transition with an audit event when the window closes (R5.3, R7.3; `design.md` §11 test 12); the expired state offers a new purchase and no rescheduling (R5.4).
  - _Requirements: R5.3, R5.4, R7.3, R9.1; Decisions: DEC-07, DEC-04_
  - [ ] 25.1 BE: add the `EXPIRED` transition/job, the `EXPIRED` `EnrolmentStatus` and the `TEST_WINDOW_EXPIRED` error code.
    - Owner: BE.
    - Depends on: T7 (VERIFIED: R5.3, `design.md` §3.3), T24 (ASSUMED).
    - Gate: `DEC-07`, `DEC-04`.
    - Execution: NON-EXECUTABLE IN FE REPOSITORY.
    - _Requirements: R5.3, R7.3_
  - [ ] 25.2 FE follow-up: extend the FE `EnrolmentStatus` mapping and expired-state UI after BE ships `EXPIRED`; offer a new purchase only, no rescheduling (R5.4).
    - Owner: FE.
    - Depends on: 25.1 (VERIFIED: existing T25 note), T44 (VERIFIED: approved ordering; FE contract-dependent mapping follows contract sync).
    - Gate: `DEC-07`, `DEC-04`.
    - Execution: FE-EXECUTABLE.
    - _Requirements: R5.4, R9.1_
- [ ] 26. **T26** — `FE COMPLETE`: Ensure payment completion does not directly set enrolment `CONFIRMED`; preserve downstream acknowledgement. *(FE confirmation-wait & HTTPS launch URL UX verified across `50`-suite + `8`-suite + `2`-suite runs; BE `model.ts` inspected read-only; BE tests outside `D:\HST`.)*
  - Owner: BE confirms BE tests; FE complete.
  - Depends on: none.
  - Gate: none.
  - Execution: MIXED (BE part NON-EXECUTABLE IN FE REPOSITORY: confirm BE tests; FE part FE-EXECUTABLE and done).
  - Action (BE): confirm tests only.
  - Acceptance: payment completion alone never sets enrolment `CONFIRMED`, and the downstream acknowledgement flow continues (R7.1, R7.2).
  - _Requirements: R7.1, R7.2; Decisions: DEC-01_
- [ ] 27. **T27** — `AWAITING VERIFICATION`: Add tests for payment retry, duplicate events, window boundaries and lifecycle separation. *(FE suites verified across `50`-suite baseline + `8`-suite [`191/191`] + `2`-suite [`42/42`] runs; BE webhook duplicate-event & lifecycle tests belong to `iet-enrolment-ms`.)*
  - Owner: BE (FE suites already pass).
  - Depends on: T17 (VERIFIED), T24 (VERIFIED), 25.1 (VERIFIED), T22 (ASSUMED), T26 (ASSUMED).
  - Gate: `DEC-01`.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): add duplicate-event, window-boundary (21 × 24 h) and lifecycle-separation tests.
  - Acceptance: `design.md` §11 tests 9, 11 and 12 pass in BE; lifecycle separation (R7.2) is tested.
  - _Requirements: R2.3, R4.2, R5.1, R5.3, R7.1, R7.2; Decisions: DEC-01_

### Phase 5: Retake and results — `REOPENED` *(Canonical `R6`, `R8` — `BE BLOCKED` / `OUT OF SCOPE` / Partial FE Verification)*
- [ ] 28. **T28** — `BE BLOCKED`: Implement test-start eligibility that blocks another test while a submitted attempt is awaiting a result. *(Canonical `R6.1` start-gating is **`BE BLOCKED`**: BE lacks `SUBMITTED`/`RESULT_PENDING`, `.result` schema, `TestAttempt`/`Result`/start-eligibility APIs, and `RESULT_PENDING_BEFORE_NEXT_TEST`; independently supported FE availability UI hardening in `src/pages/Results/Results.tsx` passed `Results.test.tsx` [`2`-suite run `42/42`, `0` failures] — `DEC-06`, `DEC-09`, `DEC-11`.)*
  - Owner: BE; Product for the decisions; FE follow-up in 28.2.
  - Depends on: 28.1, 28.2 (VERIFIED: sub-tasks of this task).
  - Gate: `DEC-06`, `DEC-09`, `DEC-11`, `DEC-04` (for the error code).
  - Execution: MIXED (BE part 28.1 NON-EXECUTABLE IN FE REPOSITORY; FE part 28.2 FE-EXECUTABLE).
  - Action: see sub-tasks 28.1 and 28.2. FE must not gate start locally.
  - Acceptance: a Test Taker with a submitted attempt and no available result cannot start another test (R6.1; `design.md` §11 test 13).
  - _Requirements: R6.1, R9.1; Decisions: DEC-06, DEC-09, DEC-11, DEC-04_
  - [ ] 28.1 BE: add attempt/result state, the start-eligibility endpoint and `RESULT_PENDING_BEFORE_NEXT_TEST`.
    - Owner: BE.
    - Depends on: T6 (VERIFIED: `design.md` §3.2), T7 (VERIFIED: `design.md` §3.3).
    - Gate: `DEC-06`, `DEC-09`, `DEC-11`, `DEC-04`.
    - Execution: NON-EXECUTABLE IN FE REPOSITORY.
    - _Requirements: R6.1_
  - [ ] 28.2 FE follow-up: branch on the error code only; FE must not gate start locally; add R6.1/R6.2 FE tests.
    - Owner: FE.
    - Depends on: 28.1 (VERIFIED), T44 (VERIFIED: approved ordering; FE contract-dependent mapping follows contract sync).
    - Gate: `DEC-06`, `DEC-09`, `DEC-11`, `DEC-04`.
    - Execution: FE-EXECUTABLE.
    - _Requirements: R6.1, R6.2, R9.1_
- [ ] 29. **T29** — `BE BLOCKED`: Re-evaluate start eligibility when result becomes available/released. *(Canonical `R6.2` cannot distinguish submitted-awaiting-result vs released `COMPLETED` tests without BE `Result` / `TestAttempt` / start-eligibility contracts; `TestPrepare.tsx` `"one-time test"` copy ambiguity tracked in `DEC-10`.)*
  - Owner: BE; Product for `DEC-10` copy.
  - Depends on: 28.1 (VERIFIED).
  - Gate: `DEC-06`, `DEC-09`, `DEC-10` (copy only).
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (BE): re-evaluate on result release. Copy in `TestPrepare.tsx` awaits Product (`DEC-10`); do not edit it before then.
  - Acceptance: start eligibility is re-evaluated when the result is released (R6.2; `design.md` §11 test 14).
  - _Requirements: R6.2; Decisions: DEC-06, DEC-09, DEC-10_
- [ ] 30. **T30** — `FE COMPLETE` *(Purchase side — `R6.3`)* / `BE BLOCKED` *(Start side)*: Keep purchase eligibility separate from start eligibility. *(FE purchase separation verified in `PurchaseTest.test.tsx` [incl. `R6.3`] & `Results.test.tsx` [`2`-suite run `42/42`, `0` failures]; BE test-submission/result-release lifecycle and server-side start-eligibility enforcement remain `BE BLOCKED`.)*
  - Owner: FE (purchase side, done); BE (start side).
  - Depends on: 28.1 (VERIFIED; start side only).
  - Gate: `DEC-06`, `DEC-09` (start side). Purchase side: none.
  - Execution: MIXED (BE part NON-EXECUTABLE IN FE REPOSITORY: start-side enforcement; FE part FE-EXECUTABLE and done: purchase side).
  - Action (BE): enforce start eligibility server-side. FE purchase side needs no change.
  - Acceptance: purchase eligibility and test-start eligibility are separate decisions (R6.3). The purchase side is met per the evidence above.
  - _Requirements: R6.3, R1.1; Decisions: DEC-06, DEC-09_
- [ ] 31. **T31** — `OUT OF SCOPE` / `BE BLOCKED`: Implement/verify RO result visibility: hide withheld/disqualified results. *(Canonical `R8.1` belongs to RO Portal & BE Result repos outside `D:\HST`; prompt-level ID verification / system-check scope & `CheckInIdentity.tsx` capture-only boundary tracked in `DEC-09`.)*
  - Owner: RO / BE (owner split to be confirmed under `DEC-09`); none in this repo.
  - Depends on: T6 (VERIFIED: `design.md` §3.2), T7 (VERIFIED: `design.md` §3.3).
  - Gate: `DEC-06`, `DEC-09`, `DEC-11`, `DEC-04` (for `RESULT_NOT_AVAILABLE_TO_RO`).
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (RO/BE): none in this repo. Do not add RO code or fabricate IDV/RO APIs here.
  - Acceptance: withheld or disqualified results are never exposed to an RO (R8.1; `design.md` §11 test 15).
  - _Requirements: R8.1, R9.1; Decisions: DEC-06, DEC-09, DEC-11, DEC-04_
- [ ] 32. **T32** — `OUT OF SCOPE` / `BE BLOCKED`: Flag results older than 24 months without automatically hiding/cancelling. *(Canonical `R8.2` belongs to RO Portal & BE Result repos outside `D:\HST`; Test Taker `/results` cancelled/withheld rules & mixed `.result` + pending-result UX tracked under `DEC-09` & `DEC-11`.)*
  - Owner: RO / BE (owner split to be confirmed under `DEC-09`); none in this repo.
  - Depends on: T31 (ASSUMED).
  - Gate: `DEC-06`, `DEC-09`, `DEC-11`.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (RO/BE): none in this repo. Test Taker `/results` rules wait on `DEC-11`.
  - Acceptance: results older than 24 months are flagged and not automatically cancelled or hidden (R8.2; `design.md` §11 test 16).
  - _Requirements: R8.2; Decisions: DEC-06, DEC-09, DEC-11_
- [ ] 33. **T33** — `BE BLOCKED` *(Partial FE unit verification)*: Add tests for retake and RO visibility requirements. *(`tests/pages/Results.test.tsx` [`15` tests] and `tests/pages/PurchaseTest.test.tsx` [incl. `R6.3`] passed [`2` suites, `42` tests, `0` failures]; canonical `R6.1`–`R6.2` retake start-gating, IDV upload, and `R8` RO visibility suites remain `BE BLOCKED` / `OUT OF SCOPE`.)*
  - Owner: FE (R6.3 and `/results` tests, exist); BE/RO (R6.1, R6.2, R8.1, R8.2 suites; R8.3 test to be defined by the T43 owner).
  - Depends on: 28.1 (VERIFIED), 28.2 (VERIFIED), T29 (VERIFIED), T30 (VERIFIED), T31 (VERIFIED), T32 (VERIFIED), T43 (VERIFIED: R8.3 test target).
  - Gate: `DEC-06`, `DEC-09`, `DEC-10`, `DEC-11`.
  - Execution: MIXED (BE/RO part NON-EXECUTABLE IN FE REPOSITORY: R6.1/R6.2 BE suites and R8 suites; FE part FE-EXECUTABLE: R6.1/R6.2 FE tests via 28.2, existing R6.3 and `/results` tests).
  - Action: FE `R6.3` and `/results` tests exist. Add `R6.1`–`R6.2` FE tests only after `T28`–`T29` contracts exist; `R8.1`–`R8.2` suites belong to RO/BE.
  - Acceptance: `design.md` §11 tests 13–16 (which cover R6.1, R6.2, R8.1 and R8.2 only) are covered in the owning repositories. No R8.3 test is defined in `requirements.md` or `design.md` §11; the owner of T43 must define it. The FE `R6.3` and `/results` tests already pass per the evidence above.
  - _Requirements: R6.1–R6.3, R8.1–R8.3; Decisions: DEC-06, DEC-09, DEC-10, DEC-11_

### Phase 6: FE errors and states
- [ ] 34. **T34** — `BE BLOCKED`: Map stable API codes to FE behaviour; never branch on message text. *(FE code-first mapping & `#book-cta-error` recovery verified across `50`-suite + `8`-suite [`191/191`] + `2`-suite runs for `PURCHASE_LIMIT_REACHED`, `DUPLICATE_ACCOUNT`, `UNDER_MINIMUM_AGE`; blocked on BE missing `ALREADY_PAID` `409` code and `Design §6` codes — `DEC-04`.)*
  - Owner: BE (emit codes, 34.1); FE (mapping, 34.2 and 34.3, after each BE code exists).
  - Depends on: 34.1, 34.2, 34.3 (VERIFIED: sub-tasks of this task).
  - Gate: `DEC-04`; `DEC-02` for `UNDER_MINIMUM_AGE`.
  - Execution: MIXED (BE part 34.1 NON-EXECUTABLE IN FE REPOSITORY; FE parts 34.2 and 34.3 FE-EXECUTABLE).
  - Action: see sub-tasks. **`PAYMENT_NOT_COMPLETED` is `UNOWNED, BLOCKED`:** it appears only in `design.md` §6 and `decisions.md` `DEC-04`, and no R criterion requires it. BE and Product must decide whether this error code is necessary and which team owns it. It is excluded from 34.3 until then.
  - Acceptance: the FE branches on `code` and never on message text for every code in `design.md` §6 that the BE emits (R9.1); the message-text fallback is removed once `ALREADY_PAID` is emitted.
  - _Requirements: R9.1; Decisions: DEC-04, DEC-02_
  - [ ] 34.1 BE: emit the stage-1 codes `ALREADY_PAID`, `DUPLICATE_ACCOUNT` and `UNDER_MINIMUM_AGE`.
    - Owner: BE.
    - Depends on: none.
    - Gate: `DEC-04`, `DEC-02`.
    - Execution: NON-EXECUTABLE IN FE REPOSITORY.
    - _Requirements: R9.1_
  - [ ] 34.2 FE: stage-1 mapping. Replace the `ALREADY_PAID_MESSAGE` fallback in `mapPaymentApiError` with a code branch and map the stage-1 codes.
    - Owner: FE.
    - Depends on: 34.1 (VERIFIED), T44 (VERIFIED: approved ordering; FE mapping follows contract sync).
    - Gate: `DEC-04`, `DEC-02`.
    - Execution: FE-EXECUTABLE.
    - _Requirements: R9.1_
  - [ ] 34.3 FE: stage-2 mapping per code from the `design.md` §6 codes, after the owning BE step exists: `INVALID_LIFECYCLE_TRANSITION` (T7), `TEST_WINDOW_EXPIRED` (25.1), `RESULT_PENDING_BEFORE_NEXT_TEST` (28.1), `RESULT_NOT_AVAILABLE_TO_RO` (T31). `PAYMENT_NOT_COMPLETED` is `UNOWNED, BLOCKED` and excluded until BE and Product decide.
    - Owner: FE.
    - Depends on: T44 (VERIFIED: approved ordering), T7, 25.1, 28.1, T31 (VERIFIED: `design.md` §6 / `DEC-04`).
    - Gate: `DEC-04`.
    - Execution: FE-EXECUTABLE.
    - _Requirements: R9.1_
- [x] 35. **T35** — `VERIFIED COMPLETE`: Render `PURCHASE_LIMIT_REACHED` title/message and user-timezone `DD/MM/YYYY` date. *(Verified across `50`-suite baseline [`792/792`] + `8`-suite rerun [`191/191`, incl. `PurchaseTest.payment-recovery.test.tsx`, `Checkout.resilience.test.tsx`, `PaymentFailureCard.test.tsx`, `Dashboard.payment-recovery.test.tsx`].)*
  - Owner: FE.
  - Depends on: none.
  - Gate: none.
  - Execution: FE-EXECUTABLE (done).
  - Action: none (done).
  - Acceptance: met per the evidence above.
  - _Requirements: R9.2, R1.3_
- [x] 36. **T36** — `VERIFIED COMPLETE`: Ensure retry/network recovery does not create duplicate enrolments/payments. *(FE single-tab/duplicate-safe recovery across `/book`, `/checkout`, `/dashboard`, `/purchase/return` verified across `50`-suite baseline + latest `8`-suite rerun [`191/191`, `Dashboard.tsx` sorting fix & `#book-cta-error`] + `2`-suite run [`42/42`]; server-side cross-tab concurrency locking tracked separately under `T10` / `DEC-03`.)*
  - Owner: FE.
  - Depends on: none (cross-tab locking is T10).
  - Gate: none (`DEC-03` cross-tab locking is tracked under T10).
  - Execution: FE-EXECUTABLE (done).
  - Action: none (done).
  - Acceptance: met per the evidence above for single-tab recovery. Cross-tab concurrency is not covered here (T10).
  - _Requirements: R9.3, R4.2; Decisions: DEC-03, DEC-05_
- [x] 37. **T37** — `VERIFIED COMPLETE`: Add accessibility-compatible loading, error and focus behaviour to affected screens using the existing design system. *(Verified within offline FE RTL unit-test scope across `50`-suite baseline, `8`-suite rerun [`#book-cta-error` focus], and `2`-suite run [`Results.test.tsx` `role="status"` & alert focus]; no automated `axe-core` or browser screen-reader scan exists in `D:\HST`.)*
  - Owner: FE.
  - Depends on: none.
  - Gate: none.
  - Execution: FE-EXECUTABLE (done).
  - Action: none (done).
  - Acceptance: met per the evidence above (offline RTL scope only).
  - _Requirements: none in `requirements.md` (accessibility is not a stated requirement or non-functional requirement). This is a plan item and is not linked to R9.2/R9.3._

### Phase 7: Verification and release
- [x] 38. **T38** — `VERIFIED COMPLETE`: Produce a requirements-to-tests traceability table covering every R1-R9 criterion. *(See `traceability.md`.)*
  - Owner: FE.
  - Depends on: T2 (VERIFIED: recorded evidence).
  - Gate: none.
  - Execution: FE-EXECUTABLE (done).
  - Action: none (done). `traceability.md` must be refreshed after T39 reruns (see T39); this does not change T38's status.
  - Acceptance: met. `traceability.md` has a row for every criterion R1.1–R9.3.
  - _Requirements: R1–R9_
- [ ] 39. **T39** — `AWAITING VERIFICATION`: Run unit, integration, contract, concurrency and FE E2E suites. *(Historical `50`-suite baseline [`792/792`, `1` `R6.3` excluded by the recorded `--testNamePattern` filter, not skipped in source; recorded results, not reproduced] plus confirmed `8`-suite non-Phase-5 rerun [`191/191`] and `2`-suite Phase 5 run [`42/42`]; the `8`-suite and `2`-suite runs overlap the `50`-suite baseline and the baseline excluded `Results.test.tsx` and the `R6.3` test, so the runs must not be added together or read as one full-suite result; `tests/integration/`, BE contract/concurrency suites, and live Stripe E2E remain outside offline Jest scope — see `verification.md`.)*
  - Owner: FE (39.1); BE and FE together (39.2).
  - Depends on: 39.1, 39.2 (VERIFIED: sub-tasks of this task).
  - Gate: none.
  - Execution: MIXED (39.1 FE-EXECUTABLE; 39.2 includes NON-EXECUTABLE IN FE REPOSITORY BE suites and FE-EXECUTABLE integration/E2E steps).
  - Action: see sub-tasks. Do not skip or relax tests. Do not sum overlapping runs; report each run separately with its command. If a prerequisite is still blocked or out of scope, T39 stays open; automated coverage of every R1–R9 criterion remains required.
  - Acceptance: a single full 39.1 run reports its own suite and test counts, and every R1–R9 criterion has a passing automated test (non-functional: every criterion has automated coverage). 39.2 results are reported separately.
  - _Requirements: R1–R9; Non-functional: automated coverage of every criterion_
  - [ ] 39.1 (39a) FE offline validation (FE repo only).
    - Owner: FE.
    - Depends on: none. Rerun after FE changes from 25.2, 28.2, 34.2 and 34.3.
    - Gate: none.
    - Execution: FE-EXECUTABLE.
    - Action: one unfiltered run of `npm run test:coverage -- --silent`, with no `testNamePattern` and no `testPathIgnorePatterns` additions beyond `jest.config.cjs` (which ignores only `/node_modules/` and `tests/integration/`), so `Results.test.tsx` and the `R6.3` test are included; `npm run typecheck`; targeted `npx eslint <changed-files>`. Record the two known pre-existing `tsc -p tsconfig.json` errors in `tests/pages/PurchaseTest.test.tsx` (lines `386`, `460`) rather than hiding them.
    - _Requirements: R1–R9_
  - [ ] 39.2 (39b) Cross-repository validation.
    - Owner: BE and FE together.
    - Depends on: T10, T13, T18, T21 outcome, T24, 25.1, 25.2, T27, T33, 34.1, 34.2, 34.3, T44 (VERIFIED: T39 original dependency list, rebuilt with sub-task IDs).
    - Gate: none (inherits the gates of its prerequisites).
    - Execution: MIXED (BE suites NON-EXECUTABLE IN FE REPOSITORY; `npm run test:integration` and approved E2E FE-EXECUTABLE).
    - Action: BE unit, contract, concurrency and webhook suites in `D:\iet-enrolment-ms`; `npm run test:integration` (separate `jest.config.integration.cjs`, opt-in, needs a locally supplied `.env.test-integration` that must not be read or printed); live Stripe E2E only if a harness is approved under T21. If a prerequisite is still blocked or out of scope, T39 stays open.
    - _Requirements: R1–R9_
- [x] 40. **T40** — `VERIFIED COMPLETE`: Demonstrate: normal purchase, partial discount, invalid code, 100% discount, purchase-limit denial, expiry, retake blocking and RO visibility. *(Confirmed completed by user externally; live demo logs reside outside `D:\HST`, while in-repo FE retake start-gating & RO visibility remain `BE BLOCKED` / `OUT OF SCOPE`.)*
  - Owner: Product / FE (demo evidence held outside this repo).
  - Depends on: none.
  - Gate: none.
  - Execution: MANUAL GATE (external confirmation; not an executable task).
  - Action: none. **Product clarification required (status unchanged):** expiry (T25), retake blocking (T28) and RO visibility (T31) are `BE BLOCKED` or `OUT OF SCOPE` in this plan, so Product should state which scenarios the external demo actually showed and how any non-implemented scenario was demonstrated. The confirmation is the user's external statement; no evidence artefact is held in this repo.
  - Acceptance: as recorded by the user's external confirmation. The scope clarification above is outstanding.
  - _Requirements: R1–R9_
- [x] 41. **T41** — `VERIFIED COMPLETE`: Update OpenAPI/AsyncAPI and technical design documentation using the repository's existing automation/process. *(Confirmed completed by user; in `D:\HST`, `openAPI.yaml` matches `D:\iet-enrolment-ms\openapi\openapi.yaml` and `design.md` §2 is updated; BE `tools/generate-openapi.ts` & AsyncAPI specs reside outside `D:\HST`.)*
  - Owner: BE (contract); FE (synced copy).
  - Depends on: none. Later BE contract changes are handled by T44.
  - Gate: none.
  - Execution: MIXED (BE part NON-EXECUTABLE IN FE REPOSITORY: contract generation; FE part FE-EXECUTABLE and done: synced copy and `design.md` §2).
  - Action: none (done). Later synchronisation is tracked in T44.
  - Acceptance: met as recorded above, for the contract as of that confirmation.
  - _Requirements: R1.2, R1.3, R9.1; Non-functional: API contract changes reflected in the OpenAPI source_
- [x] 42. **T42** — `VERIFIED COMPLETE`: In the PR, list any unresolved mapping, assumptions or deviations. Do not silently change a product rule. *(Confirmed completed by user; tracked in `decisions.md`, `verification.md`, and `pr-readiness.md`.)*
  - Owner: FE.
  - Depends on: none.
  - Gate: none.
  - Execution: FE-EXECUTABLE (done).
  - Action: none (done). `pr-readiness.md` discloses the open T3 sign-off and the FE work done before it, annotates that the 10-suite/233-test total is the sum of the two targeted runs and is not additive to the 50-suite baseline, flags the unverified "untouched" wording for `PurchaseTest.test.tsx`, and must be refreshed after T39.
  - Acceptance: met as recorded above.
  - _Requirements: R1–R9_

### Phase 8: Additions *(approved after the task-quality audit)*
- [ ] 43. **T43** — `NOT STARTED`: Implement the audit event recorded when result visibility changes (RO-side). *(New task. `R8.3` previously had no implementation task: T31 covers `R8.1`, T32 covers `R8.2`, and T33 only tests `R8.3`. Blocked on the Phase 5 decisions and on owner confirmation.)*
  - Owner: **RO / BE - UNCONFIRMED.** **Ownership blocker:** work must not start until Product, BE and the RO Portal team confirm the owner (`DEC-09`). Nothing in this repository.
  - Depends on: T7 (ASSUMED), T31 (ASSUMED).
  - Gate: `DEC-06`, `DEC-09`, `DEC-11`, plus owner confirmation.
  - Execution: NON-EXECUTABLE IN FE REPOSITORY.
  - Action (RO/BE): once the owner is confirmed, implement the R8.3 audit event. This task is distinct from T7, which covers the generic lifecycle-transition audit (R7.3); R8.3 belongs to T43.
  - Acceptance: "WHEN result visibility changes, THE SYSTEM SHALL record an audit event." (R8.3). The R8.3 test must be defined by the confirmed owner; no R8.3 test is defined in `requirements.md` or `design.md` §11.
  - _Requirements: R8.3; Decisions: DEC-06, DEC-09, DEC-11_
- [ ] 44. **T44** — `NOT STARTED`: Synchronise the OpenAPI contract after backend changes and verify the FE against it. *(New task. T41 was completed against the contract as it stood; 34.1, T7, 25.1, 28.1, T31 and T24 are expected to change the API.)*
  - Owner: **BE** owns the contract change and publishes the generated `openapi.yaml` (BE repo, `tools/generate-openapi.ts`). **FE** owns copying/synchronising that published file into the FE repo root `openAPI.yaml` and verifying FE types (`src/services/enrolment/types/*`) and `apiClient`/`paymentErrors` error handling against it. This ownership split is to be confirmed by the FE and BE leads. FE never edits the contract itself.
  - Depends on (BE steps only): 34.1 (VERIFIED: introduces new codes, `DEC-04`), T7 (VERIFIED), 25.1 (VERIFIED), 28.1 (VERIFIED), T31 (VERIFIED), T24 (ASSUMED). T44 must not depend on any FE mapping step; the FE mapping sub-steps 25.2, 28.2, 34.2 and 34.3 depend on T44.
  - Gate: gates of its prerequisite steps (`DEC-04` for new codes).
  - Execution: MIXED (BE part NON-EXECUTABLE IN FE REPOSITORY: publish the changed contract; FE part FE-EXECUTABLE: copy the published file and verify FE types and error handling).
  - Action (BE): publish the changed contract through the existing generation process. Action (FE): copy the published file into root `openAPI.yaml`, check that `src/services/enrolment/types/*` and the `apiClient`/`paymentErrors` error handling still match it, then record the result. T44 may be run once after all its prerequisites, and optionally re-run after later BE contract changes.
  - Acceptance: root `openAPI.yaml` matches BE `openapi.yaml` (the same check used in T11 and T41), and the FE types and error mapping match the contract (non-functional: API contract changes are reflected in the OpenAPI/contract source). FE verification is a separate recorded step from BE contract authoring.
  - _Requirements: Non-functional: API contract changes reflected in the OpenAPI/contract source; secondary: R9.1_

## Definition of done
- All requirements have passing automated tests.
- API contracts are current.
- No duplicated rule literals in handlers/UI.
- Concurrency and idempotency tests pass.
- FE uses stable codes and authoritative server state.
- No self-service refund, cancellation, rescheduling or two-test-bundle functionality is introduced.

## Notes

- Tasks marked `BE BLOCKED` or `OUT OF SCOPE` are not FE work; FE follow-ups are listed only as sub-tasks that start after the BE contract exists.
- Completed (`[x]`) tasks were not reopened. The only status change in this revision is T43 (`BE BLOCKED` to `NOT STARTED`, with an explicit ownership blocker).
- **T3 is a manual gate** and stays open until FE, BE and Product approvals for `DEC-01`–`DEC-11` are recorded in `decisions.md`. It is not an executable task.
- T3 is a manual checkpoint wave only; it stays open until all FE, BE and Product approvals for `DEC-01` through `DEC-11` are recorded in `decisions.md`.
- **Open tooling decision (T21, 39.2):** no E2E harness is declared in `package.json`. The decision is unmade, its owner is unconfirmed, and no alternative acceptance path is defined; R3.3, R3.4 and R3.5 each require automated coverage.
- **Open design decision (T10, `DEC-03`):** the concurrency design is left to BE and Product. No refund or cancellation capability is permitted.
- **Open clarification (T40):** Product to state which scenarios the external demo covered. The confirmation is the user's external statement; no evidence artefact is held in this repo.
- **Open ownership (T43):** owner unconfirmed (`DEC-09`); work must not start until confirmed.
- **`PAYMENT_NOT_COMPLETED`: `UNOWNED, BLOCKED`.** BE and Product must decide whether the code is necessary and which team owns it. No requirement is invented for it.
- **T39** stays open while any prerequisite is blocked or out of scope; automated coverage of every R1–R9 criterion remains required.
- Verification evidence in `verification.md`: the `50`-suite baseline, the `8`-suite rerun and the `2`-suite run overlap. Their counts must be quoted separately and not added together.
- **Evidence status (latest documentation review):** all test, lint and typecheck results cited in this file are earlier recorded claims. They were not reproduced in the latest review and are not tied to a verified commit SHA (HEAD was `f3638d5`; no run is shown to have executed against it). `npm run typecheck` does not cover test files; `tsc -p tsconfig.json --noEmit` still reports `2` errors in `tests/pages/PurchaseTest.test.tsx`. No task status was changed by the latest review.
- **Paths and branch:** `D:\HST` and `D:\iet-enrolment-ms` are earlier authors' local paths that do not exist on the machine used for the latest review; backend references could not be re-verified. The current branch is `feature/test-taker-business-rules-fe`.
- **Open clarification (`DEC-05`, unresolved):** `Dashboard.tsx` calls `POST .../payments` for `PENDING` (`Complete payment`), while `/book` does not and `AGENTS.md` §3.2 says never to. FE, BE and Product must decide; see `decisions.md`. This does not change any task status.

## Task Dependency Graph

`T3` appears ONLY as a dedicated MANUAL CHECKPOINT wave (wave 0) to satisfy the spec format. It is NON-EXECUTABLE and requires FE, BE and Product sign-off recorded in `decisions.md` for `DEC-01` through `DEC-11`. Its wave position does NOT make other tasks executable or unblocked by it: each implementation task remains gated by its own DEC gates (see the per-decision gate table), and a task may not start until its own gating decisions are `RESOLVED` (FE, BE and Product approval recorded) regardless of wave. Checked tasks are excluded. Parent tasks T25, T28, T34 and T39 are represented by their sub-task IDs. BE/RO-owned nodes are listed for dependency visibility only and are `NON-EXECUTABLE IN FE REPOSITORY`. Waves are derived from the `Depends on` fields above.

```json
{
  "waves": [
    { "id": 0, "tasks": ["3"] },
    { "id": 1, "tasks": ["4", "5", "8", "9", "11", "12", "14", "15", "16", "17", "22", "26", "34.1", "39.1"] },
    { "id": 2, "tasks": ["6", "7", "18", "21"] },
    { "id": 3, "tasks": ["10", "24", "28.1", "31"] },
    { "id": 4, "tasks": ["13", "25.1", "29", "30", "32", "43"] },
    { "id": 5, "tasks": ["27", "44"] },
    { "id": 6, "tasks": ["25.2", "28.2", "34.2", "34.3"] },
    { "id": 7, "tasks": ["33"] },
    { "id": 8, "tasks": ["39.2"] }
  ]
}
```

Dependency edges (task: prerequisites with label; gates):

| Task | Depends on | Gate |
|---|---|---|
| T3 | MANUAL CHECKPOINT, NON-EXECUTABLE; Depends on T2 (VERIFIED); requires FE, BE and Product sign-off for DEC-01..DEC-11 | none (this task is the sign-off checkpoint itself) |
| T6 | T4 (ASSUMED), T5 (VERIFIED) | DEC-02; DEC-06, DEC-09, DEC-11 |
| T7 | T5 (VERIFIED) | DEC-04; DEC-01, DEC-07 (ASSUMED) |
| T10 | T6, T8, T9, T12 (ASSUMED) | DEC-03 |
| T13 | T8, T9, T12 (ASSUMED), T10 (VERIFIED) | DEC-03 |
| T18 | T14, T16, T17 (ASSUMED) | none |
| T21 | T14, T16 (ASSUMED), E2E tooling decision | none (tooling decision) |
| T24 | T4, T5, T7 (ASSUMED) | DEC-01 (+ DEC-08 copy only) |
| 25.1 | T7 (VERIFIED), T24 (ASSUMED) | DEC-07, DEC-04 |
| 25.2 | 25.1 (VERIFIED), T44 (VERIFIED, approved ordering) | DEC-07, DEC-04 |
| T27 | T17, T24, 25.1 (VERIFIED), T22, T26 (ASSUMED) | DEC-01 |
| 28.1 | T6, T7 (VERIFIED) | DEC-06, DEC-09, DEC-11, DEC-04 |
| 28.2 | 28.1 (VERIFIED), T44 (VERIFIED, approved ordering) | DEC-06, DEC-09, DEC-11, DEC-04 |
| T29 | 28.1 (VERIFIED) | DEC-06, DEC-09, DEC-10 (copy only) |
| T30 | 28.1 (VERIFIED) | DEC-06, DEC-09 (start side) |
| T31 | T6, T7 (VERIFIED) | DEC-06, DEC-09, DEC-11, DEC-04 |
| T32 | T31 (ASSUMED) | DEC-06, DEC-09, DEC-11 |
| T33 | 28.1, 28.2, T29, T30, T31, T32, T43 (VERIFIED, test targets) | DEC-06, DEC-09, DEC-10, DEC-11 |
| 34.1 | none | DEC-04, DEC-02 |
| 34.2 | 34.1 (VERIFIED), T44 (VERIFIED, approved ordering) | DEC-04, DEC-02 |
| 34.3 | T44 (VERIFIED, approved ordering); T7, 25.1, 28.1, T31 (VERIFIED, `design.md` §6 / DEC-04) | DEC-04 |
| T43 | T7, T31 (ASSUMED) | DEC-06, DEC-09, DEC-11 + owner confirmation |
| T44 | 34.1, T7, 25.1, 28.1, T31 (VERIFIED), T24 (ASSUMED) | DEC-04 (new codes) |
| 39.1 | none | none |
| 39.2 | T10, T13, T18, T21 outcome, T24, 25.1, 25.2, T27, T33, 34.1, 34.2, 34.3, T44 (VERIFIED) | none |
