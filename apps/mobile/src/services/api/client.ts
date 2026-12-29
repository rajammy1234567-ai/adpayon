import { API_BASE_URL, API_REQUEST_TIMEOUT_MS } from './config';
import { getRefreshToken, setRefreshToken, clearRefreshToken } from '../storage/secureStorage';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: any
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

// In-memory access token storage (Strict security: Access token is never persisted to disk/AsyncStorage)
let inMemoryAccessToken: string | null = null;

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

// Single-flight refresh coordination to prevent concurrent token rotation race conditions
let activeRefreshPromise: Promise<string | null> | null = null;
let sessionInvalidatedHandler: (() => void) | null = null;

export function registerSessionInvalidatedHandler(handler: () => void): void {
  sessionInvalidatedHandler = handler;
}

export interface RequestOptions extends RequestInit {
  requiresAuth?: boolean;
  skipRefreshOn401?: boolean;
}

export function isTransientConnectivityError(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500;
  }
  return false;
}

/**
 * Executes token refresh via single-flight promise.
 * Never clears persisted refresh tokens on transient network errors, timeouts, 429, or 5xx.
 * Clears tokens ONLY on definitive auth rejection (401/403/invalid token).
 */
export async function performTokenRefresh(): Promise<string | null> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const persistedRefreshToken = await getRefreshToken();
      if (!persistedRefreshToken) {
        return null;
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS);

      let response: Response;
      try {
        response = await fetch(`${API_BASE_URL}/auth/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refreshToken: persistedRefreshToken }),
          signal: controller.signal,
        });
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          throw new ApiError(408, 'REQUEST_TIMEOUT', 'Connection timed out while restoring your session.');
        }
        throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach AdPayOn server. Please check your internet connection.');
      } finally {
        clearTimeout(timeoutId);
      }

      if (response.status === 429 || response.status >= 500) {
        throw new ApiError(
          response.status,
          'TEMPORARY_UNAVAILABLE',
          'AdPayOn server is temporarily busy. Please try again in a moment.'
        );
      }

      if (!response.ok) {
        // Refresh token definitively rejected (401/403/400): revoked, expired, deleted, or reuse detected
        await clearRefreshToken();
        setAccessToken(null);
        sessionInvalidatedHandler?.();
        return null;
      }

      const data = (await response.json()) as {
        success: boolean;
        data?: {
          tokens: {
            accessToken: string;
            refreshToken: string;
          };
        };
      };

      if (data.data?.tokens) {
        const newAccessToken = data.data.tokens.accessToken;
        const newRefreshToken = data.data.tokens.refreshToken;
        setAccessToken(newAccessToken);
        await setRefreshToken(newRefreshToken);
        return newAccessToken;
      }

      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

/**
 * Universal mobile HTTP client with:
 * - Request timeout enforcement
 * - Automatic Authorization header injection
 * - Single-flight 401 token refresh & retry
 * - Structured error handling
 * - Zero logging of sensitive payloads/tokens
 */
export async function apiClient<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const { requiresAuth = true, skipRefreshOn401 = false, headers, ...restOptions } = options;

  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;

  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(headers as Record<string, string>),
  };

  if (requiresAuth && inMemoryAccessToken) {
    requestHeaders['Authorization'] = `Bearer ${inMemoryAccessToken}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      ...restOptions,
      headers: requestHeaders,
      signal: controller.signal,
    });
  } catch (err: any) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      throw new ApiError(408, 'REQUEST_TIMEOUT', 'Network request timed out. Please check your connection.');
    }
    const detail = __DEV__ ? ` (${url}: ${err?.message || 'network failure'})` : '';
    if (__DEV__) {
      console.warn('[API NETWORK_ERROR]', { url, message: err?.message, name: err?.name });
    }
    throw new ApiError(0, 'NETWORK_ERROR', `Unable to reach AdPayOn server. Please verify your connection.${detail}`);
  } finally {
    clearTimeout(timeoutId);
  }

  // Handle 401 Unauthorized with token refresh if authentication is required
  if (response.status === 401 && requiresAuth && !skipRefreshOn401) {
    const newAccessToken = await performTokenRefresh();
    if (newAccessToken) {
      // Replay original request with refreshed token
      return apiClient<T>(endpoint, {
        ...options,
        skipRefreshOn401: true, // Prevent infinite refresh loops
      });
    }
  }

  let body: any;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const errorCode = body?.error?.code || `HTTP_${response.status}`;
    const errorMessage =
      body?.error?.message ||
      body?.message ||
      `Request failed with status ${response.status}`;
    const errorDetails = body?.error?.details !== undefined ? body.error.details : body?.data;
    throw new ApiError(response.status, errorCode, errorMessage, errorDetails);
  }

  return body as T;
}
