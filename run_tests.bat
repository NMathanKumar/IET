@echo off
cd /d "c:\Users\mathankumar.n\Downloads\HST_IDP"
npm run test:run > test-results.txt 2>&1
echo Test run complete
pause
