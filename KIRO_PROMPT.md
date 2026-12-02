# Kiro Prompt: Test Taker and RO Business Rules

## Setup
1. Copy the `.kiro/` folder from this pack into the repository root, merging with any existing `.kiro/` folder.
2. Commit the files so the squad works from the same specification.
3. Open `test-taker-business-rules` in Kiro Spec mode.

## Prompt
You are implementing the IDP English Test business rules for Test Takers and Recognising Organisations.

Source of truth:
- `#[[file:.kiro/steering/test-business-rules.md]]` — constants and invariants.
- `#[[file:.kiro/specs/test-taker-business-rules/requirements.md]]` — user stories and acceptance criteria.
- `#[[file:.kiro/specs/test-taker-business-rules/design.md]]` — reference design, contracts, errors and boundaries.
- `#[[file:.kiro/specs/test-taker-business-rules/tasks.md]]` — ordered implementation plan.

Before coding:
1. Read the existing codebase and map the design to its current stack, folder layout, ORM, contracts and naming conventions. Do not introduce a new framework.
2. Complete the `Mapping to this codebase` section in `design.md`, listing concrete files/modules to create or change and mapping equivalent existing error/status names.
3. Stop and show that section for review.

When implementing:
- Work one task at a time in the order listed.
- Mark a task complete only when tests pass.
- Evaluate rules server-side in the existing central eligibility/domain service, extending rather than duplicating it.
- Use an injectable clock and UTC persistence.
- Use exact duration windows, stable error codes, idempotency and concurrency safety.
- Route lifecycle transitions through the existing approved lifecycle mechanism and write audit events.
- Write automated tests for every acceptance criterion and every mandatory boundary test.
- Update OpenAPI/AsyncAPI and technical design sources through the repository's existing process.

Do not:
- Add self-service refunds, cancellation or rescheduling.
- Add two-test bundles.
- Build a Moonshot voucher engine or custom Promotion Code validation.
- Reintroduce one-active-enrolment-per-product.
- Show withheld/disqualified results to ROs.
- Automatically hide results older than 24 months.
- Infer payment success from the browser redirect.

Start with Tasks T1-T3 only and stop for review after updating `design.md` Section 2.
