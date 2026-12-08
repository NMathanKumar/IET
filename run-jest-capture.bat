@echo off
cd c:\Users\mathankumar.n\Downloads\HST_IDP
npm run test:run > test-results.txt 2>&1
type test-results.txt
