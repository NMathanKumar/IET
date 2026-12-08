#!/usr/bin/env node

/**
 * Direct test runner that captures Jest output completely
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const workDir = 'c:\\Users\\mathankumar.n\\Downloads\\HST_IDP';
const outputFile = path.join(workDir, 'test-results.txt');

console.log('='.repeat(60));
console.log('Jest Test Runner - Capturing Complete Output');
console.log('='.repeat(60));
console.log(`Working Directory: ${workDir}`);
console.log(`Output File: ${outputFile}`);
console.log(`Timestamp: ${new Date().toISOString()}`);
console.log('='.repeat(60));

try {
  // Change to working directory
  process.chdir(workDir);
  
  // Run Jest with test:run command
  console.log('\nExecuting: npm run test:run\n');
  
  const output = execSync('npm run test:run', {
    encoding: 'utf-8',
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 10 * 1024 * 1024 // 10MB buffer
  });
  
  // Write output to file
  fs.writeFileSync(outputFile, output, 'utf-8');
  
  console.log(output);
  console.log('\n' + '='.repeat(60));
  console.log(`✓ Test output captured to: ${outputFile}`);
  console.log('='.repeat(60));
  
} catch (error) {
  // Jest failures don't throw; capture stderr and stdout
  let fullOutput = '';
  
  if (error.stdout) {
    fullOutput += error.stdout.toString();
  }
  if (error.stderr) {
    fullOutput += '\n\n=== STDERR ===\n' + error.stderr.toString();
  }
  if (error.message) {
    fullOutput += '\n\n=== ERROR ===\n' + error.message;
  }
  
  // Write whatever we got
  fs.writeFileSync(outputFile, fullOutput, 'utf-8');
  
  console.log(fullOutput);
  console.log('\n' + '='.repeat(60));
  console.log(`✓ Test output (with errors) captured to: ${outputFile}`);
  console.log(`Exit Code: ${error.code || 'unknown'}`);
  console.log('='.repeat(60));
}
