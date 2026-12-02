# Requirements: Test Taker and RO Business Rules

## 1. Objective
Implement a consistent, auditable set of MVP eligibility and lifecycle rules for purchase, payment, test validity, retake and RO result visibility.

## 2. Scope
In scope: server-side decisions, API responses, FE handling, lifecycle/audit integration and automated tests. Stripe remains the Promotion Code authority.

## 3. Requirements and acceptance criteria

### R1. Enforce rolling purchase limit
**User story:** As a Test Taker, I want clear purchase eligibility so that I understand when I can purchase another test.

- **R1.1** WHEN a verified Test Taker has fewer than 5 qualifying purchases in the preceding 720 hours, THE SYSTEM SHALL allow the next purchase flow to proceed.
- **R1.2** WHEN a verified Test Taker has 5 qualifying purchases in the preceding 720 hours, THE SYSTEM SHALL reject creation/completion of another purchase with HTTP 409 and code `PURCHASE_LIMIT_REACHED`.
- **R1.3** WHEN rejecting under R1.2, THE SYSTEM SHALL return `title`, `message` and `nextEligibleAt` as defined in the steering rules.
- **R1.4** WHEN a purchase is exactly 720 hours old, THE SYSTEM SHALL exclude it from the current rolling window.
- **R1.5** THE SYSTEM SHALL apply the limit across all products for the same Test Taker identity.
- **R1.6** WHEN simultaneous requests could exceed the limit, THE SYSTEM SHALL allow no more than the configured maximum qualifying purchases.

### R2. Define a qualifying purchase
- **R2.1** WHEN the authoritative payment status becomes `COMPLETED`, THE SYSTEM SHALL count that purchase once.
- **R2.2** WHEN payment is failed, abandoned, expired or incomplete, THE SYSTEM SHALL not count it.
- **R2.3** WHEN the same Stripe event is delivered more than once, THE SYSTEM SHALL remain idempotent and count the purchase once.
- **R2.4** WHEN a valid Stripe Promotion Code reduces the checkout total to zero and checkout completes, THE SYSTEM SHALL mark the payment completed and count the purchase once.

### R3. Support Stripe Promotion Codes
**User story:** As a Test Taker, I want to apply an eligible Promotion Code in Stripe Checkout so that I receive the configured discount.

- **R3.1** WHEN the BE creates a Stripe Checkout Session, THE SYSTEM SHALL enable Stripe Promotion Codes.
- **R3.2** THE SYSTEM SHALL delegate code validation, expiry, redemption rules and discount calculation to Stripe.
- **R3.3** WHEN Stripe rejects a code, THE Stripe Checkout UI SHALL show the validation feedback and allow retry or checkout without the code.
- **R3.4** WHEN a valid code is applied, THE Stripe Checkout UI SHALL show the revised total.
- **R3.5** WHEN checkout totals zero, THE Moonshot FE SHALL not require a positive-value card payment or block completion.
- **R3.6** WHEN Stripe returns the browser to `/purchase/return?session_id=...`, THE FE SHALL retrieve authoritative payment/enrolment state and SHALL NOT infer success from redirect alone.

### R4. Continue an unpaid purchase
- **R4.1** WHEN an unpaid enrolment exists, THE FE SHALL obtain it through the existing enrolment query and continue payment.
- **R4.2** THE FE SHALL NOT create a replacement enrolment solely because payment is pending or being retried.
- **R4.3** THE SYSTEM SHALL NOT enforce one active enrolment per product as an MVP rule.

### R5. Apply test-credit validity
- **R5.1** WHEN payment successfully completes, THE SYSTEM SHALL establish the authoritative purchase timestamp and open a 21-day test window.
- **R5.2** THE SYSTEM SHALL store the window timestamps in UTC.
- **R5.3** WHEN the window closes before the test is taken, THE SYSTEM SHALL mark the credit/enrolment expired through the approved lifecycle transition.
- **R5.4** WHEN a credit is expired, THE FE SHALL offer purchase of a new test and SHALL NOT offer rescheduling.

### R6. Enforce retake sequencing
- **R6.1** WHEN a Test Taker submits a test and no result is available, THE SYSTEM SHALL prevent that Test Taker from starting another test.
- **R6.2** WHEN the result becomes available/released, THE SYSTEM SHALL re-evaluate start eligibility.
- **R6.3** Purchase eligibility and test-start eligibility SHALL remain separate decisions.

### R7. Preserve payment/enrolment lifecycle separation
- **R7.1** WHEN payment becomes `COMPLETED`, THE SYSTEM SHALL continue the existing downstream enrolment acknowledgement flow.
- **R7.2** THE SYSTEM SHALL NOT set enrolment to `CONFIRMED` solely because payment completed.
- **R7.3** WHEN a lifecycle transition occurs, THE SYSTEM SHALL record an auditable event with entity, prior status, new status, timestamp and correlation/actor information where available.

### R8. Protect RO result visibility
**User story:** As an RO user, I want only valid, authorised results so that I can trust the evidence presented.

- **R8.1** WHEN a result is withheld or disqualified, THE SYSTEM SHALL NOT expose it to an RO.
- **R8.2** WHEN a result is older than 24 months, THE SYSTEM SHALL flag its age but SHALL NOT automatically cancel or hide it.
- **R8.3** WHEN result visibility changes, THE SYSTEM SHALL record an audit event.

### R9. Present stable errors
- **R9.1** THE FE SHALL branch on stable error code rather than message text.
- **R9.2** WHEN `PURCHASE_LIMIT_REACHED` is received, THE FE SHALL display the provided title and message after formatting `nextEligibleAt` as `DD/MM/YYYY` in the user's timezone.
- **R9.3** THE FE SHALL preserve retryability for transient/network failures without creating duplicate purchases.

## 4. Non-functional requirements
- All eligibility decisions are server-side.
- UTC persistence and injectable clock are required.
- Purchase-limit processing is concurrency-safe.
- Payment/webhook processing is idempotent.
- Every acceptance criterion has automated test coverage.
- API contract changes are reflected in the repository's OpenAPI/contract source.

## 5. Out of scope
See the steering file. In particular: self-service refunds, cancellation, rescheduling, two-test bundles and a Moonshot voucher-management system.

## 6. Product decisions captured
- 100%-discounted completed purchases count toward the 5-in-30-day limit.
- The superseded one-active-enrolment-per-product rule is not implemented.
- Purchase eligibility and test-start/retake eligibility are separate.
