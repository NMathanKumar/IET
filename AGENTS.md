# AGENTS.md — Workspace Steering (`iet-ui-testtaker`)

Concise project rules, architectural invariants, and verification workflows for **IDP English Test — Test Taker Portal** (`d:\HST`). Automatically discovered at repo root in Antigravity and agentic coding sessions.

---

## 1. Repository & Runtime Snapshot

- **App:** React 18.2 + TypeScript 5.4 + Vite 6.4 SPA (`src/`), tested with Jest 29.7 + React Testing Library (`tests/`), deployed via AWS CDK v2 (`infra/`) to private S3 + CloudFront OAC (`ap-southeast-1`, ACM certs in `us-east-1`).
- **Styling:** Tailwind CSS v4 `@theme` (`src/styles/tailwind.css`) + Layer 1 brand variables (`src/styles/variables.css`) + `src/styles/index.css`. Reusable UI primitives live under `src/components/common/`.
- **Auth Model:** Direct AWS Amplify v6 Cognito SDK (`USER_SRP_AUTH`) in `src/config/amplifyConfig.ts` and `src/services/auth.ts`. Hosted UI OAuth2 redirects (`/auth/callback`) are **removed** — do not reintroduce Hosted UI assumptions.
- **API Client:** `src/services/apiClient.ts` wraps native `fetch`, reads `import.meta.env.VITE_API_BASE_URL`, injects `Authorization: Bearer <accessToken>` from `fetchAuthSession()`, and throws `ApiError` (`status`, `code`, `title`, `nextEligibleAt`, `validationErrors`).
- **Path Aliases:** `@components`, `@context`, `@hooks`, `@styles`, `@assets`, `@services`, `@routes`, `@pages`, `@utils` exist in `tsconfig.json`, `vite.config.ts`, and `jest.config.cjs`. Note that `@layouts` is in `tsconfig.json` and `jest.config.cjs` only, and `@types` is in `tsconfig.json` only (safe for `import type`, avoid runtime `@types` imports unless added to `vite.config.ts` / `jest.config.cjs`).

---

## 2. Shell & Verification Commands (Windows PowerShell)

On Windows PowerShell 5.1, `&&` is unsupported; chain commands cleanly using:
```powershell
<cmd1>; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; <cmd2>
```

Standard verification commands:
- **Unit Tests + V8 Coverage (CI uses this for `coverage/lcov.info` & SonarQube):**
  `npm run test:coverage -- --silent`
- **Quick Test Run:** `npm run test:run`
- **Targeted Single Suite:** `npx jest tests/path/to/file.test.tsx`
- **Strict Typecheck (`src` + `infra`):** `npm run typecheck`
- **Targeted ESLint (prefer over full `npm run lint` when modifying specific files, because `.gitlab-ci.yml` keeps `lint` `allow_failure: true` for pre-existing `src/` noise):**
  `npx eslint <changed-files>`
- **Production Build (must run before `cdk synth` / `diff` / `deploy` because `SiteStack` reads `dist/`):**
  `npm run build`

---

## 3. Payment, Enrolment & Failure Recovery Invariants (MSP-332 / MSP-2792)

Strict backend-contract boundaries govern `src/services/enrolment/payment.ts`, `src/utils/paymentErrors.ts`, `src/components/PaymentFailureCard.tsx`, `src/pages/Dashboard/Dashboard.tsx`, `src/pages/Checkout/Checkout.tsx`, and `src/pages/PurchaseReturn/PurchaseReturn.tsx`:

1. **No Duplicate Enrolments on Payment Failure Recovery (`FAILED`):**
   - Retrying with the same card or switching payment methods **must reuse the existing `enrolmentId`**.
   - Call `retryFailedPayment(enrolmentId, action, currentPaymentStatus)` → `POST /test-takers/v1/me/enrolments/{enrolmentId}/payments` (empty request body; every call returns a new Stripe Embedded Checkout session `{ clientSecret, publishableKey, checkoutSessionId, status: 'PENDING' }`).
   - Pass `{ enrolmentId, paymentSession, product }` via router state to `/checkout`. Never call `POST /enrolments` or send the user to `/book` on retry.

2. **Pending Session Restrictions (`PENDING`):**
   - `GET /test-takers/v1/me/enrolments` does **not** return Stripe session expiry timestamps, `clientSecret`, or `publishableKey`.
   - Never assume a `PENDING` session is valid or resumable indefinitely, and never call `POST .../payments` for `PENDING`.
   - Keep `resumePendingPayment` disabled (`supported: false`) unless/until the backend OpenAPI contract adds explicit session-validity / resume fields.

3. **Terminal & Expired States (`COMPLETED`, `EXPIRED`):**
   - Never call `POST .../payments` for `COMPLETED` or `EXPIRED` enrolments (`retryFailedPayment` enforces `currentPaymentStatus === PaymentStatus.FAILED`).
   - Never reuse expired Stripe checkout sessions; `EXPIRED` dashboard entries allow starting a fresh purchase through `/book`.

4. **Checkout Reload Guard (`Checkout.tsx`):**
   - If Checkout mounts in recovery mode with missing or incomplete `paymentSession` (`clientSecret` or `publishableKey` absent), display a safe error/return message — **never** automatically create another Stripe session on refresh.

5. **PCI, Error Sanitization & Copy Rules (`PaymentFailureCard.tsx`, `paymentErrors.ts`):**
   - Show `"You haven't been charged."` **only** when the effective payment status is confirmed `FAILED` (never for `PENDING`, unknown status, or API/network errors).
   - Do **not** invent or mock unsupported backend fields (no decline codes, card brand, or last-4 digits; use `enrolmentId` as the payment reference).
   - Never expose raw provider error codes or log sensitive card/PII data; handle HTTP `429` rate limits through `mapPaymentApiError`.
   - Support link target is `mailto:support@idpenglishtest.com` via `buildSupportMailtoHref`.
   - Dashboard unpaid `"Last attempt"` uses `resolveLastAttemptDate` (`payment.receivedOn ?? payment.createdOn`, falling back to enrolment timestamp).
   - 21-day test window uses `resolveTestWindowCloseDate` (`enrolment.testWindow?.closesOn` when available) and must **not** start for unpaid enrolments.

---

## 4. Testing Conventions & Pitfalls

- **Mirrored Test Layout:** Put unit tests in `tests/` mirroring `src/`; integration tests live in `tests/integration/` (ignored by `jest.config.cjs`).
- **Global Test Setup (`tests/setup.ts`):** `aws-amplify/auth` and `aws-amplify/utils` are globally mocked; `import.meta.env` is rewritten by `tests/jest/importMetaEnvPlugin.cjs`.
- **Hoisted `jest.mock()` Factories:** Jest hoists `jest.mock()` above `const` declarations. Inside mock factories, reference test-scoped spies inside wrapper functions or getters — never eagerly at factory evaluation time.
- **Disabled Button Click Guards:** In `Dashboard.tsx`, `Complete payment` disables while `activeRecoveryId === enrolment.id`. `userEvent.click` ignores disabled elements; use `fireEvent.click` if specifically testing the duplicate-submission guard while disabled.
- **No Test-Only Hacks in `src/`:** Do not modify production behavior or relax assertions solely to increase coverage metrics.

---

## 5. Git, Remotes & Secrets Discipline

- **Never read, print, commit, or embed secrets:** `.env`, `.env.development`, `.env.production`, `.env.test-integration`, API tokens, and remote URLs containing embedded OAuth/PAT credentials must never be written to tracked files or chat summaries.
- **Remotes:** Check `git remote -v` carefully before any requested push (`gitlab` hosts the IDP CI/CD repo; `origin` is a separate mirror).
- **Safe Defaults:** Never run `git commit`, `git push`, `git merge`, `--force`, or touch `develop` unless explicitly asked by the user.
- **Artifacts:** Avoid modifying `.gitignore` or committing `coverage/`, `dist/`, `cdk.out/`, or local diagnostic text files.
