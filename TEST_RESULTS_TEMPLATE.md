# Jest Test Results - Analysis Template

## Execution Metadata
- **Command:** `npm run test:run`
- **Working Directory:** `c:\Users\mathankumar.n\Downloads\HST_IDP`
- **Output File:** `test-results.txt`
- **Generated:** [Run the tests to populate this]
- **Environment:** Windows 10/11 with Node.js

---

## Test Summary (From test-results.txt)

### Overall Statistics
```
Test Suites: [X passed, Y failed, Z total]
Tests:       [X passed, Y failed, Z total]
Snapshots:   0 total
Time:        [X.XXXs]
```

### Execution Status
- ✓ All Passed
- ✗ Some Failed
- ⚠ Partial Pass

---

## Test Suite Results

### Passed Suites
List of PASS results (format: `PASS tests/path/to/file.test.tsx`):

```
[Populate after running tests]
```

### Failed Suites
List of FAIL results (format: `FAIL tests/path/to/file.test.tsx`):

```
[Populate after running tests]
```

---

## Failed Test Details

### Suite 1: [Suite Name]
**File:** `tests/path/to/file.test.tsx`

#### Failed Test: [Test Name 1]
```
Error: [Error message]
Expected: [Expected value]
Actual: [Actual value]

Stack trace:
  at location (file.ts:line:col)
  at ...
```

#### Failed Test: [Test Name 2]
```
Error: [Error message]
Expected: [Expected value]
Actual: [Actual value]

Stack trace:
  at location (file.ts:line:col)
  at ...
```

---

### Suite 2: [Suite Name]
**File:** `tests/path/to/file.test.tsx`

#### Failed Test: [Test Name]
```
Error: [Error message]
Stack trace:
  at location (file.ts:line:col)
```

---

## Error Summary

### Error Code Frequency
- Error Type 1: [Count] occurrences
- Error Type 2: [Count] occurrences

### Common Patterns
- Pattern 1: [Description]
- Pattern 2: [Description]

---

## Coverage Report (if test:coverage was run)

| File | Line Coverage | Branch Coverage |
|------|----------------|-----------------|
| src/components/... | X% | X% |
| src/pages/... | X% | X% |
| src/services/... | X% | X% |

---

## Analysis & Recommendations

### Critical Issues
1. [Issue 1 - What needs immediate attention]
2. [Issue 2]

### Medium Priority Fixes
1. [Issue 1]
2. [Issue 2]

### Low Priority / Nice-to-Have
1. [Issue 1]

---

## Next Steps

1. Review failed test files
2. Check stack traces for exact failure locations
3. Run individual test suites for deeper debugging
4. Fix issues starting with critical priority items
5. Re-run tests to verify fixes: `npm run test:run`

---

## Debugging Commands

```bash
# Run specific test file
npx jest tests/path/to/file.test.tsx

# Run tests matching a pattern
npx jest --testNamePattern="pattern"

# Run with verbose output
npx jest --verbose

# Run with debugging info
node --inspect-brk node_modules/.bin/jest --runInBand

# Watch mode for active development
npm run test

# Generate coverage report
npm run test:coverage
```

---

## Mocked Dependencies (tests/setup.ts)

The following are mocked by default:
- `aws-amplify/auth` - Cognito authentication
- `aws-amplify/utils` - Hub event listener

Verify mocks are configured correctly if tests fail unexpectedly.

---

**Instructions:** 
1. Run tests using one of the methods in TEST_EXECUTION_INSTRUCTIONS.md
2. The output will populate test-results.txt
3. Use this template to analyze the results
4. Record findings in this document for future reference
