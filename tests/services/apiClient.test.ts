/**
 * API Client Tests
 */

import {
  apiRequest,
  apiRequestWithBaseUrl,
  apiGet,
  apiPost,
  apiPut,
  apiPatch,
  apiDelete,
  setAuthToken,
  clearAuthToken,
  getAuthToken,
  getCurrentAmplifyAccessToken,
  ApiError,
} from '@services/apiClient';
import { fetchAuthSession, type AuthSession, type JWT } from 'aws-amplify/auth';

// Helper to create a mock JWT token
// AWS Amplify's JWT.toString() returns the full JWT string (header.payload.signature)
function createMockJWT(): JWT {
  const mockJwtString =
    'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ0ZXN0LXVzZXIifQ.test-signature';
  return {
    toString: () => mockJwtString,
  } as JWT;
}

// Mock environment variables
process.env.VITE_API_BASE_URL = 'http://localhost:8080';

// NOTE: aws-amplify/auth is already mocked in tests/setup.ts
// We just use jest.mocked(fetchAuthSession) to control it per-test

// Mock fetch globally by replacing the global fetch
const mockFetch = jest.fn();
const originalFetch = globalThis.fetch;

describe('apiClient', () => {
  beforeEach(() => {
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    mockFetch.mockReset();
    // Default: fetchAuthSession returns no tokens (unauthenticated)
    jest.mocked(fetchAuthSession).mockResolvedValue({} as AuthSession);
    clearAuthToken();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('setAuthToken / getAuthToken / clearAuthToken', () => {
    it('sets auth token', () => {
      setAuthToken('test-token-123');
      expect(getAuthToken()).toBe('test-token-123');
    });

    it('gets auth token', () => {
      setAuthToken('my-token');
      expect(getAuthToken()).toBe('my-token');
    });

    it('clears auth token', () => {
      setAuthToken('some-token');
      clearAuthToken();
      expect(getAuthToken()).toBeNull();
    });
  });

  describe('apiRequest', () => {
    const mockData = { id: 1, name: 'Test Product' };
    const mockError = { message: 'Not found' };

    it('makes GET request with correct method', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockData), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const result = await apiRequest('/products', 'GET');

      expect(result.data).toEqual(mockData);
      expect(result.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ method: 'GET' })
      );
    });

    it('makes POST request with body', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const result = await apiRequest('/products', 'POST', { name: 'New Product' });

      expect(result.data).toEqual({ success: true });
      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ name: 'New Product' }),
        })
      );
    });

    it('makes PUT request with body', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ updated: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const result = await apiPut('/products/1', { name: 'Updated Product' });

      expect(result.data).toEqual({ updated: true });
      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ name: 'Updated Product' }),
        })
      );
    });

    it('makes PATCH request with body', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ patched: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const result = await apiPatch('/products/1', { price: 29.99 });

      expect(result.data).toEqual({ patched: true });
      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ price: 29.99 }),
        })
      );
    });

    it('makes DELETE request', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(null, {
          status: 204,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const result = await apiDelete('/products/1');

      expect(result.data).toBeUndefined();
      expect(result.status).toBe(204);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ method: 'DELETE' })
      );
    });

    it('includes Authorization header when Amplify token is available', async () => {
      jest.mocked(fetchAuthSession).mockResolvedValueOnce({
        tokens: { accessToken: createMockJWT() },
      } as AuthSession);
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockData), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiGet('/products');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer ' + createMockJWT().toString(),
          }),
        })
      );
    });

    it('includes Authorization header when fallback token is set (deprecated)', async () => {
      jest.mocked(fetchAuthSession).mockResolvedValueOnce({} as AuthSession);
      setAuthToken('my-bearer-token');
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockData), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiGet('/products');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-bearer-token',
          }),
        })
      );
    });

    it('prefers Amplify token over fallback token', async () => {
      const mockToken = createMockJWT();
      jest.mocked(fetchAuthSession).mockResolvedValueOnce({
        tokens: { accessToken: mockToken },
      } as AuthSession);
      setAuthToken('fallback-token');
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockData), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiGet('/products');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer ' + mockToken.toString(),
          }),
        })
      );
    });

    it('does not include Authorization header when no token is available', async () => {
      jest.mocked(fetchAuthSession).mockResolvedValueOnce({} as AuthSession);
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockData), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiGet('/products');

      const fetchCall = mockFetch.mock.calls[0];
      const headers = fetchCall[1]?.headers as Record<string, string>;

      expect(headers).not.toHaveProperty('Authorization');
    });

    it('sets Content-Type header (no token)', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockData), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiGet('/products');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
          }),
        })
      );
    });

    it('sets Content-Type header', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockData), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiGet('/products');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
          }),
        })
      );
    });

    it('throws ApiError for HTTP errors', async () => {
      mockFetch.mockResolvedValue(
        new Response(JSON.stringify(mockError), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const promise = apiGet('/products');

      await expect(promise).rejects.toBeInstanceOf(ApiError);
      await expect(promise).rejects.toThrow('Not found');
    });

    it('preserves structured PURCHASE_LIMIT_REACHED fields on 409 ApiError', async () => {
      const limitBody = {
        title: 'Test purchase limit reached',
        code: 'PURCHASE_LIMIT_REACHED',
        nextEligibleAt: '2026-12-27T04:15:00.000Z',
        message:
          "You've reached the limit of 5 test purchases within 30 days. You can purchase another test from {nextEligibleAt}.",
      };

      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(limitBody), {
          status: 409,
          statusText: 'Conflict',
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await expect(apiPost('/test-takers/v1/me/enrolments', { productId: 'p1' })).rejects.toMatchObject({
        status: 409,
        code: 'PURCHASE_LIMIT_REACHED',
        title: 'Test purchase limit reached',
        nextEligibleAt: '2026-12-27T04:15:00.000Z',
        message: limitBody.message,
      });
    });

    it('preserves structured validationErrors on 400 ValidationError responses', async () => {
      const validationBody = {
        errors: ['productId: Required', 'Unrecognized key: "country"'],
      };

      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(validationBody), {
          status: 400,
          statusText: 'Bad Request',
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await expect(apiPost('/test-takers/v1/me/enrolments', {})).rejects.toMatchObject({
        status: 400,
        validationErrors: validationBody.errors,
      });
    });

    it('preserves structured imageProblems on 422 UnreadableDocumentError responses', async () => {
      const unreadableBody = {
        message: 'The document could not be read',
        imageProblems: ['GLARE', 'BLUR'],
      };

      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(unreadableBody), {
          status: 422,
          statusText: 'Unprocessable Entity',
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await expect(
        apiRequestWithBaseUrl('/test-takers/v1/me/identity-verifications', 'https://idv.example.com', 'POST', {
          enrolmentId: 'e1',
          uploadId: 'u1',
        })
      ).rejects.toMatchObject({
        status: 422,
        message: 'The document could not be read',
        imageProblems: ['GLARE', 'BLUR'],
      });
    });

    it('throws 408 ApiError when a request times out via AbortError', async () => {
      const abortErr = Object.assign(new Error('The operation was aborted'), { name: 'AbortError' });
      mockFetch.mockRejectedValueOnce(abortErr);

      await expect(
        apiRequestWithBaseUrl('/test-takers/v1/me/identity-verifications', 'https://idv.example.com', 'POST', {})
      ).rejects.toMatchObject({
        status: 408,
        statusText: 'Request Timeout',
      });
    });

    it('throws 408 ApiError when response body parsing stalls past timeoutMs', async () => {
      jest.useFakeTimers();
      try {
        const stalledResponse = {
          status: 200,
          statusText: 'OK',
          headers: new Headers({ 'content-type': 'application/json' }),
          clone() {
            return this;
          },
          json: () => new Promise(() => {}),
        } as unknown as Response;
        mockFetch.mockResolvedValueOnce(stalledResponse);

        const promise = apiRequestWithBaseUrl(
          '/test-takers/v1/me/identity-verifications',
          'https://idv.example.com',
          'POST',
          {},
          { timeoutMs: 100 }
        );

        const assertion = expect(promise).rejects.toMatchObject({
          status: 408,
          statusText: 'Request Timeout',
        });

        await jest.advanceTimersByTimeAsync(100);
        await assertion;
      } finally {
        jest.useRealTimers();
      }
    });

    it('throws ApiError for network failures', async () => {
      mockFetch.mockRejectedValue(new Error('Network error'));

      const promise = apiGet('/products');

      await expect(promise).rejects.toBeInstanceOf(ApiError);
      await expect(promise).rejects.toThrow(
        'Network request failed. Please check your connection.'
      );
    });

    it('handles non-JSON responses gracefully', async () => {
      mockFetch.mockResolvedValue(
        new Response('Plain text response', {
          status: 200,
          headers: { 'Content-Type': 'text/plain' },
        })
      );

      const promise = apiGet('/products');

      await expect(promise).rejects.toBeInstanceOf(ApiError);
      await expect(promise).rejects.toThrow(
        'Expected JSON response but content-type is not application/json'
      );
    });
  });

  describe('apiGet', () => {
    it('is a GET shortcut', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiGet('/products');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ method: 'GET' })
      );
    });
  });

  describe('apiPost', () => {
    it('is a POST shortcut with body', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ created: true }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiPost('/products', { name: 'Test' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ name: 'Test' }),
        })
      );
    });
  });

  describe('apiPut', () => {
    it('is a PUT shortcut with body', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ updated: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiPut('/products/1', { name: 'Updated' });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ name: 'Updated' }),
        })
      );
    });
  });

  describe('apiPatch', () => {
    it('is a PATCH shortcut with body', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ patched: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      await apiPatch('/products/1', { price: 19.99 });

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          method: 'PATCH',
          body: JSON.stringify({ price: 19.99 }),
        })
      );
    });
  });

  describe('apiDelete', () => {
    it('is a DELETE shortcut', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(null, {
          status: 204,
        })
      );

      await apiDelete('/products/1');

      expect(mockFetch).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ method: 'DELETE' })
      );
    });
  });

  describe('apiRequestWithBaseUrl', () => {
    it('throws when baseUrl is empty', async () => {
      await expect(apiRequestWithBaseUrl('/health', '', 'GET')).rejects.toThrow(
        'baseUrl is required'
      );
    });

    it('normalizes slashes and calls custom base URL with Bearer token', async () => {
      const mockToken = createMockJWT();
      jest.mocked(fetchAuthSession).mockResolvedValueOnce({
        tokens: { accessToken: mockToken },
      } as AuthSession);
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

      const res = await apiRequestWithBaseUrl<{ ok: boolean }>(
        '/test-takers/v1/me/identity-verification-uploads',
        'https://idv.example.com///',
        'POST',
        { enrolmentId: 'enrol-1' }
      );

      expect(res.data).toEqual({ ok: true });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://idv.example.com/test-takers/v1/me/identity-verification-uploads',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ enrolmentId: 'enrol-1' }),
          headers: expect.objectContaining({
            Authorization: `Bearer ${mockToken.toString()}`,
          }),
        })
      );
    });
  });

  describe('getCurrentAmplifyAccessToken', () => {
    it('returns access token from Amplify session', async () => {
      const mockToken = createMockJWT();
      jest.mocked(fetchAuthSession).mockResolvedValueOnce({
        tokens: { accessToken: mockToken },
      } as AuthSession);

      const token = await getCurrentAmplifyAccessToken();

      expect(token).toBe(mockToken.toString());
    });

    it('returns null when no session tokens exist', async () => {
      jest.mocked(fetchAuthSession).mockResolvedValueOnce({} as AuthSession);

      const token = await getCurrentAmplifyAccessToken();

      expect(token).toBeNull();
    });

    it('returns null when fetchAuthSession fails', async () => {
      jest.mocked(fetchAuthSession).mockRejectedValueOnce(new Error('Session not available'));

      const token = await getCurrentAmplifyAccessToken();

      expect(token).toBeNull();
    });
  });
});
