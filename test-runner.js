/**
 * Test runner script to execute Jest tests and write output to file
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const testCommands = [
  {
    name: 'Identity Verification Service Tests',
    cmd: 'npm run test:run -- tests/services/identityVerification/identityVerification.test.ts --no-coverage'
  },
  {
    name: 'CheckInIdentity Page Tests',
    cmd: 'npm run test:run -- tests/pages/CheckInIdentity.test.tsx --no-coverage'
  },
  {
    name: 'CheckInIdentity Status Tests',
    cmd: 'npm run test:run -- tests/pages/CheckInIdentity/CheckInIdentity.status.test.tsx --no-coverage'
  },
  {
    name: 'CheckInIdentity Camera UX Tests',
    cmd: 'npm run test:run -- tests/pages/CheckInIdentity/CheckInIdentity.camera-ux.test.tsx --no-coverage'
  },
  {
    name: 'All Tests with Coverage',
    cmd: 'npm run test:coverage -- --bail'
  }
];

let output = '';
output += '=== TEST RUN OUTPUT ===\n';
output += new Date().toISOString() + '\n\n';

for (const test of testCommands) {
  output += `\n${'='.repeat(60)}\n`;
  output += `Running: ${test.name}\n`;
  output += `Command: ${test.cmd}\n`;
  output += `${'='.repeat(60)}\n`;

  try {
    const result = execSync(test.cmd, {
      encoding: 'utf8',
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe']
    });
    output += result;
  } catch (err) {
    output += err.stdout || '';
    output += err.stderr || '';
    output += `\nExit code: ${err.status}\n`;
  }
}

// Write to file
fs.writeFileSync('test-output.log', output, 'utf8');
console.log('Test output written to test-output.log');
