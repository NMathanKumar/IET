# Implementation Tasks: Test Taker and RO Business Rules

Work in order. A task is complete only when its tests pass and relevant contracts/docs are updated.

**Standard Task Statuses:** `NOT STARTED` | `IN PROGRESS` | `FE COMPLETE` | `BE BLOCKED` | `AWAITING VERIFICATION` | `VERIFIED COMPLETE` | `OUT OF SCOPE` *(Phase 5 `T28–T33` reopened; see `decisions.md` `DEC-06`, `DEC-09`–`DEC-11`)*

---

## Phase 0: Inspect and map
- [ ] **T1** — `IN PROGRESS`: Read existing FE/BE repos, OpenAPI/AsyncAPI contracts and lifecycle/payment code. *(FE `D:\HST`, `openAPI.yaml`, and BE `D:\iet-enrolment-ms` handlers/models inspected read-only; AsyncAPI specs & RO/IDV repos reside outside `D:\HST`.)*
- [x] **T2** — `VERIFIED COMPLETE`: Complete `design.md` Section 2 with concrete modules/files and existing error/status mappings. *(Section 2 maps existing FE/BE files, missing implementations, missing contracts, owners, and actual confirmation/window lifecycle; Phase 5 reopened and classified.)*
- [ ] **T3** — `IN PROGRESS`: Stop and obtain FE/BE/technical review of the mapping. Do not code before review. *(Awaiting formal FE/BE/Product sign-off on `DEC-01`–`DEC-11`; see `decisions.md`.)*

## Phase 1: Rules foundation
- [ ] **T4** — `NOT STARTED`: Add/extend typed `BusinessRulesConfig` with 5 purchases, 720 hours, 21 days, 48 hours and 24 months. *(BE-owned `D:\iet-enrolment-ms`; BE has partial env/model constants `5`, `30` days, `21` days without a central `BusinessRulesConfig` covering `48h`/`24m`; FE keeps age `18` config in `ageEligibility.ts`.)*
- [ ] **T5** — `IN PROGRESS`: Add/integrate an injectable UTC clock. *(FE helpers accept optional `Date` injection & parse UTC ISO; BE `model.ts` uses `new Date()` directly without an injected `Clock`.)*
- [ ] **T6** — `IN PROGRESS`: Add/extend the central `EligibilityService` and unit-test its public decisions. *(BE `model.ts` implements `assertPurchaseLimitNotReached`; no central `EligibilityService` covering purchase, start, and RO visibility exists.)*
- [ ] **T7** — `IN PROGRESS`: Add/extend `LifecycleService` transition validation and `AuditEvent` recording. *(BE has inline transition helpers, item audit fields, and `EnrolmentChanged` stream pipe, but no central `LifecycleService` table or `AuditEvent` store.)*

## Phase 2: Purchase limit
- [ ] **T8** — `AWAITING VERIFICATION`: Implement the qualifying-purchase query using authoritative `COMPLETED` payments across all products. *(BE implemented `assertPurchaseLimitNotReached` in `model.ts`; FE passthrough passed 50-suite run; BE test verification lives outside `D:\HST`.)*
- [ ] **T9** — `AWAITING VERIFICATION`: Implement exact rolling-window calculation and `nextEligibleAt`. *(BE implemented `model.ts` `windowDays = 30` & `nextEligibleAt`; FE display passed 50-suite run; BE boundary tests live outside `D:\HST`.)*
- [ ] **T10** — `BE BLOCKED`: Make purchase checks/completion concurrency-safe per identity using the repository-approved transaction/locking/idempotency approach. *(BE `model.ts` L287–L288 explicitly notes read-only query with no transactional/conditional locking; FE has single-tab click guards only.)*
- [ ] **T11** — `AWAITING VERIFICATION`: Add `PURCHASE_LIMIT_REACHED` to the API contract with `title`, `message`, `code` and `nextEligibleAt`. *(Implemented in BE `model.ts`/`http-error.ts` and synced `openAPI.yaml`; FE `apiClient` + UI passed 50-suite run; BE contract test run outside `D:\HST`.)*
- [ ] **T12** — `AWAITING VERIFICATION`: Apply the decision at all endpoints/commands that can create or complete a qualifying purchase. *(Applied in BE `post.ts` & `post-payment.ts`; BE verification outside `D:\HST`.)*
- [ ] **T13** — `BE BLOCKED`: Add unit, integration and concurrency tests for R1 and R2 boundary cases. *(FE R1/R2 single-tab/status unit tests passed 50-suite run; BE unit/integration/concurrency tests belong to `iet-enrolment-ms`, with concurrency test blocked on `T10`.)*

## Phase 3: Stripe Promotion Codes
- [ ] **T14** — `AWAITING VERIFICATION`: Enable Stripe Promotion Codes when creating Checkout Sessions. Do not hard-code a code. *(BE `checkout.ts` sets `allow_promotion_codes: true`; BE unit verification outside `D:\HST`.)*
- [ ] **T15** — `AWAITING VERIFICATION`: Confirm Stripe remains responsible for validation, discount, expiry and redemption limits. *(BE `checkout.ts` & FE `Checkout.tsx` delegate cleanly; BE/live verification outside `D:\HST`.)*
- [ ] **T16** — `AWAITING VERIFICATION`: Handle successful zero-total checkout through the standard completed-payment path. *(BE `checkout.ts` `no_payment_required` + `event-worker.ts`; FE `$0` `COMPLETED` unit tests passed 50-suite run; live BE webhook verification outside `D:\HST`.)*
- [ ] **T17** — `AWAITING VERIFICATION`: Verify webhook/server processing is authoritative and idempotent; redirect alone never marks success. *(FE polling passed 50-suite & 8-suite `PurchaseReturn.test.tsx`; BE `payment.eventIds` deduplication verified read-only; BE webhook test suite outside `D:\HST`.)*
- [ ] **T18** — `AWAITING VERIFICATION`: Add BE tests for no-code, valid discount, invalid code behaviour boundary, 100% discount and duplicate webhook. *(Owned in `D:\iet-enrolment-ms`, outside `D:\HST`.)*
- [x] **T19** — `VERIFIED COMPLETE`: Expose Stripe's native Promotion Code input in the existing checkout integration; do not build a Moonshot voucher input. *(FE verified in `Checkout.tsx`, `Checkout.test.tsx`, and `Checkout.resilience.test.tsx`, passing both 50-suite and 8-suite runs.)*
- [x] **T20** — `VERIFIED COMPLETE`: Ensure the FE return route retrieves current payment/enrolment state and handles pending processing safely. *(FE verified in `PurchaseReturn.tsx`, `PurchaseReturn.test.tsx`, and `PurchaseReturn.payment-status.test.tsx`, passing both 50-suite and 8-suite runs.)*
- [ ] **T21** — `IN PROGRESS`: Add FE tests for valid, invalid and 100%-discount journeys. *(`$0` promo & delegation unit tests passed in 50-suite run; automated offline Jest tests mock `@stripe/react-stripe-js`, so automated invalid/partial Stripe iframe UI journeys require live Playwright/Stripe E2E.)*

## Phase 4: Enrolment and test validity
- [ ] **T22** — `FE COMPLETE`: Remove/avoid the superseded one-active-enrolment-per-product validation. *(FE implemented across `/book`, `/checkout`, `/dashboard` and verified across `50`-suite baseline + `8`-suite [`Dashboard.test.tsx`, `PurchaseTest.payment-recovery.test.tsx`] + `2`-suite [`PurchaseTest.test.tsx`] runs; BE `post.ts` inspected read-only; BE test execution outside `D:\HST`.)*
- [x] **T23** — `VERIFIED COMPLETE`: Implement continuation of an existing unpaid enrolment in the FE flow. *(FE complete across `/book`, `/checkout`, `/dashboard`, `/purchase/return` + `D3` fix; verified across `50`-suite baseline + latest `8`-suite [`191/191`] and `2`-suite [`42/42`] runs; minor `EXPIRED` copy & omitted `GET /enrolments` resume fields tracked in `DEC-05`.)*
- [ ] **T24** — `BE BLOCKED`: Establish the 21-day UTC test window once, from authoritative payment completion/equivalent existing purchase timestamp. *(FE honest unopened-window messaging & zero client date invention verified across `50`-suite + `8`-suite [`Dashboard.test.tsx`] + `2`-suite runs; BE `model.ts` still opens `testWindow` at `CONFIRMED`, not payment completion — `DEC-01`.)*
- [ ] **T25** — `BE BLOCKED`: Implement expiry through the lifecycle service and render the expired state with purchase-new-test action. *(FE display & boundary guards verified across `50`-suite + `8`-suite [`Dashboard.test.tsx`] + `2`-suite [`PurchaseTest.test.tsx`] runs; BE `LifecycleService` expiry transition, `EXPIRED` `EnrolmentStatus`, and `TEST_WINDOW_EXPIRED` error code missing — `DEC-07`.)*
- [ ] **T26** — `FE COMPLETE`: Ensure payment completion does not directly set enrolment `CONFIRMED`; preserve downstream acknowledgement. *(FE confirmation-wait & HTTPS launch URL UX verified across `50`-suite + `8`-suite + `2`-suite runs; BE `model.ts` inspected read-only; BE tests outside `D:\HST`.)*
- [ ] **T27** — `AWAITING VERIFICATION`: Add tests for payment retry, duplicate events, window boundaries and lifecycle separation. *(FE suites verified across `50`-suite baseline + `8`-suite [`191/191`] + `2`-suite [`42/42`] runs; BE webhook duplicate-event & lifecycle tests belong to `iet-enrolment-ms`.)*

## Phase 5: Retake and results — `REOPENED` *(Canonical `R6`, `R8` — `BE BLOCKED` / `OUT OF SCOPE` / Partial FE Verification)*
- [ ] **T28** — `BE BLOCKED`: Implement test-start eligibility that blocks another test while a submitted attempt is awaiting a result. *(Canonical `R6.1` start-gating is **`BE BLOCKED`**: BE lacks `SUBMITTED`/`RESULT_PENDING`, `.result` schema, `TestAttempt`/`Result`/start-eligibility APIs, and `RESULT_PENDING_BEFORE_NEXT_TEST`; independently supported FE availability UI hardening in `src/pages/Results/Results.tsx` passed `Results.test.tsx` [`2`-suite run `42/42`, `0` failures] — `DEC-06`, `DEC-09`, `DEC-11`.)*
- [ ] **T29** — `BE BLOCKED`: Re-evaluate start eligibility when result becomes available/released. *(Canonical `R6.2` cannot distinguish submitted-awaiting-result vs released `COMPLETED` tests without BE `Result` / `TestAttempt` / start-eligibility contracts; `TestPrepare.tsx` `"one-time test"` copy ambiguity tracked in `DEC-10`.)*
- [ ] **T30** — `FE COMPLETE` *(Purchase side — `R6.3`)* / `BE BLOCKED` *(Start side)*: Keep purchase eligibility separate from start eligibility. *(FE purchase separation verified in `PurchaseTest.test.tsx` [incl. `R6.3`] & `Results.test.tsx` [`2`-suite run `42/42`, `0` failures]; BE test-submission/result-release lifecycle and server-side start-eligibility enforcement remain `BE BLOCKED`.)*
- [ ] **T31** — `OUT OF SCOPE` / `BE BLOCKED`: Implement/verify RO result visibility: hide withheld/disqualified results. *(Canonical `R8.1` belongs to RO Portal & BE Result repos outside `D:\HST`; prompt-level ID verification / system-check scope & `CheckInIdentity.tsx` capture-only boundary tracked in `DEC-09`.)*
- [ ] **T32** — `OUT OF SCOPE` / `BE BLOCKED`: Flag results older than 24 months without automatically hiding/cancelling. *(Canonical `R8.2` belongs to RO Portal & BE Result repos outside `D:\HST`; Test Taker `/results` cancelled/withheld rules & mixed `.result` + pending-result UX tracked under `DEC-09` & `DEC-11`.)*
- [ ] **T33** — `BE BLOCKED` *(Partial FE unit verification)*: Add tests for retake and RO visibility requirements. *(`tests/pages/Results.test.tsx` [`15` tests] and `tests/pages/PurchaseTest.test.tsx` [incl. `R6.3`] passed [`2` suites, `42` tests, `0` failures]; canonical `R6.1`–`R6.2` retake start-gating, IDV upload, and `R8` RO visibility suites remain `BE BLOCKED` / `OUT OF SCOPE`.)*

## Phase 6: FE errors and states
- [ ] **T34** — `BE BLOCKED`: Map stable API codes to FE behaviour; never branch on message text. *(FE code-first mapping & `#book-cta-error` recovery verified across `50`-suite + `8`-suite [`191/191`] + `2`-suite runs for `PURCHASE_LIMIT_REACHED`, `DUPLICATE_ACCOUNT`, `UNDER_MINIMUM_AGE`; blocked on BE missing `ALREADY_PAID` `409` code and `Design §6` codes — `DEC-04`.)*
- [x] **T35** — `VERIFIED COMPLETE`: Render `PURCHASE_LIMIT_REACHED` title/message and user-timezone `DD/MM/YYYY` date. *(Verified across `50`-suite baseline [`792/792`] + `8`-suite rerun [`191/191`, incl. `PurchaseTest.payment-recovery.test.tsx`, `Checkout.resilience.test.tsx`, `PaymentFailureCard.test.tsx`, `Dashboard.payment-recovery.test.tsx`].)*
- [x] **T36** — `VERIFIED COMPLETE`: Ensure retry/network recovery does not create duplicate enrolments/payments. *(FE single-tab/duplicate-safe recovery across `/book`, `/checkout`, `/dashboard`, `/purchase/return` verified across `50`-suite baseline + latest `8`-suite rerun [`191/191`, `Dashboard.tsx` sorting fix & `#book-cta-error`] + `2`-suite run [`42/42`]; server-side cross-tab concurrency locking tracked separately under `T10` / `DEC-03`.)*
- [x] **T37** — `VERIFIED COMPLETE`: Add accessibility-compatible loading, error and focus behaviour to affected screens using the existing design system. *(Verified within offline FE RTL unit-test scope across `50`-suite baseline, `8`-suite rerun [`#book-cta-error` focus], and `2`-suite run [`Results.test.tsx` `role="status"` & alert focus]; no automated `axe-core` or browser screen-reader scan exists in `D:\HST`.)*

## Phase 7: Verification and release
- [x] **T38** — `VERIFIED COMPLETE`: Produce a requirements-to-tests traceability table covering every R1-R9 criterion. *(See `traceability.md`.)*
- [ ] **T39** — `AWAITING VERIFICATION`: Run unit, integration, contract, concurrency and FE E2E suites. *(Historical `50`-suite baseline [`792/792`, `1` `R6.3` skipped] plus confirmed `8`-suite non-Phase-5 rerun [`191/191`] and `2`-suite Phase 5 run [`42/42`] — combined `10` suites, `233` tests passed, `0` failures; `tests/integration/`, BE contract/concurrency suites, and live Stripe E2E remain outside offline Jest scope — see `verification.md`.)*
- [x] **T40** — `VERIFIED COMPLETE`: Demonstrate: normal purchase, partial discount, invalid code, 100% discount, purchase-limit denial, expiry, retake blocking and RO visibility. *(Confirmed completed by user externally; live demo logs reside outside `D:\HST`, while in-repo FE retake start-gating & RO visibility remain `BE BLOCKED` / `OUT OF SCOPE`.)*
- [x] **T41** — `VERIFIED COMPLETE`: Update OpenAPI/AsyncAPI and technical design documentation using the repository's existing automation/process. *(Confirmed completed by user; in `D:\HST`, `openAPI.yaml` matches `D:\iet-enrolment-ms\openapi\openapi.yaml` and `design.md` §2 is updated; BE `tools/generate-openapi.ts` & AsyncAPI specs reside outside `D:\HST`.)*
- [x] **T42** — `VERIFIED COMPLETE`: In the PR, list any unresolved mapping, assumptions or deviations. Do not silently change a product rule. *(Confirmed completed by user; tracked in `decisions.md`, `verification.md`, and `pr-readiness.md`.)*

## Definition of done
- All requirements have passing automated tests.
- API contracts are current.
- No duplicated rule literals in handlers/UI.
- Concurrency and idempotency tests pass.
- FE uses stable codes and authoritative server state.
- No self-service refund, cancellation, rescheduling or two-test-bundle functionality is introduced.
