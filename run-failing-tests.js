#!/usr/bin/env node
/**
 * Run failing test suites and capture output to file
 */
const { execSync } = require('child_process');
const fs = require('fs');

try {
  console.log('Running Jest tests...');
  const result = execSync('npm run test:run -- --verbose 2>&1', {
    cwd: 'c:\\Users\\mathankumar.n\\Downloads\\HST_IDP',
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024
  });
  
  fs.writeFileSync('jest-output.txt', result, 'utf8');
  console.log('Test output written to jest-output.txt');
  console.log(result.substring(0, 2000)); // Print first 2000 chars
} catch (err) {
  const output = err.stdout ? err.stdout.toString() : '';
  const error = err.stderr ? err.stderr.toString() : '';
  const combined = output + '\n' + error;
  
  fs.writeFileSync('jest-output.txt', combined, 'utf8');
  console.log('Test output (with errors) written to jest-output.txt');
  console.log(combined.substring(0, 2000));
  process.exit(err.status || 1);
}
