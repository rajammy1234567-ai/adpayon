import { Platform } from 'react-native';

declare const process: {
  env: {
    EXPO_PUBLIC_API_URL?: string;
    EXPO_PUBLIC_APP_ENV?: string;
    API_BASE_URL?: string;
    [key: string]: string | undefined;
  };
};

export const CLIENT_STAGING_API_URL = 'https://adpayon-client-api.onrender.com/api';

function isLocalOrEmulatorUrl(url: string): boolean {
  return /^https?:\/\/(10\.0\.2\.2|127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(url.trim());
}

function normalizeApiUrl(rawUrl: string): string {
  let resolved = rawUrl.trim();
  if (resolved.endsWith('/')) {
    resolved = resolved.slice(0, -1);
  }
  if (!resolved.endsWith('/api')) {
    resolved = `${resolved}/api`;
  }
  return resolved;
}

/**
 * Resolves and validates the backend API base URL for mobile requests.
 *
 * Environment rules:
 * - production: requires explicit HTTPS EXPO_PUBLIC_API_URL; rejects localhost/emulator URLs.
 * - staging / client_staging: uses EXPO_PUBLIC_API_URL or defaults to https://adpayon-client-api.onrender.com/api;
 *   rejects localhost/emulator URLs and non-HTTPS URLs.
 * - sandbox / development / test: allows explicit local/LAN API URLs for local dev or USB adb reverse.
 * - unset (e.g. Expo Go launched without env overrides): defaults native builds to client-staging
 *   so physical devices never silently fall back to 10.0.2.2 emulator localhost.
 */
function resolveApiBaseUrl(): string {
  const appEnv = (process.env.EXPO_PUBLIC_APP_ENV || '').trim().toLowerCase();
  const configuredUrl = (process.env.EXPO_PUBLIC_API_URL || process.env.API_BASE_URL)?.trim();

  const isProduction = appEnv === 'production';
  const isStaging = appEnv === 'staging' || appEnv === 'client_staging';
  const isLocalDevEnv = appEnv === 'sandbox' || appEnv === 'development' || appEnv === 'test';

  let rawUrl = configuredUrl;

  if (isProduction) {
    if (!rawUrl) {
      throw new Error('Configuration Error: Production build requires EXPO_PUBLIC_API_URL');
    }
    if (!rawUrl.startsWith('https://') || isLocalOrEmulatorUrl(rawUrl)) {
      throw new Error('Security Violation: Production mobile API must be a public HTTPS URL');
    }
    return normalizeApiUrl(rawUrl);
  }

  if (isStaging) {
    rawUrl = rawUrl || CLIENT_STAGING_API_URL;
    if (!rawUrl.startsWith('https://') || isLocalOrEmulatorUrl(rawUrl)) {
      throw new Error('Configuration Error: Staging mobile API must be an HTTPS URL (localhost/10.0.2.2 prohibited)');
    }
    return normalizeApiUrl(rawUrl);
  }

  if (!rawUrl) {
    if (!__DEV__) {
      throw new Error('Configuration Error: Non-development build requires EXPO_PUBLIC_API_URL');
    }

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        return 'http://127.0.0.1:5001/api';
      }
    }

    if (isLocalDevEnv) {
      rawUrl = Platform.OS === 'android' && appEnv === 'development'
        ? 'http://10.0.2.2:5000/api'
        : 'http://127.0.0.1:5001/api';
    } else {
      // Physical devices in Expo Go must reach client-staging rather than emulator-only 10.0.2.2
      rawUrl = CLIENT_STAGING_API_URL;
    }
  }

  return normalizeApiUrl(rawUrl);
}

export const API_BASE_URL = resolveApiBaseUrl();
export const API_REQUEST_TIMEOUT_MS = 15000;

if (__DEV__) {
  // eslint-disable-next-line no-console
  console.info('[ADPAYON API]', {
    appEnv: process.env.EXPO_PUBLIC_APP_ENV || '(default:client_staging)',
    apiBaseUrl: API_BASE_URL,
  });
}
