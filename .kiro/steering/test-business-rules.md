# IDP English Test: Business Rules

**Version:** 1.0 MVP baseline  
**Owner:** Product  
**Status:** Ready for engineering mapping and review

## 1. Purpose
This file defines the always-on product rules and invariants for the IDP English Test Test Taker and Recognising Organisation journeys. These rules are evaluated server-side. UI clients consume decisions and stable error codes; they do not recreate eligibility logic.

## 2. Rule configuration
Create or extend the project's existing business-rules configuration module. Do not scatter rule literals through handlers or UI code.

| Key | MVP value | Meaning |
|---|---:|---|
| `MINIMUM_TEST_TAKER_AGE_YEARS` | 18 | Minimum age for self-service registration. Under-18 handling is outside this rules pack pending the separate approved journey. |
| `PURCHASE_LIMIT_COUNT` | 5 | Maximum qualifying test purchases across all products. |
| `PURCHASE_LIMIT_WINDOW_HOURS` | 720 | Exact rolling window: 30 x 24 hours. |
| `TEST_WINDOW_DAYS` | 21 | Time available to take a purchased test. |
| `RESULT_TARGET_HOURS` | 48 | Target for results after test submission. |
| `RO_RESULT_AGE_FLAG_MONTHS` | 24 | Flag old results for RO awareness; do not hide automatically. |

All persisted timestamps are UTC. User-facing dates are rendered in the user's timezone.

## 3. Purchase and payment invariants
1. A verified Test Taker may initiate a test purchase, subject to the rolling purchase limit.
2. The limit applies across all test products and counts qualifying completed purchases, not active enrolments.
3. A qualifying purchase is one whose authoritative payment status is `COMPLETED`.
4. A Stripe checkout reduced to zero by a valid Promotion Code is a qualifying completed purchase and counts once.
5. Failed, abandoned, expired or unpaid checkout sessions do not count.
6. Duplicate webhook delivery or retry must not count a purchase twice.
7. The fifth qualifying purchase inside the rolling window is allowed. The sixth is rejected.
8. A purchase exactly 720 hours old is outside the window.
9. Purchase-limit evaluation and purchase completion must be concurrency-safe for the Test Taker identity.
10. Stripe owns Promotion Code validity, expiry, redemption rules and discount calculation. Moonshot must not create a separate voucher engine for MVP.
11. Promotion codes must not be hard-coded in application logic.
12. Browser redirect is not proof of payment. The authoritative Stripe outcome/payment processing sets `payment.status = COMPLETED`.
13. If an unpaid enrolment already exists, the portal should retrieve it and continue payment. Clients must not create another enrolment merely to retry payment.
14. Do not enforce the superseded 'one active enrolment per product' rule.

## 4. Purchase-limit denial
Return HTTP `409` with:

```json
{
  "title": "Test purchase limit reached",
  "message": "You've reached the limit of 5 test purchases within 30 days. You can purchase another test from {nextEligibleAt}.",
  "code": "PURCHASE_LIMIT_REACHED",
  "nextEligibleAt": "<UTC ISO-8601 timestamp>"
}
```

`nextEligibleAt` is the instant when the oldest qualifying purchase still inside the window falls out. The FE replaces the placeholder with `DD/MM/YYYY` in the user's timezone and makes decisions by `code`, not message text.

## 5. Enrolment and test-window invariants
1. Payment completion and enrolment confirmation are distinct.
2. A completed payment does not by itself set enrolment to `CONFIRMED`; enrolment follows the existing downstream acknowledgement lifecycle.
3. The 21-day test window starts from successful purchase/payment completion unless an existing integration contract defines an equivalent authoritative purchase timestamp.
4. The window closes exactly 21 x 24 hours after it opens.
5. If the test is not started/submitted before the window closes, the credit expires and the Test Taker must purchase another test.
6. There is no booking date and no rescheduling capability for MVP.
7. After a Test Taker submits a test, they must wait for its result before taking another test.
8. Multiple accounts must not be used to circumvent purchase or retake limits. Cross-account detection/certification handling is an operational/integrity dependency, not a reason to duplicate rules in the UI.

## 6. Results and Recognising Organisations
1. Results target is within 48 hours after submission; this is a service target, not a guarantee that permits fabricated scores.
2. Only authorised, releasable results may be shown to an RO.
3. Disqualified or withheld results must not be exposed to an RO.
4. Results older than 24 months are flagged; they are not automatically cancelled or hidden by this rules pack.
5. All result visibility decisions and lifecycle changes are auditable.

## 7. MVP exclusions
- Self-service refund or purchase cancellation
- Self-service rescheduling or booking
- Two-test bundles
- Moonshot Promotion Code administration UI or database
- Custom client-side Promotion Code validation
- Automatic hiding/cancellation of results older than two years
- Showing disqualified or withheld results to ROs

## 8. Engineering principles
- Evaluate rules in one server-side `EligibilityService` or the repository's existing equivalent.
- Route lifecycle transitions through one `LifecycleService` or existing equivalent and create an `AuditEvent`.
- Use an injectable clock.
- Add stable error codes and machine-readable data for the UI.
- Preserve idempotency and concurrency safety.
- Do not introduce a new framework solely to implement this specification.
DONOT Create the