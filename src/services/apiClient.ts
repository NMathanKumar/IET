/**
 * API Client
 * Reusable HTTP client using native fetch
 */

import { fetchAuthSession } from 'aws-amplify/auth';

// Global auth token (optional, Bearer token) - DEPRECATED: Use Amplify auth session instead
let authToken: string | null = null;

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiRequestInit extends RequestInit {
  headers?: HeadersInit;
  body?: BodyInit | null;
}

export interface ApiResponse<T = unknown> {
  data?: T;
  error?: ApiError;
  status: number;
  statusText: string;
}

export interface ApiErrorPayload {
  message?: string;
  code?: string;
  title?: string;
  nextEligibleAt?: string;
  errors?: string[];
  imageProblems?: string[];
  [key: string]: unknown;
}

export class ApiError extends Error {
  public readonly code?: string;
  public readonly title?: string;
  public readonly nextEligibleAt?: string;
  public readonly validationErrors?: string[];
  public readonly imageProblems?: string[];

  constructor(
    public readonly status: number,
    public readonly statusText: string,
    public readonly message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'ApiError';

    if (typeof details === 'object' && details !== null) {
      const payload = details as Record<string, unknown>;
      if (typeof payload.code === 'string') {
        this.code = payload.code;
      }
      if (typeof payload.title === 'string') {
        this.title = payload.title;
      }
      if (typeof payload.nextEligibleAt === 'string') {
        this.nextEligibleAt = payload.nextEligibleAt;
      }
      if (Array.isArray(payload.errors)) {
        const errors = payload.errors.filter((item): item is string => typeof item === 'string');
        if (errors.length > 0) {
          this.validationErrors = errors;
        }
      }
      if (Array.isArray(payload.imageProblems)) {
        const problems = payload.imageProblems.filter(
          (item): item is string => typeof item === 'string'
        );
        if (problems.length > 0) {
          this.imageProblems = problems;
        }
      }
    }
  }
}

/**
 * DEPRECATED: Set the Bearer token for authenticated requests
 * Use fetchAuthSession() from aws-amplify/auth instead
 */
export function setAuthToken(token: string): void {
  authToken = token;
}

/**
 * DEPRECATED: Clear the Bearer token
 * Use clearAuthToken() for backwards compatibility, but prefer Amplify auth session
 */
export function clearAuthToken(): void {
  authToken = null;
}

/**
 * DEPRECATED: Get the current Bearer token
 * Prefer getCurrentAmplifyAccessToken() for Amplify v6 integration
 */
export function getAuthToken(): string | null {
  return authToken;
}

/**
 * Get the current access token from Amplify auth session
 * Returns null if no session exists or token is unavailable
 */
export async function getCurrentAmplifyAccessToken(): Promise<string | null> {
  try {
    const session = await fetchAuthSession();
    return session.tokens?.accessToken?.toString() ?? null;
  } catch (error) {
    // Session not available or fetch failed - return null for public requests
    return null;
  }
}

/**
 * Build the full URL for an API endpoint
 */
function buildUrl(path: string): string {
  // Get VITE_API_BASE_URL from import.meta.env (Vite) or process.env (Node test)
  // For test environments, we allow missing config to throw a clear error
  const baseUrl = import.meta.env?.VITE_API_BASE_URL;

  if (!baseUrl) {
    throw new Error(
      'VITE_API_BASE_URL is not configured. ' + 'Set it in environment or mock it in tests.'
    );
  }

  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.replace(/^\/+/, '');
  return `${normalizedBase}/${normalizedPath}`;
}

/**
 * Check for HTTP error status codes
 */
function isSuccessStatus(status: number): boolean {
  return status >= 200 && status < 300;
}

function createTimeoutError(cause?: unknown): ApiError {
  return new ApiError(
    408,
    'Request Timeout',
    'The request timed out. Please check your connection and try again.',
    cause
  );
}

async function withAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) {
    return promise;
  }
  if (signal.aborted) {
    throw createTimeoutError(signal.reason);
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createTimeoutError(signal.reason));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

/**
 * Parse JSON response safely
 */
async function parseJsonResponse<T>(response: Response, signal?: AbortSignal): Promise<T> {
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    try {
      return await withAbortSignal(response.json() as Promise<T>, signal);
    } catch (error) {
      if (error instanceof ApiError && error.status === 408) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw createTimeoutError(error);
      }
      throw new ApiError(
        response.status,
        response.statusText,
        'Failed to parse JSON response',
        error
      );
    }
  }
  throw new ApiError(
    response.status,
    response.statusText,
    'Expected JSON response but content-type is not application/json'
  );
}

export interface RequestOptions {
  timeoutMs?: number;
}

/**
 * Core request logic shared by all request variants
 * Handles authentication, timeout, error handling, and response parsing
 */
async function performRequest<T = unknown>(
  url: string,
  method: HttpMethod,
  body?: unknown,
  options?: RequestOptions
): Promise<ApiResponse<T>> {
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };

  // Get token from Amplify auth session (preferred) or fall back to global token
  const amplifyToken = await getCurrentAmplifyAccessToken();
  const fallbackToken = authToken; // DEPRECATED: global token

  const accessToken = amplifyToken ?? fallbackToken;

  // Add Bearer token if available
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  const timeoutMs = options?.timeoutMs;
  const controller = typeof timeoutMs === 'number' && timeoutMs > 0 ? new AbortController() : null;
  const timeoutId =
    controller && typeof timeoutMs === 'number'
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

  const requestInit: ApiRequestInit = {
    method,
    headers,
    body: body !== undefined && body !== null ? JSON.stringify(body) : undefined,
    ...(controller ? { signal: controller.signal } : {}),
  };

  try {
    let response: Response;

    try {
      response = await fetch(url, requestInit);
    } catch (networkError) {
      if (networkError instanceof Error && networkError.name === 'AbortError') {
        throw createTimeoutError(networkError);
      }
      throw new ApiError(
        0,
        'Network Error',
        'Network request failed. Please check your connection.',
        networkError
      );
    }

    // Handle 201/204 No Content - no body to parse
    if (response.status === 204 || response.status === 201) {
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        try {
          const responseClone = response.clone();
          const text = await withAbortSignal(responseClone.text(), controller?.signal);
          if (text) {
            const jsonData = JSON.parse(text);
            return {
              data: jsonData as T,
              status: response.status,
              statusText: response.statusText,
            };
          }
        } catch (parseErr) {
          if (parseErr instanceof ApiError && parseErr.status === 408) {
            throw parseErr;
          }
          if (parseErr instanceof Error && parseErr.name === 'AbortError') {
            throw createTimeoutError(parseErr);
          }
          // Could not parse response body
        }
      }

      return {
        data: undefined,
        status: response.status,
        statusText: response.statusText,
      };
    }

    const responseClone = response.clone();
    let responseJson: T | undefined;
    let parseError: Error | undefined;

    try {
      responseJson = await parseJsonResponse<T>(responseClone, controller?.signal);
    } catch (err) {
      if (err instanceof ApiError && err.status === 408) {
        throw err;
      }
      parseError = err as Error;
    }

    if (parseError) {
      // For error responses, include the raw text for debugging
      const text = await withAbortSignal(responseClone.text(), controller?.signal);
      throw new ApiError(response.status, response.statusText, parseError.message, text);
    }

    if (!isSuccessStatus(response.status)) {
      const payload =
        typeof responseJson === 'object' && responseJson !== null
          ? (responseJson as Record<string, unknown>)
          : undefined;
      const rawMessage = payload?.message;
      const rawErrors = Array.isArray(payload?.errors)
        ? payload.errors.filter((item): item is string => typeof item === 'string')
        : [];

      const resolvedMessage =
        typeof rawMessage === 'string' && rawMessage.length > 0
          ? rawMessage
          : rawErrors.length > 0
            ? rawErrors.join('; ')
            : response.statusText || 'An error occurred';

      throw new ApiError(response.status, response.statusText, resolvedMessage, responseJson);
    }

    return {
      data: responseJson,
      status: response.status,
      statusText: response.statusText,
    };
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}

/**
 * Make an authenticated HTTP request using default VITE_API_BASE_URL
 */
export async function apiRequest<T = unknown>(
  path: string,
  method: HttpMethod = 'GET',
  body?: unknown
): Promise<ApiResponse<T>> {
  const url = buildUrl(path);
  return performRequest<T>(url, method, body);
}

const DEFAULT_CUSTOM_BASE_TIMEOUT_MS = 30_000;

/**
 * Make an authenticated HTTP request to a custom base URL
 * Used for services with dedicated API endpoints (e.g., Identity Verification)
 */
export async function apiRequestWithBaseUrl<T = unknown>(
  path: string,
  baseUrl: string,
  method: HttpMethod = 'GET',
  body?: unknown,
  options?: RequestOptions
): Promise<ApiResponse<T>> {
  if (!baseUrl) {
    throw new Error('baseUrl is required');
  }

  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.replace(/^\/+/, '');
  const url = `${normalizedBase}/${normalizedPath}`;

  return performRequest<T>(url, method, body, {
    timeoutMs: options?.timeoutMs ?? DEFAULT_CUSTOM_BASE_TIMEOUT_MS,
  });
}

/**
 * GET request helper
 */
export async function apiGet<T = unknown>(path: string): Promise<ApiResponse<T>> {
  return apiRequest<T>(path, 'GET');
}

/**
 * POST request helper
 */
export async function apiPost<T = unknown>(path: string, body?: unknown): Promise<ApiResponse<T>> {
  return apiRequest<T>(path, 'POST', body);
}

/**
 * PUT request helper
 */
export async function apiPut<T = unknown>(path: string, body?: unknown): Promise<ApiResponse<T>> {
  return apiRequest<T>(path, 'PUT', body);
}

/**
 * PATCH request helper
 */
export async function apiPatch<T = unknown>(path: string, body?: unknown): Promise<ApiResponse<T>> {
  return apiRequest<T>(path, 'PATCH', body);
}

/**
 * DELETE request helper
 */
export async function apiDelete<T = unknown>(path: string): Promise<ApiResponse<T>> {
  return apiRequest<T>(path, 'DELETE');
}
