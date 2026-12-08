#!/bin/bash
cd /d c:\\Users\\mathankumar.n\\Downloads\\HST_IDP
npm run test:run 2>&1 | tee test-results.txt
echo "Tests completed"
