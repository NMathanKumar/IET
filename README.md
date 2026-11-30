# IDP English Test — Test Taker Portal (`iet-ui-testtaker`)

Frontend single-page application (SPA) and AWS CDK infrastructure for the **IDP English Test (Moonshot)** Test Taker Portal.

- **Repository:** `https://gitlab.com/idp-education/idp-english-test/ui/iet-ui-testtaker`
- **Package Name:** `iet-ui-testtaker` (`0.1.0`)
- **Workspace AI Steering File:** [`AGENTS.md`](./AGENTS.md)

---

## Table of Contents

1. [Overview & Core Flows](#overview--core-flows)
2. [Technology Stack](#technology-stack)
3. [Project Structure](#project-structure)
4. [Application Routes](#application-routes)
5. [Authentication & API Client](#authentication--api-client)
6. [Purchase, Checkout & Payment Recovery](#purchase-checkout--payment-recovery)
7. [Development Setup & Scripts](#development-setup--scripts)
8. [Environment Variables](#environment-variables)
9. [Path Aliases](#path-aliases)
10. [Testing & Coverage](#testing--coverage)
11. [Infrastructure & CI/CD](#infrastructure--cicd)
12. [Related Documentation](#related-documentation)

---

## Overview & Core Flows

This SPA implements the **Test Taker** experience across account onboarding, profile management, test purchasing, check-in preparation, and results:

- **Account Creation & Auth** — Sign-up (`SignUp`), email verification (`ConfirmSignUp`), direct sign-in (`SignIn`), and password reset (`ForgetPassword`), including under-18 guardian details collected into `pendingProfileStorage` until first authenticated sign-in creates the profile.
- **Dashboard & Onboarding** — Empty-state onboarding tour (`Onboarding`), active test cards, payment recovery prompts, check-in status, and 21-day test completion window tracking.
- **Test Purchase & Payment Recovery** — Product selection (`/book` via `GET /public/v1/products`), enrolment creation (`POST /test-takers/v1/me/enrolments`), Stripe Embedded Checkout (`/checkout`), post-checkout verification (`/purchase/return`), and failed-payment retry recovery (`PaymentFailureCard`).
- **Pre-Test Preparation & Check-In** — `/test-prepare`, `/practice`, `/check-in/about`, `/check-in/identity`.
- **Results & Settings** — `/results` (score breakdown and charts via Recharts) and `/settings` (profile inspection/updates).

---

## Technology Stack

| Category | Package / Tool | Version / Notes |
| --- | --- | --- |
| **UI Framework** | React (`react`, `react-dom`) | `^18.2.0` |
| **Language** | TypeScript | `^5.4.0` (`strict: true`) |
| **Bundler / Dev Server** | Vite (`@vitejs/plugin-react`) | `^6.4.6` (dev server port `5173`, `strictPort: true`) |
| **Routing** | React Router (`react-router-dom`) | `^7.18.7` |
| **Authentication** | AWS Amplify (`aws-amplify`) | `^6.22.2` (direct Cognito `USER_SRP_AUTH`) |
| **Payments** | Stripe (`@stripe/stripe-js`, `@stripe/react-stripe-js`) | `^10.3.0` / `^7.1.0` (Embedded Checkout) |
| **Charts** | Recharts | `^2.15.4` |
| **Styling** | Tailwind CSS v4 + CSS design tokens | `^4.3.5` (`src/styles/variables.css`, `src/styles/tailwind.css`) |
| **Testing** | Jest + React Testing Library + MSW | Jest `^29.7.0`, RTL `^14.1.0`, MSW `^1.3.0` |
| **Linting & Formatting** | ESLint + Prettier | ESLint `^8.54.0`, Prettier `^3.1.0` |
| **Infrastructure** | AWS CDK v2 (`aws-cdk-lib`, `aws-cdk`) | `^2.278.0` (`tsx` runtime for `infra/app.ts`) |

---

## Project Structure

```text
.
├── AGENTS.md                         # Always-on workspace rules & steering for AI chats
├── README.md                         # This repository overview
├── .gitlab-ci.yml                    # GitLab CI/CD pipeline (quality checks, diff, deploy)
├── .eslintrc.json                    # ESLint rules
├── .prettierrc                       # Prettier rules
├── .env.example                      # Public Vite env var template
├── .env.test-integration.example     # Public integration-test env var template
├── cdk.json                          # AWS CDK entry (`infra/app.ts`, default stage: dev)
├── jest.config.cjs                   # Unit test config (jsdom, V8 coverage -> coverage/)
├── jest.config.integration.cjs       # Real-DEV integration test config (Node)
├── package.json                      # Dependencies & npm scripts
├── tsconfig.json                     # Shared TS config (includes src + tests)
├── tsconfig.build.json               # App build TS checks (src only)
├── tsconfig.infra.json               # CDK TS checks (infra only)
├── vite.config.ts                    # Vite dev/build config & aliases
├── infra/                            # AWS CDK v2 stacks & stage configs
│   ├── app.ts                        # App entrypoint (`CertificateStack` + `SiteStack`)
│   ├── cert-stack.ts                 # us-east-1 ACM certificate for custom domains
│   ├── site-stack.ts                 # Private S3 + CloudFront OAC + Route53 hosting
│   ├── tags.ts                       # Mandatory IDP resource tags
│   ├── utils.ts                      # Resource naming helpers
│   └── environments/                 # Stage configs (common, dev, sit, uat, prod)
├── src/
│   ├── main.tsx                      # Entry point (initializes Amplify & mounts App)
│   ├── app/App.tsx                   # BrowserRouter, AuthProvider, UserProfileProvider, AppRoutes
│   ├── assets/                       # Brand & auth illustrations
│   ├── components/
│   │   ├── AppIcon.tsx               # App SVG icons
│   │   ├── PaymentFailureCard.tsx    # Shared payment failure & retry recovery card
│   │   ├── Sidebar/                  # Authenticated navigation sidebar
│   │   ├── auth/                     # SignIn, SignUp, ConfirmSignUp
│   │   ├── callback/                 # Callback component
│   │   └── common/                   # Reusable UI primitives (MSP-2011; see common/README.md)
│   ├── config/
│   │   ├── amplifyConfig.ts          # Direct Amplify v6 Cognito User Pool config
│   │   └── env.ts                    # Typed `getEnv()` accessor for `import.meta.env.VITE_*`
│   ├── context/
│   │   └── UserProfileContext.tsx    # Authenticated test taker profile context
│   ├── hooks/
│   │   ├── useAuth.tsx               # Auth context & Cognito session hook
│   │   └── useUserProfile.tsx        # Profile convenience hook
│   ├── layouts/
│   │   └── AppShell.tsx              # Protected layout shell (Sidebar + Outlet)
│   ├── pages/
│   │   ├── CheckInAbout/             # Pre-test about-you form (`PATCH .../check-in-details`)
│   │   ├── CheckInIdentity/          # Identity check-in step
│   │   ├── Checkout/                 # Stripe Embedded Checkout & recovery mount
│   │   ├── Dashboard/                # Main portal dashboard & enrolment status actions
│   │   ├── ForgetPassword/           # Password recovery flow
│   │   ├── Onboarding/               # First-time onboarding workflow
│   │   ├── Practice/                 # Practice experience
│   │   ├── PurchaseReturn/           # Post-checkout status verification & failure recovery
│   │   ├── PurchaseTest/             # Product listing & purchase initiation
│   │   ├── Results/                  # Official test results view
│   │   ├── Settings/                 # Profile & account settings
│   │   └── TestPrepare/              # Pre-test instructions/preparation
│   ├── routes/
│   │   └── AppRoutes.tsx             # Route table + pending-profile post-signin creation
│   ├── services/
│   │   ├── apiClient.ts              # `fetch`-based HTTP client + Amplify Bearer injection + `ApiError`
│   │   ├── auth.ts                   # Direct Cognito auth wrappers
│   │   ├── product.ts                # `GET /public/v1/products`
│   │   ├── index.ts                  # `EnrolmentService` namespace export
│   │   ├── types/api.types.ts        # Shared API wrapper types
│   │   └── enrolment/                # Enrolment, Payment, TestTaker API modules & OpenAPI types
│   ├── styles/                       # `variables.css` (Layer 1), `tailwind.css` (@theme), `index.css`
│   ├── types/                        # App-level types (`product.ts`, declarations)
│   └── utils/                        # `paymentErrors.ts`, `checkIn.ts`, `onboarding.ts`, `clearAuth.ts`, `pendingProfileStorage.ts`
└── tests/                            # Jest unit tests mirroring `src/` + `tests/integration/`
```

---

## Application Routes

Defined in [`src/routes/AppRoutes.tsx`](./src/routes/AppRoutes.tsx):

- **Public Auth Routes:**
  - `/signin` → `SignInPage`
  - `/signup` → `SignUp`
  - `/confirm-signup` → `ConfirmSignUp`
  - `/forget-password` → `ForgetPassword`
  - `/` → redirects to `/signin`
- **Protected Routes (wrapped in `AppShell`):**
  - `/dashboard` → `Dashboard`
  - `/book` → `PurchaseTest`
  - `/checkout` → `Checkout`
  - `/purchase/return` → `PurchaseReturn`
  - `/results` → `Results`
  - `/practice` → `Practice`
  - `/test-prepare` → `TestPrepare`
  - `/check-in` → redirects to `/check-in/about`
  - `/check-in/about` → `CheckInAbout`
  - `/check-in/identity` → `CheckInIdentity`
  - `/settings` → `Settings`

---

## Authentication & API Client

- **Cognito Auth (`src/config/amplifyConfig.ts`):** Uses AWS Amplify v6 **direct SDK authentication (`USER_SRP_AUTH`)** (`signIn`, `signUp`, `confirmSignUp`, `fetchAuthSession`). Hosted UI OAuth2 redirects were removed.
- **Profile Creation After Sign-Up (`src/routes/AppRoutes.tsx`):** `SignUp` temporarily persists non-sensitive profile/guardian fields via `pendingProfileStorage` (never passwords). After email confirmation and first sign-in (`hasValidToken`), `SignInPage` calls `EnrolmentService.createTestTaker` and refreshes `UserProfileContext`.
- **HTTP Requests (`src/services/apiClient.ts`):** Uses native `fetch`, automatically attaches `Authorization: Bearer <accessToken>` from `fetchAuthSession()`, constructs URLs from `import.meta.env.VITE_API_BASE_URL`, and normalizes errors into `ApiError` (capturing `status`, `code`, `title`, `nextEligibleAt`, `validationErrors`).

---

## Purchase, Checkout & Payment Recovery

Implemented across [`src/services/enrolment/payment.ts`](./src/services/enrolment/payment.ts), [`src/utils/paymentErrors.ts`](./src/utils/paymentErrors.ts), [`src/components/PaymentFailureCard.tsx`](./src/components/PaymentFailureCard.tsx), [`src/pages/Dashboard/Dashboard.tsx`](./src/pages/Dashboard/Dashboard.tsx), [`src/pages/Checkout/Checkout.tsx`](./src/pages/Checkout/Checkout.tsx), and [`src/pages/PurchaseReturn/PurchaseReturn.tsx`](./src/pages/PurchaseReturn/PurchaseReturn.tsx).

### Endpoints

- `GET /public/v1/products` — Product catalog with pricing.
- `GET/POST/PUT/DELETE /test-takers/v1/me` — Test taker profile.
- `GET /test-takers/v1/me/enrolments` — List enrolments (newest first).
- `POST /test-takers/v1/me/enrolments` — Create `IN_PROGRESS` enrolment with `{ productId }` (backend snapshots profile + AUS fee).
- `POST /test-takers/v1/me/enrolments/{enrolmentId}/payments` — Create a Stripe Embedded Checkout session (`clientSecret`, `publishableKey`, `status: 'PENDING'`) for an existing enrolment ID.
- `PATCH /test-takers/v1/me/enrolments/{enrolmentId}/check-in-details` — Save pre-test check-in answers.

### Payment Status Rules (MSP-332 & MSP-2792)

- **`FAILED`:** Reuse the existing `enrolmentId` via `retryFailedPayment` → `POST /test-takers/v1/me/enrolments/{enrolmentId}/payments`. Never create a duplicate enrolment or redirect to `/book` on retry. Navigate to `/checkout` with router state `{ enrolmentId, paymentSession, product }`.
- **`PENDING`:** `GET /enrolments` does **not** expose session expiry timestamps, `clientSecret`, or `publishableKey`. Pending recovery from Dashboard stays disabled (`resumePendingPayment` returns `supported: false`), displays neutral status messaging, and never creates duplicate enrolments.
- **`COMPLETED`:** Displays paid/booking state and 21-day completion window (`enrolment.testWindow?.closesOn` when provided). Never creates another payment session.
- **`EXPIRED`:** Never reuses the expired Stripe session or calls `POST .../payments`; allows starting a fresh purchase through `/book`.
- **Error & UI Safety:** `"You haven't been charged."` is shown only when effective status is confirmed `FAILED`. Provider codes are sanitized via `mapPaymentApiError` (with safe HTTP `429` handling); enrolment ID serves as the payment reference; support link targets `support@idpenglishtest.com`.

---

## Development Setup & Scripts

### Prerequisites

- **Node.js:** CI uses `node:24` (local dev verified on Node `v22.14.0` / npm `10.9.2`)
- **Vite Dev Server:** Runs strictly on `http://localhost:5173`

### Local Quick Start

```bash
npm ci
cp .env.example .env.development
# Populate local Cognito User Pool ID / Client ID in .env.development (never commit .env files)
npm run dev
```

### Available `package.json` Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev` | `vite` | Start local Vite dev server on `http://localhost:5173` |
| `npm run build` | `tsc -p tsconfig.build.json && vite build` | Typecheck `src` and build production bundle to `dist/` |
| `npm run preview` | `vite preview` | Preview built `dist/` bundle locally |
| `npm run typecheck` | `tsc -p tsconfig.build.json && tsc -p tsconfig.infra.json` | Strict TypeScript checks for `src/` and `infra/` |
| `npm run lint` | `eslint src tests --ext .ts,.tsx,.jsx,.js` | Lint `src` and `tests` |
| `npm run lint:fix` | `eslint src tests --ext .ts,.tsx,.jsx,.js --fix` | Auto-fix lint issues |
| `npm run format` | `prettier --write 'src/**/*.{ts,tsx,js,jsx,css,json,md}'` | Format `src/` with Prettier |
| `npm run format:check` | `prettier --check 'src/**/*.{ts,tsx,js,jsx,css,json,md}'` | Verify formatting in `src/` |
| `npm run test` | `jest --watch` | Run Jest unit tests in watch mode |
| `npm run test:run` | `jest` | Run all unit tests once (`tests/integration/` excluded) |
| `npm run test:coverage` | `jest --coverage` | Run unit tests + V8 coverage (`coverage/lcov.info` for SonarQube) |
| `npm run test:integration` | `jest --config jest.config.integration.cjs` | Run integration suite against real DEV environment |
| `npm run synth:dev` | `npm run cdk -- synth -c stage=dev` | Synthesize CDK stacks for `dev` |
| `npm run diff:dev` / `sit` / `uat` / `prod` | `npm run cdk -- diff -c stage=<stage>` | Preview CloudFormation changes |
| `npm run deploy:dev` / `sit` / `uat` / `prod` | `npm run build && npm run cdk -- deploy --all -c stage=<stage>` | Build `dist/` and deploy CDK stacks |

---

## Environment Variables

Defined in [`src/config/env.ts`](./src/config/env.ts) and [`.env.example`](./.env.example). Only `VITE_*` variables are exposed to the browser bundle:

| Variable | Description |
| --- | --- |
| `VITE_API_BASE_URL` | Enrolment Service API base URL |
| `VITE_APP_NAME` | Application display name (`IDP English Test`) |
| `VITE_APP_VERSION` | Application version string (`0.1.0`) |
| `VITE_ENABLE_MOCK_SERVER` | Optional mock toggle (`Env` type) |
| `VITE_ENABLE_ANALYTICS` | Analytics feature flag (`false` / `true`) |
| `VITE_COGNITO_REGION` | AWS Cognito region (e.g. `ap-southeast-1`) |
| `VITE_COGNITO_USER_POOL_ID` | Cognito User Pool ID (supplied via gitignored `.env.*`) |
| `VITE_COGNITO_USER_POOL_CLIENT_ID` | Cognito App Client ID (supplied via gitignored `.env.*`) |
| `VITE_COGNITO_DOMAIN` | Cognito domain prefix if configured |
| `VITE_REDIRECT_SIGN_IN` | Sign-in callback URL (`http://localhost:5173/auth/callback`) |
| `VITE_REDIRECT_SIGN_OUT` | Sign-out redirect URL (`http://localhost:5173/`) |

**Security:** Never commit `.env`, `.env.development`, `.env.production`, `.env.test-integration`, or real Cognito/API credentials.

---

## Path Aliases

Configured in `tsconfig.json` and `jest.config.cjs` (`vite.config.ts` resolves the runtime aliases below):

- `@components` → `./src/components`
- `@context` → `./src/context`
- `@hooks` → `./src/hooks`
- `@styles` → `./src/styles`
- `@assets` → `./src/assets`
- `@services` → `./src/services`
- `@routes` → `./src/routes`
- `@pages` → `./src/pages`
- `@utils` → `./src/utils`
- `@layouts` → `./src/layouts` *(declared in `tsconfig.json` and `jest.config.cjs`)*
- `@types` → `./src/types` *(declared in `tsconfig.json`; use for `import type` or relative imports if bundling runtime values)*

---

## Testing & Coverage

- **Unit Tests (`jest.config.cjs`):**
  - Custom jsdom environment (`tests/jest/jsdomEnvironment.cjs`), inline Babel transform (`importMetaEnvPlugin.cjs`), CSS/asset stubs (`tests/jest/fileMock.cjs`), and global Amplify mocks (`tests/setup.ts`).
  - Excludes `tests/integration/`.
  - Coverage uses Jest V8 (`collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.test.{ts,tsx}', '!src/**/*.d.ts']`) and writes `text`, `json`, `html`, and `lcov` outputs to `coverage/`.
- **Integration Tests (`jest.config.integration.cjs`):**
  - Run in Node against the live DEV Cognito pool and API Gateway when `.env.test-integration` credentials match DEV checks. See [`tests/integration/README.md`](./tests/integration/README.md).

---

## Infrastructure & CI/CD

- **Hosting Architecture (`infra/site-stack.ts`, `infra/cert-stack.ts`):**
  - Private S3 bucket (`BlockPublicAccess.BLOCK_ALL`, SSE-S3, SSL enforced).
  - CloudFront distribution reading S3 via Origin Access Control (OAC), rewriting `403`/`404` responses to `/index.html` (`200`) for SPA routing.
  - Optional custom domain wired with a `us-east-1` ACM certificate (`CertificateStack`) and Route53 alias records.
  - Note: `infra/site-stack.ts` deploys `dist/` via `Source.asset`, so `npm run build` must succeed before `cdk synth` / `diff` / `deploy`.
- **GitLab Pipeline (`.gitlab-ci.yml`):**
  - Runs `typecheck`, `lint` (`allow_failure: true` on pre-existing `src/` warnings), `unit_test` (`npm run test:coverage`, publishing `coverage/` + regex line-coverage extraction), `build`, and `synth` on branch/MR pipelines, followed by OIDC-authenticated CDK `diff`/`deploy` stages (`<env>-gitlab-IAC-role`).

---

## Related Documentation

- [`AGENTS.md`](./AGENTS.md) — Concise workspace steering and invariants automatically loaded in AI coding chats
- [`src/components/common/README.md`](./src/components/common/README.md) — Shared component library (`MSP-2011`) and design tokens
- [`tests/integration/README.md`](./tests/integration/README.md) — Live DEV integration testing setup
