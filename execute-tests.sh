#!/bin/bash

# Jest Test Execution Script
# This script runs npm test:run and captures all output to test-results.txt

set -e

WORK_DIR="c:\Users\mathankumar.n\Downloads\HST_IDP"
OUTPUT_FILE="$WORK_DIR/test-results.txt"

echo "=========================================="
echo "Jest Test Execution"
echo "=========================================="
echo "Working Directory: $WORK_DIR"
echo "Output File: $OUTPUT_FILE"
echo "Timestamp: $(date -u +'%Y-%m-%dT%H:%M:%SZ')"
echo "=========================================="
echo ""

# Change to working directory
cd "$WORK_DIR"

# Run npm test:run and capture output
echo "Executing: npm run test:run"
echo ""

# Execute command, capturing all output
npm run test:run 2>&1 | tee "$OUTPUT_FILE"

# Print completion message
echo ""
echo "=========================================="
echo "✓ Test execution complete"
echo "Output saved to: $OUTPUT_FILE"
echo "=========================================="
