# Jest Test Execution Framework - Complete Index

## 📌 Start Here

**Goal:** Run Jest tests and capture ALL output including failures, errors, and stack traces to `test-results.txt`

**Status:** ✅ Complete and ready to use

---

## 🚀 Quickest Method

### For Windows Users: Double-Click This File
**Location:** `RUN_TESTS_HERE.cmd`

```
cd c:\Users\mathankumar.n\Downloads\HST_IDP
[Double-click RUN_TESTS_HERE.cmd in File Explorer]
```

**Output:** `test-results.txt` (created in same directory)

---

## 📋 All Available Execution Methods

### Method 1: Windows Batch (Easiest) ⭐
- **File:** `RUN_TESTS_HERE.cmd`
- **How:** Double-click in File Explorer
- **Or:** `RUN_TESTS_HERE.cmd` in Command Prompt

### Method 2: PowerShell
- **File:** `direct-test-run.ps1`
- **Command:** `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass; .\\direct-test-run.ps1`

### Method 3: Python
- **File:** `run_tests.py`
- **Command:** `python run_tests.py`

### Method 4: Node.js
- **File:** `run-tests.js`
- **Command:** `node run-tests.js`

### Method 5: Bash
- **File:** `execute-tests.sh`
- **Command:** `bash execute-tests.sh`

---

## 📚 Documentation Files

| File | Purpose | When to Use |
|------|---------|------------|
| **TEST_EXECUTION_INSTRUCTIONS.md** | Detailed step-by-step guide | First time setup or troubleshooting |
| **TEST_RESULTS_TEMPLATE.md** | Template for recording results | After tests complete, for analysis |
| **JEST_TEST_EXECUTION_SUMMARY.md** | Complete overview and reference | Deep dive, understanding framework |
| **this file (TEST_FRAMEWORK_INDEX.md)** | Quick index and reference | Navigation and quick lookup |

---

## 🎯 Analysis Workflow

### Step 1: Execute Tests
```bash
cd c:\Users\mathankumar.n\Downloads\HST_IDP
RUN_TESTS_HERE.cmd  # or use any method above
```

### Step 2: Wait for Completion
- Typical duration: 1-5 minutes
- Watch console output
- Exit code will show success (0) or failure (non-zero)

### Step 3: Review Output File
```bash
# Output file: test-results.txt (same directory)
# Open in any text editor
```

### Step 4: Analyze Results
- Find: "Test Suites:" summary line
- Note: Total passed and failed counts
- Identify: Failed suite names (marked with FAIL)
- Record: All failing test names (marked with ●)

### Step 5: Extract Error Details
For each failure, capture:
1. **Suite File Path:** `tests/path/to/file.test.tsx`
2. **Test Name:** Exact test description
3. **Error Message:** Complete error text
4. **Stack Trace:** File locations and line numbers

### Step 6: Document Findings
- Use: `TEST_RESULTS_TEMPLATE.md`
- Record: Suite names, test names, errors, locations
- Prioritize: Critical vs medium vs low priority

---

## 📊 Expected Output in test-results.txt

### Summary Section
```
Test Suites: X passed, Y failed, Z total
Tests:       X passed, Y failed, Z total
Snapshots:   0 total
Time:        X.XXXs
```

### Suite Results
```
PASS  tests/pages/Dashboard/Dashboard.test.tsx
FAIL  tests/pages/Checkout/Checkout.test.tsx
PASS  tests/services/auth.test.ts
```

### Failure Details
```
FAIL  tests/services/payment.test.ts
  ● Payment Service › handles error responses correctly
    Error: Expected spy to have been called
    at Object.<anonymous> (src/services/payment.ts:42:10)
    at processTicksAndRejections (internal/timers.js:69:15)

  ● Payment Service › retries on network failure
    Error: Mock not configured properly
    ...
```

---

## 🔍 What to Report After Tests Run

Based on your requirement to capture:

1. **Total test suites (passed and failed)** ← From "Test Suites:" line
2. **Total tests (passed, failed, skipped)** ← From "Tests:" line
3. **Exact names of all failing test suites** ← Find all "FAIL" lines
4. **For each failing suite, list exact test names that failed** ← Find all "●" lines under FAIL suites
5. **Capture error messages and stack traces** ← Copy error text and stack traces

---

## 📁 File Locations

```
c:\Users\mathankumar.n\Downloads\HST_IDP\
├── Execution Scripts
│   ├── RUN_TESTS_HERE.cmd                    ← USE THIS (easiest)
│   ├── direct-test-run.ps1
│   ├── run_tests.py
│   ├── run-tests.js
│   └── execute-tests.sh
├── Documentation
│   ├── TEST_FRAMEWORK_INDEX.md               ← You are here
│   ├── TEST_EXECUTION_INSTRUCTIONS.md
│   ├── TEST_RESULTS_TEMPLATE.md
│   └── JEST_TEST_EXECUTION_SUMMARY.md
├── Project Files
│   ├── jest.config.cjs
│   ├── package.json
│   ├── tests/
│   └── src/
├── Output (created after running)
│   └── test-results.txt                      ← Test results go here
└── Other project files
```

---

## ⚙️ Prerequisites

Before running tests:

- [ ] Node.js installed (v18+): `node --version`
- [ ] npm available (v8+): `npm --version`
- [ ] Working directory: `c:\Users\mathankumar.n\Downloads\HST_IDP`
- [ ] Can see `jest.config.cjs` in project root
- [ ] Can see `tests/` folder with test files

---

## ✅ 5-Step Execution Plan

### Step 1: Prepare (1 minute)
```bash
# Verify prerequisites
node --version  # Should be v18+
npm --version   # Should be v8+

# Navigate to project
cd c:\Users\mathankumar.n\Downloads\HST_IDP
```

### Step 2: Execute (2-5 minutes)
```bash
# Run tests using preferred method
RUN_TESTS_HERE.cmd  # Easiest

# Or use another method from list above
```

### Step 3: Wait (varies)
- Watch console output
- Wait for "Test Suites:" line to appear
- Tests complete when console shows exit code (0 or non-zero)

### Step 4: Examine (5 minutes)
```bash
# Open output file in any text editor
# File: test-results.txt

# Or view in terminal
type test-results.txt  # Windows
cat test-results.txt   # Linux/Mac
```

### Step 5: Analyze (10+ minutes)
```bash
# Use TEST_RESULTS_TEMPLATE.md to document findings
# Record all failures with suite names, test names, and error messages
```

---

## 🆘 Troubleshooting Quick Reference

| Problem | Solution |
|---------|----------|
| npm not found | Install Node.js from nodejs.org |
| File opens in editor | Use Command Prompt or PowerShell to execute |
| Cannot find module | Run `npm ci` to install dependencies |
| test-results.txt not created | Check folder permissions, try manual: `npm run test:run > test-results.txt 2>&1` |
| Tests hang/timeout | Increase testTimeout in jest.config.cjs or run individual suite |
| PowerShell execution blocked | Run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` |

---

## 🎓 Key Concepts

### Test Structure
- **Location:** `tests/` directory (mirrors `src/`)
- **Pattern:** `**/*.test.ts`, `**/*.test.tsx`
- **Environment:** jsdom (browser-like DOM in Node.js)

### Test Organization by Component Type
- **Pages:** `tests/pages/*/`
- **Components:** `tests/components/*/`
- **Services:** `tests/services/*/`
- **Utils:** `tests/utils/*/`

### Configuration Files (Don't modify)
- **jest.config.cjs** - Main Jest settings
- **tests/setup.ts** - Test environment setup
- **package.json** - npm scripts

---

## 📞 Reference Commands

```bash
# Single test run (what we use)
npm run test:run

# Watch mode (re-runs on file changes)
npm run test

# With coverage report
npm run test:coverage

# Run specific file
npx jest tests/path/to/file.test.tsx

# Run tests matching pattern
npx jest --testNamePattern="pattern"

# Verbose output
npx jest --verbose

# Generate HTML coverage report
npm run test:coverage
# Then open: coverage/index.html
```

---\n\n## 📝 Test Execution Checklist\n\n- [ ] Node.js installed and accessible\n- [ ] npm installed and accessible\n- [ ] Project directory is correct\n- [ ] Chosen execution method from list above\n- [ ] Ready to run tests\n- [ ] Will save output to `test-results.txt`\n- [ ] Will analyze results using `TEST_RESULTS_TEMPLATE.md`\n\n---\n\n## 🎯 Success Criteria\n\nAfter following this guide, you will have:\n\n✅ Executed Jest test suite  \n✅ Captured ALL output to `test-results.txt`  \n✅ Identified total test suites (passed/failed)  \n✅ Identified total tests (passed/failed/skipped)  \n✅ Listed exact names of failing test suites  \n✅ Listed exact test names for each failure  \n✅ Captured error messages and stack traces  \n✅ Analyzed results using provided templates  \n\n---\n\n## 📌 Important Notes\n\n1. **All Mocks Pre-configured**: aws-amplify, assets, etc. are already mocked (see `tests/setup.ts`)\n2. **Path Aliases Work**: @components, @services, etc. all properly configured\n3. **No Manual Setup Needed**: Just run tests, results appear immediately\n4. **Coverage Available**: Use `npm run test:coverage` for detailed coverage reports\n5. **CI/CD Compatible**: Same tests run in `.gitlab-ci.yml` pipeline\n\n---\n\n## 🔗 Navigation\n\n- **Quick Start:** See \"🚀 Quickest Method\" above\n- **Detailed Guide:** See `TEST_EXECUTION_INSTRUCTIONS.md`\n- **Analysis Template:** See `TEST_RESULTS_TEMPLATE.md`\n- **Full Overview:** See `JEST_TEST_EXECUTION_SUMMARY.md`\n- **This Reference:** You're reading it!\n\n---\n\n## ✨ What You Can Do Now\n\n1. **Run Tests** - 5 different methods to choose from\n2. **Capture Output** - Complete output saved to file\n3. **Analyze Results** - Provided templates and guides\n4. **Debug Failures** - Stack traces point to exact locations\n5. **Fix Issues** - Detailed error information provided\n6. **Verify Fixes** - Re-run tests quickly\n\n---\n\n## 🎓 Learning Resources\n\n- Jest Documentation: https://jestjs.io/\n- React Testing Library: https://testing-library.com/react\n- Project CI/CD: See `.gitlab-ci.yml` (unit_test job)\n- Project Config: See `jest.config.cjs`\n\n---\n\n## 🏁 Final Steps\n\n1. **Now:** Choose an execution method from \"📋 All Available Execution Methods\" above\n2. **Run:** Execute the command or script\n3. **Wait:** 1-5 minutes for tests to complete\n4. **Review:** Open `test-results.txt`\n5. **Analyze:** Use `TEST_RESULTS_TEMPLATE.md`\n6. **Report:** Document findings\n7. **Fix:** Address issues starting with critical priority\n8. **Verify:** Re-run tests to confirm fixes\n\n---\n\n**Status:** ✅ Complete and Ready  \n**Version:** 1.0  \n**Last Updated:** 2024  \n**Project:** IDP English Test - Test Taker Portal (iet-ui-testtaker)  \n**Framework:** Jest 29.7 + React Testing Library 14.1  \n\n**Let's get started! 🚀**\n", "text"}