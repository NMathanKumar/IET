# Verification Evidence (`T39` & Static Checks)

This document separates **historical test/coverage runs** from **current unverified edits** and **latest static checks**. No test suite is reported as passing unless an execution result directly confirmed it after the latest edits to those files.

---

## 1. Current Verification Summary

| Scope / Check | Latest Result | Currency Relative to Current Working Tree | Notes / Exclusions |
|---|---|---|---|
| **Full non-Phase-5 FE unit + V8 coverage run** | **Passed:** `50` suites passed, `792` tests passed, `0` failed, `1` skipped (`R6.3`), `793` total (`35.296 s`); Stmts `95.49%`, Branches `88.07%`, Funcs `82.75%`, Lines `95.49%` | **Historical baseline** (preceded `8`-suite fixes & `2`-suite Phase 5 run) | Excluded `Results.test.tsx`, `R6.3` in `PurchaseTest.test.tsx`, `src/pages/Results/**`, and `tests/integration/`. |
| **Initial `8`-suite coverage-gap run** | **Failed (6 passed / 2 failed):** `189` passed, `2` failed, `191` total (`12.206 s`) | **Superseded pre-fix run** (`Dashboard.tsx` & `PurchaseTest.payment-recovery.test.tsx` subsequently fixed and re-run) | Failures were fixed in [Dashboard.tsx](file:///D:/HST/src/pages/Dashboard/Dashboard.tsx#L90-L106) and [PurchaseTest.payment-recovery.test.tsx](file:///D:/HST/tests/pages/PurchaseTest.payment-recovery.test.tsx#L756). |
| **Confirmed `8`-suite non-Phase-5 rerun** | **Passed:** `8` suites passed, `191` tests passed, `0` failures | **Current** (executed after latest non-Phase-5 fixes) | Verifies all `8` coverage-gap suites including `Dashboard.test.tsx` and `PurchaseTest.payment-recovery.test.tsx`. |
| **Confirmed `2`-suite Phase 5 run (`Results.test.tsx` & `PurchaseTest.test.tsx` incl. `R6.3`)** | **Passed:** `2` suites passed, `42` tests passed, `0` failures | **Current** (executed after [Results.tsx](file:///D:/HST/src/pages/Results/Results.tsx) & [Results.test.tsx](file:///D:/HST/tests/pages/Results.test.tsx) edits) | Combined with `8`-suite rerun: **`10` suites passed, `233` tests passed, `0` failures**. Canonical `R6.1`–`R6.2` start-gating & `R8` RO visibility remain `BE BLOCKED` / `OUT OF SCOPE`. |
| **Latest static checks (`typecheck`, `eslint`, `diff --check`)** | **Passed** after all FE source/test edits (`tsc --noEmit` on `tsconfig.json` exited `1` solely on `2` pre-existing untouched `PurchaseTest.test.tsx` errors) | **Current** (executed after latest source/test edits) | `npx eslint src/pages/Results/Results.tsx tests/pages/Results.test.tsx`: `0` errors, `0` warnings. Does not run Jest or integration suites. |
| **Backend (`D:\iet-enrolment-ms`)** | **Clean / unmodified** (`git status --short` empty) | Current (read-only discipline) | Backend unit, integration, webhook, and concurrency tests live outside `D:\HST`. |
| **Live Stripe / E2E / Integration (`T40`, `tests/integration/`)** | `T40` **user-confirmed completed externally**; `tests/integration/` excluded by [jest.config.cjs](file:///D:/HST/jest.config.cjs) | Outside offline Jest scope | Live demo evidence resides outside `D:\HST`; Phase 5 retake start-gating & RO visibility remain `BE BLOCKED` / `OUT OF SCOPE`. |

---

## 2. Historical Run 1 — Initial `15`-Suite `T39` Targeted Verification

- **Initial execution (`80.229 s`):** `11` passed, `4` failed suites (`337` passed, `4` failed, `1` intentionally skipped for `R6.3`).
- **Resolution:** All `4` failures were resolved strictly via test/mock/setup edits (`tests/setup.ts`, `PurchaseReturn.payment-status.test.tsx`, `PaymentFailureCard.test.tsx`, `PurchaseTest.payment-recovery.test.tsx`) with **zero production source edits**.
- **`4`-suite rerun (`9.574 s`):** `4` suites passed, `75` tests passed, `0` failed.
- **Final `15`-suite pass (`19.129 s`):** `15` suites passed, `341` tests passed, `0` failed, `1` intentionally skipped (`R6.3`).

---

## 3. Historical Run 2 — Full Non-Phase-5 Jest + V8 Coverage Run (`50` Suites)

### Command Executed
```powershell
node ./node_modules/jest/bin/jest.js --coverage '--testPathIgnorePatterns=/node_modules/|integration|Results\.test\.tsx' '--testNamePattern=^(?!.*\(R6\.3\))' '--collectCoverageFrom=src/**/*.{ts,tsx}' '--collectCoverageFrom=!src/**/*.test.{ts,tsx}' '--collectCoverageFrom=!src/**/*.d.ts' '--collectCoverageFrom=!src/pages/Results/**'
```

### Observed Results
- **Test Suites:** `50` passed, `0` failed (`50` total non-Phase-5 suites)
- **Tests:** `792` passed, `0` failed, `1` intentionally skipped (`R6.3` case in `tests/pages/PurchaseTest.test.tsx`), `793` total
- **Duration:** `35.296 s`
- **V8 Coverage (`76` non-`Results` files in `coverage/lcov-report/index.html` & `coverage/coverage-final.json`):**
  - **Statements:** `95.49%` (`11869/12429`)
  - **Branches:** `88.07%` (`2039/2315`)
  - **Functions:** `82.75%` (`288/348`)
  - **Lines:** `95.49%` (`11869/12429`)

### Key Per-File V8 Coverage Audit (Priority & Low-Coverage Files)
- **Business-critical gaps identified for focused tests:**
  - `src/components/PaymentFailureCard.tsx` (`93.01%` stmts [`399/429`], `93.2%` branches [`96/103`], `100%` funcs [`9/9`]): standalone `409` `"The enrolment is already paid"` fallback when `onAlreadyPaid` is omitted (`getEnrolments()` confirmation & `confirmedPaid` alert).
  - `src/pages/Dashboard/Dashboard.tsx` (`98.23%` stmts [`1335/1359`], `90.67%` branches [`311/343`], `86.96%` funcs [`20/23`]): top-level `Try again` recovery (`onClick@695`), Step 1 `startCheckIn(enrolmentId)` (`onClick@595`), and equal-window/unopened tie-breaker ordering (`lines 96–105`).
  - `src/pages/Checkout/Checkout.tsx` (`95.51%` stmts [`510/534`], `89.42%` branches [`93/104`], `83.33%` funcs [`5/6`]): `"Back to test selection"` click handler on missing-product error (`onClick@395`). *(Note: `lines 515–528` legacy `!paymentReady` button markup is unreachable dead JSX behind loading state.)*
  - `src/pages/PurchaseReturn/PurchaseReturn.tsx` (`96.93%` stmts [`442/456`], `89%` branches [`89/100`], `90.91%` funcs [`10/11`]): `"Verify your ID now"` check-in setup & `/check-in/about` navigation (`onClick@433–436`).
  - `src/pages/PurchaseTest/PurchaseTest.tsx` (`95.78%` stmts [`636/664`], `80.67%` branches [`121/150`], `100%` funcs [`15/15`]): incomplete credentials guard inside `handleContinueUnpaidEnrolment` (`lines 280–283`) and empty active products (`lines 190–196`).
  - `src/hooks/useAuth.tsx` (`81.82%` stmts [`162/198`], `75%` branches [`18/24`], `100%` funcs [`3/3`]): `initializeAuth` rejection catch, token + `null` user branch, `Hub` `signedIn` rejection recovery, `refreshAuth` returning `null`, `setAuthenticatedUser`, and `signOut` error rethrow.
  - `src/utils/checkIn.ts` (`77.36%` stmts [`41/53`], `100%` branches [`7/7`], `66.67%` funcs [`4/6`]): `startCheckIn` & `getCheckInEnrolment` (`lines 31–45`).
- **Low-coverage or partial files needing NO artificial tests:**
  - `src/services/index.ts` (`25%` stmts, `20%` branches, `0%` funcs) & `src/components/common/index.ts` (`15.38%` stmts, `63.27%` branches, `8.33%` funcs): pure barrel re-export files.
  - `src/components/common/PageHeader.tsx` (`22.73%` stmts, `0/1` funcs): unused component not imported by active pages/routes.
  - `src/components/common/Timer/Timer.tsx` (`74.79%` stmts, `83.33%` branches, `100%` funcs): not mounted on active pages; `Timer.test.tsx` covers static formatting/thresholds/accessibility without active `setInterval`.
  - `src/components/PaymentErrorActions.tsx` (`98.36%` stmts): only DOM-disabled guard (`58–59`) and secondary Refresh button `size` ternary uncovered.
  - `src/pages/Settings/Settings.tsx` (`92.18%` stmts, `45.45%` funcs [`15/33`]): uncovered functions are inline hover/focus visual handlers.
  - `src/pages/CheckInIdentity/CheckInIdentity.tsx` (`91.55%` stmts, `90%` branches): uncovered paths are jsdom camera-canvas capture / missing `mediaDevices` / track cleanup handlers.

---

## 4. Coverage-Gap Run (`8` Suites — Before Latest Fixes) & Applied Fixes

### `8`-Suite Execution Result (`12.206 s`)
```powershell
node ./node_modules/jest/bin/jest.js tests/components/PaymentFailureCard.test.tsx tests/pages/Dashboard.test.tsx tests/pages/Dashboard.payment-recovery.test.tsx tests/pages/Checkout.resilience.test.tsx tests/pages/PurchaseReturn.test.tsx tests/pages/PurchaseTest.payment-recovery.test.tsx tests/hooks/useAuth.test.tsx tests/utils/checkIn.test.ts
```
- **Suites:** `6` passed, `2` failed (`8` total)
- **Tests:** `189` passed, `2` failed (`191` total)
- **Passing suites:** `tests/utils/checkIn.test.ts`, `tests/hooks/useAuth.test.tsx`, `tests/pages/PurchaseReturn.test.tsx`, `tests/pages/Checkout.resilience.test.tsx`, `tests/components/PaymentFailureCard.test.tsx`, `tests/pages/Dashboard.payment-recovery.test.tsx`.
- **Two failures observed and subsequently fixed (verified by the confirmed `8`-suite rerun in Section 6):**
  1. **`tests/pages/Dashboard.test.tsx` (`Dashboard — multiple active tests › orders older purchases first when multiple active tests share the same close time or omit testWindow`):**
     - **Root cause:** Genuine sorting defect in `src/pages/Dashboard/Dashboard.tsx` `getActiveEnrolmentsByDeadline` where `closeA - closeB` with two `Number.POSITIVE_INFINITY` unopened windows produced `NaN`, and `if (byDeadline !== 0)` returned `NaN` instead of reaching the `anchorA - anchorB` tie-breaker.
     - **Fix:** Updated `Dashboard.tsx` comparator (`if (closeA !== closeB) return closeA < closeB ? -1 : 1;`); left `Dashboard.test.tsx` fixtures/assertions intact.
  2. **`tests/pages/PurchaseTest.payment-recovery.test.tsx` (`shows sanitized inline error without navigating when Continue payment receives incomplete credentials`):**
     - **Root cause:** `PurchaseTest.tsx` legitimately renders both embedded `PaymentFailureCard`'s `role="alert"` (`Payment failed...`) and `#book-cta-error` (`Unable to complete payment...`), so `screen.findByRole('alert')` matched multiple elements.
     - **Fix:** Targeted `#book-cta-error` cleanly via `await screen.findByTestId('alert-error')` with explicit `role="alert"` and `id="book-cta-error"` assertions while preserving all error, focus, and navigation assertions.
- **Console / React warning analysis (not globally suppressed):**
  - `useAuth.test.tsx` `Warning: An update to AuthProvider inside a test was not wrapped in act(...)` (`src/hooks/useAuth.tsx:58:9`): triggered by pre-existing `RG-4`, which checks synchronous initial `'loading'` state without waiting for `fetchAuthSession()` to finish settling `isLoading(false)`.
  - `useAuth.test.tsx` `Uncaught [Error: useAuth must be used within an AuthProvider]` (`lines 448–451`): expected React + jsdom output from testing intentional unprovidered hook throw without an ErrorBoundary.
  - `PurchaseReturn.test.tsx` `Warning: React does not recognize the fullWidth prop on a DOM element` (`line 25`): pre-existing local `@components/common/Button` test mock spreading `fullWidth` onto `<button {...props}>`.
  - `PurchaseTest.payment-recovery.test.tsx` `console.log` / `console.error('Failed to fetch products:', ...)`: expected component log output from existing navigation and `getProducts` failure recovery tests.

---

## 5. Latest Static Checks (Executed After Phase 5 & Non-Phase-5 Edits)

- **`npm run typecheck`** (`tsc -p tsconfig.build.json && tsc -p tsconfig.infra.json`): **Passed** (`exit 0`).
- **Targeted ESLint (Phase 5 files)** (`npx eslint src/pages/Results/Results.tsx tests/pages/Results.test.tsx`): **Passed** (`exit 0`; `0` errors, `0` warnings).
- **Targeted ESLint (prior 2 fixes)** (`npx eslint src/pages/Dashboard/Dashboard.tsx tests/pages/PurchaseTest.payment-recovery.test.tsx`): **Passed** (`exit 0`; `0` errors; `0` warnings in `PurchaseTest.payment-recovery.test.tsx`; `5` pre-existing warnings in `Dashboard.tsx` lines `115, 116, 283, 653, 654`).
  - *(Earlier targeted ESLint across all `8` edited test files also passed with `0` errors and `10` pre-existing `@typescript-eslint/no-explicit-any` warnings in `PurchaseReturn.test.tsx`.)*
- **`git diff --check`**: **Passed** (`exit 0`).
- **`npx tsc -p tsconfig.json --noEmit`**: `0` errors across all edited files; exited `1` solely due to `2` known pre-existing untouched errors in `tests/pages/PurchaseTest.test.tsx` (`lines 386, 460`).
- **`git -C D:\iet-enrolment-ms status --short`**: **Empty** (`exit 0`, backend clean/unmodified).

---

## 6. Confirmed Targeted Verification Runs (`10` Suites, `233` Tests Passed, `0` Failures)

User-confirmed targeted Jest executions completed after the latest non-Phase-5 fixes ([Dashboard.tsx](file:///D:/HST/src/pages/Dashboard/Dashboard.tsx) & [PurchaseTest.payment-recovery.test.tsx](file:///D:/HST/tests/pages/PurchaseTest.payment-recovery.test.tsx)) and Phase 5 hardening ([Results.tsx](file:///D:/HST/src/pages/Results/Results.tsx) & [Results.test.tsx](file:///D:/HST/tests/pages/Results.test.tsx)):

1. **Confirmed Phase 5 Run (`2` suites passed, `42` tests passed, `0` failures):**
```powershell
node ./node_modules/jest/bin/jest.js tests/pages/Results.test.tsx tests/pages/PurchaseTest.test.tsx
```
   - Covers `tests/pages/Results.test.tsx` (`15` tests including `6` new tests for loading status/focus, `500` retry recovery, `401` sign-in/dashboard recovery, `403 DUPLICATE_ACCOUNT` recovery, filtered `productName`, and empty `skills: []`) and `tests/pages/PurchaseTest.test.tsx` (now executing `R6.3` purchase-independence test).

2. **Confirmed Non-Phase-5 `8`-Suite Rerun (`8` suites passed, `191` tests passed, `0` failures):**
```powershell
node ./node_modules/jest/bin/jest.js tests/components/PaymentFailureCard.test.tsx tests/pages/Dashboard.test.tsx tests/pages/Dashboard.payment-recovery.test.tsx tests/pages/Checkout.resilience.test.tsx tests/pages/PurchaseReturn.test.tsx tests/pages/PurchaseTest.payment-recovery.test.tsx tests/hooks/useAuth.test.tsx tests/utils/checkIn.test.ts
```

3. **Combined Confirmed Total:** **`10` suites passed, `233` tests passed, `0` failures.**

- **Console Warnings Policy:** Expected React / test-mock / component console warnings listed in Section 4 (`useAuth.test.tsx` `act(...)` in pre-existing `RG-4` & unprovidered error boundary throw, `PurchaseReturn.test.tsx` local Button mock `fullWidth` prop warning, and `PurchaseTest.payment-recovery.test.tsx` `getProducts` log output) remain recorded as non-failing test output and are **not** globally suppressed.
- **Remaining Unverified Scope (`T39` / Phase 5):** Offline Jest runs exclude `tests/integration/`, automated live Stripe iframe E2E (`T21`), BE contract/concurrency/webhook suites (`D:\iet-enrolment-ms`), and blocked Phase 5 canonical features (`T28`–`T29` start-gating, IDV photo upload, `T31`–`T33` RO result visibility/audit). Full aggregate V8 coverage metrics from Section 3 precede the latest `8`-suite fixes and Phase 5 `Results.tsx` additions.
