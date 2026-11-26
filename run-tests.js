const { spawn } = require('child_process');

// Run useAuth tests
const useAuthTest = spawn('npx', ['jest', 'src/hooks/useAuth.test.tsx'], {
  stdio: 'inherit',
  shell: true
});

useAuthTest.on('close', (code) => {
  console.log(`useAuth tests exited with code ${code}`);
  process.exit(code);
});
