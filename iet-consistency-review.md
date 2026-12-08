# IET repos: consistency review

Date: 2026-12-07. Scope: `iet-cdk`, `iet-enrolment-ms`, `iet-identity-verification-ms`, `iet-shared-service`, `iet-ui-testtaker`.
Method: static read of config, `package.json`, infra, API and event contracts, and the UI service layer. Nothing was executed or deployed.

Severity: **High** = contract or runtime mismatch. **Medium** = drift that will cause one. **Low** = style or housekeeping.

## 1. Summary

| # | Finding | Severity |
|---|---|---|
| 1 | `contracts/proposed/asyncAPI.yaml` says `Payment.modifiedOn`; code, pipe and OpenAPI use `receivedOn` | High |
| 2 | Event `detail-type`/`source` naming differs between three documents (`EnrolmentChanged` vs `EnrolmentChangedEvent`, `iet-enrolment-ms` vs `iet.enrolment`) | High |
| 3 | Two OpenAPI files for one service that disagree (security, schemas, error codes, fields) | High |
| 4 | `Guardian.agreements` is required in the proposed OpenAPI and optional in the live one; the proposed file wraps it in `allOf` | Low |
| 5 | Live OpenAPI lacks 404/409 and request-body detail that the proposed one documents | Medium |
| 6 | The CDK constructs are copied into `iet-enrolment-ms` and `iet-shared-service`, not imported from `iet-cdk` | Medium |
| 7 | Event envelope fields are only partly mirrored in the asyncAPI (`EnrolmentPayload` vs the pipe's string-typed values) | Medium |
| 8 | `iet-ui-testtaker` stack diverges from the backend repos (ESLint/Jest/TS 5/100 cols vs oxlint/node:test/TS 7/120 cols) | Medium |
| 9 | UI types are hand-written and drift from OpenAPI | Medium |
| 10 | Health handler duplicated verbatim; OpenAPI generation exists only in one MS | Low |
| 11 | Spec file location and name differ in every repo | Low |
| 12 | `.prettierrc`, `package.json` script and hook differences | Low |

## 2. HTTP paths

### 2.1 The convention (enforced in code)

`/{audience}/v{N}/{kebab-case resource}/{camelCaseParam}`. `AudienceApi.assertPath` fails the synth on a path that breaks this. Audiences: `test-takers` (consumer Cognito authorizer), `public` (no auth), `webhooks` (no gateway auth, handler checks signature), `development` (no auth, blocked in prod).

### 2.2 Routes found

| Method | Path | Audience | operationId |
|---|---|---|---|
| GET/POST/PUT/DELETE | `/test-takers/v1/me` | test-takers | `getTestTakerMe`, `createTestTakerMe`, `updateTestTakerMe`, `deleteTestTakerMe` |
| GET/POST | `/test-takers/v1/me/enrolments` | test-takers | `getTestTakerMeEnrolments`, `createTestTakerMeEnrolment` |
| PATCH | `/test-takers/v1/me/enrolments/{enrolmentId}/check-in-details` | test-takers | `patchTestTakerMeEnrolmentCheckInDetails` |
| POST | `/test-takers/v1/me/enrolments/{enrolmentId}/payments` | test-takers | `createTestTakerMeEnrolmentPayment` |
| GET | `/public/v1/products` | public | `getProducts` |
| GET | `/public/v1/health` | public | `getHealth` (also in `iet-identity-verification-ms`) |
| POST | `/webhooks/v1/stripe` | webhooks | `postStripeWebhook` |
| PATCH | `/development/v1/enrolments/{enrolmentId}/status` | development | `patchEnrolmentStatus` |

Paths are the same in the live spec, the proposed spec, the infra routes (`infra/parts/*.ts`) and the UI (`src/services/**`). No path mismatch was found.

### 2.3 Inconsistencies in path and operation design

- **Verb mix in `operationId`.** Collection creates use `create…` (`createTestTakerMe`, `createTestTakerMeEnrolment`) but the webhook uses `post…` (`postStripeWebhook`) and updates use both `update…` (`updateTestTakerMe`) and `patch…` (`patchTestTakerMeEnrolmentCheckInDetails`, `patchEnrolmentStatus`). Pick one scheme (HTTP-verb based or intent based).
- **`operationId` embeds the whole path** for nested routes (`patchTestTakerMeEnrolmentCheckInDetails`) but not for the development route (`patchEnrolmentStatus`, no audience). Same service, two rules.
- **`POST /test-takers/v1/me` returns 200, not 201**, and `POST …/enrolments` and `…/payments` also return 200. A create returning 200 is a deliberate choice only if documented; the specs do not say so.
- **`me` is a singleton resource under a plural audience**, while `enrolments` is a plural collection under it. Fine, but `/test-takers/v1/me/enrolments/{enrolmentId}` (single GET) does not exist; the UI lists all and filters.
- **Webhook has no tag-level auth note.** Proposed spec sets `security: []` per operation; the live spec omits `security` on public routes and relies on the absence of a global one (see 3.1).
- **Path version is in the path (`v1`), the spec `info.version` is `0.1.0`** in both specs. Nothing links the two; decide whether `0.1.0` is a spec version or an API version.
- **`/development/...` is documented in the same OpenAPI as production routes.** The route cannot reach prod, but the spec is published for prod too (`servers` includes prod).
- UI JSDoc in `src/services/enrolment/index.ts` lists routes but omits `PATCH …/check-in-details` and the `development` route, while `README`/OpenAPI list them.

## 3. OpenAPI

Files:

| File | Origin | Lines |
|---|---|---|
| `iet-enrolment-ms/openapi/openapi.yaml` | generated by `tools/generate-openapi.ts` from zod | 979 |
| `iet-ui-testtaker/openAPI.yaml` | byte-identical copy of the above | 979 |
| `iet-enrolment-ms/contracts/proposed/openapi.yaml` | hand-written (`docs/api-contracts` branch) | 1046 |

`iet-identity-verification-ms` and `iet-shared-service` have no OpenAPI file even though identity-verification exposes `/public/v1/health`.

### 3.1 Security

| | Live | Proposed |
|---|---|---|
| Global `security` | none (set per operation: `consumer: []`) | `Authorization` with scope `aws.cognito.signin.user.admin` |
| Scheme in `components.securitySchemes` | `consumer` (http bearer JWT) | `consumer` (same) |
| Reference used | `consumer` | `Authorization` (**not defined** in `securitySchemes`, so the proposed file is invalid) |
| Public routes | `security` omitted on `products`, `webhooks`; `security: []` on health | `security: []` everywhere |

The infra also accepts `openid` scope (`ACCESS_TOKEN_SCOPES`); neither spec mentions it.

### 3.2 Schemas

Only in live: `Acknowledgement`, `Conflict`.
Only in proposed: `GuardianInput`, `AgreementType`, `IsoDate`, `IsoDateTime`, `PurchaseLimitReached`.

| Schema | Difference |
|---|---|
| `Guardian` | Same properties. Proposed wraps them in `allOf` and also requires `agreements`; live leaves `agreements` optional (default `[]`) |
| `UserProfile.required` | Proposed also requires `agreements`, `preferences` (live treats them as defaulted, optional) |
| `Enrolment` | Live has `userProfileId` (required). Proposed does not. UI type `Enrolment` has `userProfileId` |
| `Payment` | Live `receivedOn`; proposed `modifiedOn`. Code, DynamoDB schema (`repository.ts`), pipe (`enrolment-events.ts`) and UI all use `receivedOn` |
| `Acknowledgement` | Live: named schema. Proposed: inline object inside `Enrolment` |
| Dates | Live: inline `type: string, format: date-time`. Proposed: `$ref IsoDate`/`IsoDateTime` with `allOf` wrappers |
| 409 body | Live: `Conflict` (generic, optional `code`/`title`/`nextEligibleAt`). Proposed: `PurchaseLimitReached` |

### 3.3 Responses

Live documents only the codes the zod contract knows. Proposed adds reusable `components/responses` (`BadRequest`, `Unauthorized`, `ProfileNotFound`, `InvalidJson`, `PurchaseLimitReached`) and extra codes:

| Operation | Live | Proposed extra |
|---|---|---|
| `GET /test-takers/v1/me` | 200, 401 | 404 |
| `POST /test-takers/v1/me` | 200, 400, 401, 422 | 409 |
| `PUT /test-takers/v1/me` | 200, 400, 401, 422 | 404 |
| `DELETE /test-takers/v1/me` | 200, 401 | 404 |
| `POST …/enrolments` | 200, 400, 401, 409, 422 | 404 |
| `PATCH …/check-in-details` | 200, 400, 401, 422 | 404 |
| `POST …/payments` | 200, 400, 401, 409 | 404 |
| `PATCH /development/…/status` | 200, 400, 422 | 404 |
| `POST /webhooks/v1/stripe` | 200 | 400 |

`README.md` of the service already lists "404 and 409 not in openapi yet", so this is known drift. The 401 and 422 come from the gateway and wrapper but are not documented on every operation either (e.g. `PATCH …/status` has no 401, correct since it is unauthenticated).

### 3.4 Style differences between the two files

- Quoting of status keys and refs is the same, but descriptions differ: live has no trailing full stop; proposed has trailing full stops.
- Live puts `description` after `properties`/`required` (zod output order). Proposed puts it first.
- Live uses `allOf: [ $ref ]` wrappers on optional refs (`gender`, `payment`, ...). Proposed uses `allOf` only where it adds a description. Both are valid, but they produce different codegen output.
- Live has no `summary` or `description` on operations; proposed has both. Live operations are undocumented for humans.
- Live has no `parameters` component; proposed has `EnrolmentId`.
- OpenAPI version `3.0.3` in both. AsyncAPI is `3.0.0`.

### 3.5 Entity attribute naming (consistent)

All HTTP attributes are `camelCase`; enums are `UPPER_SNAKE`; timestamps end in `On` (`createdOn`, `modifiedOn`, `acceptedOn`, `opensOn`, `closesOn`, `receivedOn`, `deletionRequestedOn`) with two exceptions:

| Attribute | Issue |
|---|---|
| `enrolmentDateTime` | Uses `DateTime`, others use `…On` |
| `nextEligibleAt` | Uses `…At`, others use `…On` |
| `Payment.createdOn`, `Acknowledgement.createdOn` | Same name, different meaning than the record's `createdOn` (checkout started / ack received) |
| `Payment.eventId`/`eventType` vs event `metadata.eventId`/`eventType` | Same names, different concept (Stripe event vs bus event) |
| `Fee.country`/`currency` (ISO 3166-1 alpha-3 / ISO 4217) vs `CheckInDetails.countryOfResidence` | Same code system, no shared schema or `pattern` on `Fee.country` |
| `CheckInDetails.countryOfResidence`/`resultCountry` have `pattern ^[A-Z]{3}$`; `Fee.country` and `Payment.currency` have none | Constraint only on some |
| `Payment.amount` and `Fee.basePrice` | Both `number`, no `format`/`minimum`; money as float. Event pipe turns `amount` into a string (see 4.4) |
| `Health.status` | Free `string`, no enum |
| `Error` / `ValidationError` / `Conflict` | Three error shapes: `{message}`, `{errors: string[]}`, `{message, code?, title?, nextEligibleAt?}`. No common envelope |
| `UserProfile.id` and `Enrolment.id` | `format: uuid`; `ProductWithFees.id`, `ProductSnapshot.id` plain `string` (example `prod-001`) |
| `UserProfile.email` | no `format: email`; `Guardian.email` has `format: email` |

## 4. AsyncAPI and events

Files: `iet-enrolment-ms/contracts/proposed/asyncAPI.yaml` (AsyncAPI 3.0.0), `iet-enrolment-ms/contracts/events/README.md`, `iet-shared-service/contracts/events/README.md`, `iet-cdk/src/contracts/events.ts`, `iet-enrolment-ms/shared/events.ts`. `iet-identity-verification-ms` has no event docs.

### 4.1 Envelope naming conflicts

| Item | `iet-enrolment-ms` README + asyncAPI + code | `iet-shared-service` README | `iet-cdk/contracts/events.ts` |
|---|---|---|---|
| `source` | `iet-enrolment-ms` (service name) | `iet.{service}`, e.g. `iet.enrolment` | not defined |
| `detail-type` | `EnrolmentChanged` (`{Entity}{Action}`) | `EnrolmentChangedEvent` (`{Entity}{Action}Event`) | `EnrolmentChanged` |
| Payment event | `PaymentChangedEvent` (README) | `PaymentChangedEvent` | not listed |
| Shape of `detail` | `{ metadata, payload }` | the entity image directly, plus `detail.correlationId` | n/a |
| Correlation | `metadata.eventId` (stream id) | `correlationId` | n/a |
| Known events | 3 | 6 (`UserProfileChanged`, `AssessmentScoreChanged`, `ResultChanged`, …) | 3 (adds `IdentityVerificationChanged`) |

Result: the shared-service README documents a contract that the only publisher does not follow. `EnrolmentChangedEvent` is also the literal name in the shared rule `iet-enrolment-changed-to-speak-platform-{env}`; verify that rule's `detail-type` filter matches `EnrolmentChanged`, otherwise Speak Platform receives nothing.

Within the enrolment README itself: the rule says `PascalCase {Entity}{Action}`, but `PaymentChangedEvent` has an `Event` suffix, and `UserProfileChangedEvent` is referenced in `infra/parts/user-profiles.ts` and `post-stripe.ts` comments.

`IdentityVerificationChanged` exists in `iet-cdk` but nowhere in `iet-identity-verification-ms`, nor in any asyncAPI.

### 4.2 Metadata

`EventMetadata` required: `eventId, eventType, source, resourceId, eventDateTime`. Optional (stream only): `changeType, region, resourceType, sequenceNumber`.

- `eventDateTime` is **epoch seconds (integer)** while every other timestamp in the project is an ISO-8601 string. Documented as intentional; consumers must convert.
- `eventType` duplicates `detail-type`.
- `resourceType` enum has a single value `enrolment` (lowercase) while other enums are `UPPER_SNAKE`.
- `changeType` enum includes `REMOVE`, but the pipe filters `INSERT`/`MODIFY` only.
- `source` for `EnrolmentAcknowledged` is `speak-now` (kebab) while the service names are `iet-…`; the README says "any source is read".
- `EnrolmentAcknowledged` example `eventId` is a UUID; stream events use a 32-hex id.

### 4.3 Channels and operations

- Channel `address` equals the detail-type; the bus and source are in `servers` using vendor extensions `x-eventbridge-*`. Reasonable, but no other repo uses the same extension names.
- `EnrolmentAcknowledged` is a `receive` operation for an event "not built yet" while `src/events/enrolment-acknowledged.ts` and a DLQ exist. The README says the consumer works; the asyncAPI description says nothing listens. Pick one.
- `PaymentChangedEvent` is in the README only, with no channel, message or schema.
- Operation names: `publishEnrolmentChanged`, `receiveEnrolmentAcknowledged` follow `{action}{Message}`; HTTP operationIds follow another scheme (see 2.3).

### 4.4 Payload vs the pipe (what really goes on the bus)

The README says the payload is "the `Enrolment` schema of `openapi/openapi.yaml`, with differences". The asyncAPI `EnrolmentPayload` does not show those differences:

| Field | asyncAPI / OpenAPI | Actual event (README, `enrolment-events.ts`) |
|---|---|---|
| `payment.amount` | `number` | string (`"89"`) |
| `checkInDetails.yearsOfEnglishEducation` | integer | string |
| `checkInDetails`, `payment`, `testWindow`, `acknowledgement` | optional | always present, empty strings until set |
| `userProfile.gender` | optional enum | empty string when missing (not in enum) |
| `userProfile.guardianDetails` | optional | never sent |
| `userProfileId` | in OpenAPI `Enrolment` | not in asyncAPI payload |
| `Payment.receivedOn` | OpenAPI | pipe sends `receivedOn`; asyncAPI says `modifiedOn` (**wrong**) |
| `acknowledgement.required` | `testUrl, createdOn, modifiedOn` | empty strings violate `format: uri`/`date-time` |
| `product.fee` | `FeeSnapshot` (own schema) | same shape as OpenAPI `Fee`; two names for one schema |
| `UserProfileSnapshot`, `ProductSnapshot`, `CheckInDetails`, `Guardian`, `Agreement` | duplicated by hand | copy of OpenAPI, no shared `$ref` |

`PaymentStatus` documentation and enums match across both specs; `EnrolmentStatus` matches.

## 5. Code, tooling and convention differences

### 5.1 Toolchain matrix

| | iet-cdk | iet-enrolment-ms | iet-identity-verification-ms | iet-shared-service | iet-ui-testtaker |
|---|---|---|---|---|---|
| Node engine | >=24 | >=24 | >=24 | >=24 | **not set** |
| TypeScript | ~7.0.2 | ~7.0.2 | ~7.0.2 | ~7.0.2 | **^5.4.0** |
| Lint | oxlint | oxlint | oxlint | oxlint | **ESLint 8** (`.eslintrc.json`) |
| Tests | `node --test` | `node --import tsx --test` | same | same | **Jest 29** |
| Prettier width | 120 | 120 | 120 | 120 | **100** |
| Prettier `arrowParens` | default | default | default | default | `always` |
| Prettier `objectWrap` | — | `preserve` | `preserve` | — | — |
| `aws-cdk-lib` | ^2.274.0 | ^2.274.0 | ^2.274.0 | ^2.274.0 | **^2.278.0** |
| `tsconfig` module | nodenext | preserve | preserve | preserve | ESNext/bundler |
| `tsconfig` target | ES2022 | ES2022 | ES2022 | ES2022 | **ES2020** |
| Import style | `.ts` extensions + `import type` | extensionless, plain imports | extensionless | extensionless | extensionless |
| `@stylistic/eslint-plugin` devDep | — | present | present | — | — |
| `prepare` git hooks | build | `tools/git-hooks` | `tools/git-hooks` (no such dir listed) | — | — |
| `AGENTS.md`/`CONTRIBUTING.md` | — | CONTRIBUTING | — | — | AGENTS, KIRO_PROMPT |

Notes:
- `@stylistic/eslint-plugin` is a devDependency in two repos that use oxlint, not ESLint. Not confirmed as unused; check whether a stylistic ESLint config exists.
- `iet-identity-verification-ms` sets `prepare: git config core.hooksPath tools/git-hooks`, but `tools/` only holds `ensure-bootstrap.ts`. The hook path does not exist.
- `iet-shared-service` `deploy:sit|uat|prod` skip `ensure-bootstrap`, unlike the two microservices.
- `iet-shared-service` `test:coverage` uses `node -e fs.mkdirSync`; the microservices use `mkdir -p`. The latter fails on Windows.
- `iet-enrolment-ms` has `openapi`, `td`, and `*:check` scripts; no other service has equivalents.
- `iet-ui-testtaker` `deploy:*` runs `build` first and uses `--all`; others deploy the single stack.
- Prettier/`.oxlintrc.json` are copied per repo, not shared from `iet-cdk`.

### 5.2 Duplicated infrastructure code

`iet-cdk` is meant to be the shared library (`@idp-education/iet-cdk`), and `iet-identity-verification-ms` imports it. `iet-enrolment-ms` and `iet-shared-service` still carry their own copies:

| Copy | Differences from `iet-cdk` |
|---|---|
| `iet-enrolment-ms/infra/constructs/api.ts` | same logic, plain imports, `StageConfig` instead of `ApiStageConfig` |
| `iet-enrolment-ms/infra/constructs/shared-resources.ts` | differs |
| `iet-enrolment-ms/infra/audiences.ts` | copy of `iet-cdk/src/constructs/audience-api.ts`; hardcodes `config.names.consumerAuthorizer` where cdk uses `'consumer-authorizer'` |
| `iet-enrolment-ms/infra/constructs/shared/app-function.ts` | copy |
| `iet-enrolment-ms/shared/stage.ts` | copy of `iet-cdk/src/contracts/stage.ts` (also in `iet-shared-service/infra/environments/stage.ts`) |
| `iet-enrolment-ms/shared/events.ts` | defines 2 events; `iet-cdk` defines 3 |
| `infra/tags.ts` in enrolment and shared-service | copy of `iet-cdk/src/constructs/tags.ts` |

Bug risk: a fix to `assertPath` or authorizer scopes in `iet-cdk` will not reach enrolment-ms or shared-service.

### 5.3 Handler duplication

`src/api/health/get.ts` is identical in enrolment-ms and identity-verification-ms except for the default service name. `src/api/rest-api-wrapper.ts`, `types.ts`, `helper/{logger,environment,http-error,run-locally}.ts` exist in both microservices. Identity-verification is a health-only skeleton, so the copies come from a template, not a package.

### 5.4 Spec locations

| Repo | OpenAPI | AsyncAPI | Events doc |
|---|---|---|---|
| iet-enrolment-ms | `openapi/openapi.yaml` (generated) and `contracts/proposed/openapi.yaml` | `contracts/proposed/asyncAPI.yaml` | `contracts/events/README.md` |
| iet-shared-service | none | none | `contracts/events/README.md` |
| iet-identity-verification-ms | none | none | none |
| iet-ui-testtaker | `openAPI.yaml` (copy, root, camelCase `openAPI`) | none | none |
| iet-cdk | none | none | `src/contracts/events.ts` (TS constants) |

File name casing differs: `openapi.yaml` vs `openAPI.yaml` vs `asyncAPI.yaml`. Directory names differ: `openapi/`, `contracts/proposed/`, repo root.

### 5.5 UI vs API contract

`iet-ui-testtaker/src/services/enrolment/types/*.ts` are hand-written. Examples of drift:

- `TestTakerResponse` has every field optional (`id?`, `sub?`, `status?: UserProfileStatus | string`, `agreements?: unknown[]`) while OpenAPI marks them required and typed.
- `Acknowledgement` in `shared.types.ts` has no comments; other types carry them.
- `Payment` and `CheckInDetails` are declared twice (`enrolment.types.ts` and `testtaker.types.ts`).
- `Guardian` in `enrolment.types.ts` has `agreements: GuardianAgreement[]` (required). Live OpenAPI marks it optional with a default; proposed OpenAPI requires it.
- UI types use the name `Fee`, the backend events use `FeeSnapshot`, OpenAPI uses `Fee`.
- `openAPI.yaml` is a manual copy; there is no check that it equals the backend file (they are identical today).
- Auth: `apiClient.ts` still holds DEPRECATED global bearer-token helpers next to Amplify session auth.
- `README` for the UI documents routes through `src/services/enrolment/index.ts` comments, not from the spec.

## 6. Recommendations

1. Fix the asyncAPI `Payment.modifiedOn` → `receivedOn` and describe the string/empty-string differences in `EnrolmentPayload` (or make the pipe emit typed values).
2. Choose one event naming rule (`EnrolmentChanged` vs `EnrolmentChangedEvent`; `iet-enrolment-ms` vs `iet.enrolment`) and update `iet-shared-service/contracts/events/README.md`, the shared Speak Platform rule and `iet-cdk/contracts/events.ts` together. Move `IdentityVerificationChanged` into a spec or remove it.
3. Merge the two OpenAPI files: keep `openapi/openapi.yaml` generated, move summaries, descriptions, 404/409/422 and reusable responses into the zod contracts, then delete `contracts/proposed/openapi.yaml`. Fix the undefined `Authorization` scheme first if the proposed file stays.
4. Publish one error schema (or document the three deliberately) and add `format: email`, `pattern` and `uuid` where the same concept appears twice.
5. Rename `enrolmentDateTime`/`nextEligibleAt` to `…On` in the next major API revision, or document the exception.
6. Replace the copied infra in `iet-enrolment-ms` and `iet-shared-service` with imports from `@idp-education/iet-cdk`.
7. Generate UI types from `openapi.yaml` (and fetch the file instead of copying it), then delete the duplicate type declarations.
8. Decide on a standard for the UI repo (Node engine, TS version, lint, `aws-cdk-lib` version) or record why it differs.
9. Remove dead config: `@stylistic/eslint-plugin` in oxlint repos, the missing `tools/git-hooks` reference in identity-verification, the deprecated token helpers in `apiClient.ts`.
10. Standardise spec location and file name casing (`openapi/openapi.yaml`, `asyncapi/asyncapi.yaml`).

## 7. Limits of this review

- Only repository files were read. Deployed rules (for example the Speak Platform rule filter) and the `docs/api-contracts` branch were not checked.
- Findings about the shared-service rule filter and the `Authorization` scheme are from the YAML/README text. Confirm them with `npm run openapi:check`, an OpenAPI validator and a `cdk synth` before acting.
- Handler-level zod schemas were compared through the generated OpenAPI, not file by file.
