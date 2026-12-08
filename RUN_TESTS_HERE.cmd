@echo off
REM Batch file to run Jest tests and capture output
REM Working Directory: c:\Users\mathankumar.n\Downloads\HST_IDP

setlocal enabledelayedexpansion

set WORK_DIR=c:\Users\mathankumar.n\Downloads\HST_IDP
set OUTPUT_FILE=%WORK_DIR%\test-results.txt

echo.
echo ==========================================================
echo Jest Test Execution - Capturing Complete Output
echo ==========================================================
echo Working Directory: %WORK_DIR%
echo Output File: %OUTPUT_FILE%
echo Timestamp: %date% %time%
echo ==========================================================
echo.

REM Change to working directory
cd /d %WORK_DIR%

REM Check if npm is available
where npm >nul 2>nul
if %errorlevel% neq 0 (
    echo ERROR: npm not found. Please ensure Node.js is installed.
    exit /b 1
)

echo Executing: npm run test:run
echo.

REM Run npm test:run and redirect output to file
npm run test:run > "%OUTPUT_FILE%" 2>&1

REM Capture exit code
set EXIT_CODE=%errorlevel%

REM Display the output file
type "%OUTPUT_FILE%"

echo.
echo ==========================================================
echo Test Execution Complete
echo ==========================================================
echo Output saved to: %OUTPUT_FILE%
echo Exit Code: %EXIT_CODE%
echo ==========================================================
echo.

endlocal
exit /b %EXIT_CODE%
