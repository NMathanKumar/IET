const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

try {
  const projectRoot = 'c:\\Users\\mathankumar.n\\Downloads\\HST_IDP';
  process.chdir(projectRoot);
  
  console.log('Running tests...');
  const output = execSync('npm run test:run', { 
    encoding: 'utf-8',
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 10 * 1024 * 1024
  });
  
  const resultsFile = path.join(projectRoot, 'test-results.txt');
  fs.writeFileSync(resultsFile, output, 'utf-8');
  console.log(`Test results saved to ${resultsFile}`);
} catch (error) {
  const resultsFile = path.join('c:\\Users\\mathankumar.n\\Downloads\\HST_IDP', 'test-results.txt');
  const output = error.stdout ? error.stdout.toString() : '';
  const errorMsg = error.stderr ? error.stderr.toString() : '';
  const fullOutput = output + '\n\nSTDERR:\n' + errorMsg;
  fs.writeFileSync(resultsFile, fullOutput, 'utf-8');
  console.log(`Test results (with errors) saved to ${resultsFile}`);
  console.log('Error:', error.message);
  process.exit(1);
}
