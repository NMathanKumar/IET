# iet-identity-verification-ms

This is the **Identity Verification microservice** of IDP English Test (IET). It checks the identity document and
the selfie of a test taker through Regula.

It is built with AWS CDK v2 and TypeScript, with the same layout as
[iet-enrolment-ms](../iet-enrolment-ms): the infrastructure is in `infra/`, the lambda code is in `src/`.
What every IET service has in common (the stages, the names, the tags, `AppFunction`, `Api`) comes from
[`@idp-education/iet-cdk`](../iet-cdk).

The API is described in [`openapi/openapi.yaml`](openapi/openapi.yaml), the events in
[`contracts/`](contracts/README.md).

## How it works

1. A listener of `EnrolmentChanged` saves the test taker of every paid enrolment: `sub`, the name and the date of
   birth.
2. `POST /test-takers/v1/me/identity-verification-uploads` takes the `enrolmentId` and returns an `uploadId` and
   two presigned S3 forms. The browser sends the photo of the document and the selfie (JPEG, up to 10 MB each)
   straight to S3: the images never go through the API.
3. `POST /test-takers/v1/me/identity-verifications` takes the `enrolmentId` and the `uploadId`. It checks that the
   enrolment belongs to the caller, reads the two images and calls Regula once (`POST /api/process`, scenario
   `FullAuth`, `useFaceApi`).
4. The service decides how the attempt ended: `VERIFIED`, `FAILED` or `PENDING_REVIEW` with a `reasonCode`. An
   enrolment has 3 attempts. A document that could not be read is not one: the API answers 422. The rules are in
   [`contracts/README.md`](contracts/README.md).
5. The result goes to the table with the `uploadId` as its id. The selfie is kept in S3, the image of the document
   is deleted. An upload that was not checked is deleted after a day.
6. A pipe sends the new verification to the integration bus as `IdentityVerificationChanged`. The enrolment
   service saves the result in the enrolment.

The images are never logged.

## What this service creates

The names below are for the `dev` stage.

| Type     | Name                                                            | What it is for                                                                                           |
| -------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Lambda   | `iet-identity-verification-ms-get-health-v1-dev`                | `GET /public/v1/health`                                                                                  |
| Lambda   | `iet-identity-verification-ms-post-verificationUpload-v1-dev`   | `POST /test-takers/v1/me/identity-verification-uploads`                                                  |
| Lambda   | `iet-identity-verification-ms-post-verification-v1-dev` | `POST /test-takers/v1/me/identity-verifications`                                                         |
| Lambda   | `iet-identity-verification-ms-on-enrolmentChanged-v1-dev`       | Listener of `EnrolmentChanged`                                                                           |
| REST API | `iet-identity-verification-ms-api-gateway-dev`                  | All the routes above                                                                                     |
| Table    | `iet-identity-verification-ms-identity-verifications-dev`       | The verifications and the owner of every enrolment                                                       |
| Bucket   | `iet-identity-verification-ms-verification-images-dev`          | `uploads/`: what the browser sent, deleted after a day. `portraits/`: the selfies, deleted after 90 days |
| Pipe     | `iet-identity-verification-ms-verification-changed-dev`         | The verifications table → `IdentityVerificationChanged`                                                  |
| Rule     | `iet-identity-verification-ms-enrolment-changed-dev`            | `EnrolmentChanged` → the listener                                                                        |
| Queue    | `iet-identity-verification-ms-verification-changed-dlq-dev`     | The stream records the pipe could not send                                                               |
| Queue    | `iet-identity-verification-ms-enrolment-changed-dlq-dev`        | The events the listener failed on                                                                        |

The table is a single table: all the rows of an enrolment have the partition key `ENROLMENT#<enrolmentId>`. The
sort key is `SNAPSHOT` for its owner and `VERIFICATION#<id>` for a verification. The pipe sends only the
`VERIFICATION#` rows.

The stack reads `/iet/{env}/shared-service/consumer-user-pool-id` and
`/iet/{env}/shared-service/integration-event-bus-arn` at deploy time, so
[iet-shared-service](../iet-shared-service) of the same environment must be deployed first.

## Regula

The address of the Document Reader is `regulaUrl` of the stage config (`infra/environments`). Regula lets a call in
by the value of the `User-Agent` header. The lambda reads it from SSM, and the stack does not create the parameter:
put it there by hand before the first call.

```bash
aws ssm put-parameter --type SecureString --name /iet/dev/identity-verification-ms/regula/user-agent --value '<value>'
```

## What is not built yet

- **The review.** `PENDING_REVIEW` has no tool and no route yet: nobody can decide it.
- **The checks of the document.** The SIT instance of Regula does not know the type of a document and does not do
  the security checks. Until it does, "genuine" means only that the checks that were done did not fail.
- **The test window.** The service checks that the enrolment is paid and belongs to the caller, not that its test
  window is open.
- **Regula of every stage.** Every stage calls the SIT instance. SIT, UAT and prod have no VPC here yet.
- **Retention.** The selfie is deleted 90 days after the upload, the rows of the table are never deleted. Legal
  has not decided the periods.
- **Old enrolments.** An enrolment from before the first deploy is unknown until its next change.
- **The consumer.** iet-enrolment-ms does not read `IdentityVerificationChanged` yet.

The differences from the prototype are in [`contracts/README.md`](contracts/README.md#differences-from-the-prototype).

## Setup

`@idp-education/iet-cdk` comes from the package registry of its GitLab project. `.npmrc` takes the token from
`NPM_TOKEN`: create a GitLab personal access token with the `read_api` scope and export it in your shell profile.
Without `NPM_TOKEN` no npm command runs in this folder.

```bash
npm install
```

Copy `.env.example` to `.env` and set `AWS_PROFILE`, and `OWNER` for a personal stack.

## Code layout

```
infra/     the stack: environments, constructs, parts
src/api/   the handlers and their contracts (`contract.ts`), and rest-api-wrapper.ts
src/events/  the listeners and the contract of the events they read
src/models/  one folder per model: `model.ts` (zod schemas) and `repository.ts` (the ElectroDB entities)
tools/     the generator of the OpenAPI, small scripts
openapi/   the generated API description
contracts/ the events on the integration bus
```

A contract is a set of zod schemas of a route: `body`, `path`, `query` and `response`. The handler gives it to
`restApiHandler`, which checks the request and the response with it. `npm run openapi` writes
`openapi/openapi.yaml` from the contracts: do not edit the file by hand, and commit it with the change that caused
it. Only a `repository.ts` talks to a table.

## Commands

```bash
npm run typecheck        # type-check infra, src, test and tools
npm run lint             # oxlint, rules in .oxlintrc.json
npm test                 # node:test, no AWS
npm run openapi          # write openapi/openapi.yaml from the contracts
npm run openapi:check    # fail if openapi/openapi.yaml is out of date (CI)
npm run synth:dev        # the CloudFormation template of dev
npm run deploy:personal  # your own copy of the service: iet-identity-verification-ms-<OWNER>
npm run local -- src/api/health/get.ts   # run a handler on your machine
```
