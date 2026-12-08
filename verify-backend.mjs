#!/usr/bin/env node

/**
 * Manual backend connectivity verification
 * Tests identity verification API endpoints without Jest
 */

const API_BASE_URL = 'https://noegb3b77c.execute-api.ap-southeast-1.amazonaws.com/personal';

async function testHealthEndpoint() {
  console.log('\n=== Testing Health Endpoint ===');
  try {
    const response = await fetch(`${API_BASE_URL}/public/v1/health`);
    console.log(`Status: ${response.status}`);
    const data = await response.json();
    console.log('Response:', JSON.stringify(data, null, 2));
    return response.status === 200;
  } catch (error) {
    console.error('Error:', error.message);
    return false;
  }
}

async function testUploadFormsEndpoint() {
  console.log('\n=== Testing Upload Forms Endpoint (without token) ===');
  try {
    const response = await fetch(
      `${API_BASE_URL}/test-takers/v1/me/identity-verification-uploads`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enrolmentId: 'test-123' }),
      }
    );
    console.log(`Status: ${response.status}`);
    const data = await response.json();
    console.log('Response:', JSON.stringify(data, null, 2));
    // Should be 401 (unauthorized) since no token provided
    return response.status === 401;
  } catch (error) {
    console.error('Error:', error.message);
    return false;
  }
}

async function testVerificationEndpoint() {
  console.log('\n=== Testing Verification Endpoint (without token) ===');
  try {
    const response = await fetch(
      `${API_BASE_URL}/test-takers/v1/me/identity-verifications`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enrolmentId: 'test-123',
          uploadId: 'test-456',
        }),
      }
    );
    console.log(`Status: ${response.status}`);
    const data = await response.json();
    console.log('Response:', JSON.stringify(data, null, 2));
    // Should be 401 (unauthorized) since no token provided
    return response.status === 401;
  } catch (error) {
    console.error('Error:', error.message);
    return false;
  }
}

async function main() {
  console.log('Identity Verification Backend Verification');
  console.log(`API Base URL: ${API_BASE_URL}`);

  const results = {
    health: await testHealthEndpoint(),
    uploadForms: await testUploadFormsEndpoint(),
    verification: await testVerificationEndpoint(),
  };

  console.log('\n=== Summary ===');
  console.log(`Health endpoint reachable: ${results.health ? '✓' : '✗'}`);
  console.log(`Upload forms endpoint reachable: ${results.uploadForms ? '✓' : '✗'}`);
  console.log(`Verification endpoint reachable: ${results.verification ? '✓' : '✗'}`);

  const allPassed = Object.values(results).every((r) => r);
  console.log(`\nOverall: ${allPassed ? '✓ Backend is reachable' : '✗ Backend unreachable'}`);
  process.exit(allPassed ? 0 : 1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
