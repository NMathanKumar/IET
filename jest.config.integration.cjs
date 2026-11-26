/**
 * Jest configuration for integration tests.
 *
 * Used ONLY for integration tests against the real DEV environment.
 * Run with: npm run test:integration
 *
 * Integration tests:
 * - Run against real AWS Cognito and Enrolment Service API
 * - Require valid test credentials in environment variables
 * - Are EXCLUDED from normal unit test runs (jest.config.cjs only looks in src/)
 */
const unit = require('./jest.config.cjs');

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node', // API tests, not jsdom
  roots: ['<rootDir>/tests/integration'],
  testMatch: ['**/*.test.ts'],
  // Load .env.development and .env.test-integration into process.env first
  setupFiles: ['<rootDir>/tests/integration/loadEnv.cjs'],
  // Initialize Amplify and verify DEV config
  setupFilesAfterEnv: ['<rootDir>/tests/integration/setup.ts'],
  transform: unit.transform,
  moduleNameMapper: unit.moduleNameMapper,
  testTimeout: 30000, // Integration tests may be slower (applies to hooks too)
};
