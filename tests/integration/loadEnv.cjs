/**
 * Loads environment variables for integration tests (Jest `setupFiles`).
 *
 * Reads VITE_ variables from .env.development (Cognito / API config) and plain
 * test credentials from .env.test-integration (optional), then exposes them on
 * process.env for tests/integration/setup.ts.
 *
 * Both files are gitignored. Values are never logged.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

function loadEnvFile(fileName, { required }) {
  const filePath = path.join(ROOT, fileName);
  if (!fs.existsSync(filePath)) {
    const level = required ? 'Warning' : 'Info';
    console.warn(`[jest.config.integration] ${level}: ${fileName} not found at ${filePath}`);
    if (!required) {
      console.warn('[jest.config.integration] Integration tests will skip credential-based tests');
    }
    return;
  }

  fs.readFileSync(filePath, 'utf-8')
    .split('\n')
    .forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const [key, ...valueParts] = trimmed.split('=');
      if (key) {
        process.env[key] = valueParts.join('=');
      }
    });
  console.log(`[jest.config.integration] Loaded variables from ${fileName}`);
}

loadEnvFile('.env.development', { required: true });
loadEnvFile('.env.test-integration', { required: false });
