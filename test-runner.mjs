import { execSync } from 'child_process';
import { writeFileSync } from 'fs';

async function runTests() {
  try {
    console.log('Starting Jest test run...');
    const output = execSync('npm run test:run 2>&1', {
      encoding: 'utf8',
      cwd: process.cwd(),
      maxBuffer: 50 * 1024 * 1024
    });
    
    writeFileSync('jest-results.txt', output);
    console.log('Results saved to jest-results.txt');
    
    // Print last 5000 chars
    console.log('\n--- Test Results (last 5000 chars) ---\n');
    console.log(output.slice(-5000));
  } catch (err) {
    const output = (err.stdout || err.message || '').toString();
    const stderr = (err.stderr || '').toString();
    const combined = output + '\n\n--- STDERR ---\n' + stderr;
    
    writeFileSync('jest-results.txt', combined);
    console.log('Results saved to jest-results.txt (with errors)');
    console.log('\n--- Test Results (last 5000 chars) ---\n');
    console.log(combined.slice(-5000));
  }
}

runTests();
