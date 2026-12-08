# Jest Test Execution Instructions

## Overview
This document provides multiple methods to run the Jest test suite and capture complete output including test failures, error messages, and stack traces.

## Working Directory
- **Path:** `c:\Users\mathankumar.n\Downloads\HST_IDP`
- **Command:** `npm run test:run`
- **Output File:** `test-results.txt` (in the working directory)

## Methods to Run Tests

### Method 1: Using Python Script (Recommended)
```bash
cd c:\Users\mathankumar.n\Downloads\HST_IDP
python run_tests.py
```

This will:
- Execute `npm run test:run`
- Capture all output (stdout and stderr)
- Display output to console in real-time
- Save complete output to `test-results.txt`
- Show a summary of test results

### Method 2: Using Node.js Script
```bash
cd c:\Users\mathankumar.n\Downloads\HST_IDP
node run-tests.js
```

### Method 3: Using PowerShell
```powershell
cd c:\Users\mathankumar.n\Downloads\HST_IDP
.\direct-test-run.ps1
```

### Method 4: Direct npm Command with Output Redirect
**PowerShell:**
```powershell
cd c:\Users\mathankumar.n\Downloads\HST_IDP
npm run test:run 2>&1 | Tee-Object -FilePath test-results.txt
```

**Command Prompt:**
```cmd
cd c:\Users\mathankumar.n\Downloads\HST_IDP
npm run test:run > test-results.txt 2>&1
type test-results.txt
```

## Expected Output Capture

The test-results.txt file will include:

1. **Test Suite Summary**
   - Total test suites (passed/failed)
   - Individual suite results (PASS/FAIL)

2. **Test Results**
   - Total tests (passed/failed/skipped)
   - Test names and their status

3. **Failure Details**
   - Full error messages
   - Stack traces
   - Assertion failures
   - File locations (src/ paths)

4. **Coverage Report** (if running test:coverage)
   - File coverage percentages
   - Line coverage statistics

## Test Configuration

- **Config File:** `jest.config.cjs`
- **Setup File:** `tests/setup.ts`
- **Test Environment:** jsdom + Node.js (custom environment in `tests/jest/jsdomEnvironment.cjs`)
- **Transform:** Babel-Jest with TypeScript support
- **Test Path Pattern:** `**/*.test.ts`, `**/*.test.tsx`
- **Test Location:** `tests/` (mirroring `src/`)

## Analyzing Results

After running the tests, examine `test-results.txt` for:

1. **Suite Summary Line**
   ```
   Test Suites: X passed, Y failed, Z total
   Tests: X passed, Y failed, Z total
   ```

2. **Failed Suites** (marked with `FAIL`)
   ```
   FAIL tests/path/to/file.test.tsx
   ```

3. **Individual Test Failures**
   ```
   ● test-suite-name › specific-test-name
      Error message and assertion details
      at location in code
   ```

## Troubleshooting

If tests don't run:
1. Verify Node.js is installed: `node --version`
2. Verify npm is available: `npm --version`
3. Ensure dependencies are installed: `npm ci`
4. Check that the working directory is correct
5. Verify `jest.config.cjs` exists in the working directory

## CI/CD Context

The `.gitlab-ci.yml` runs tests in the `unit_test` job:
```yaml
script:
  - npm run test:coverage
```

This generates coverage reports for SonarQube integration.
