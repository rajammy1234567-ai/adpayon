import { Linking, NativeModules, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export type ReferralAttributionSource =
  | 'DEEP_LINK'
  | 'APP_LINK'
  | 'PLAY_INSTALL_REFERRER'
  | 'MANUAL';

export interface PendingReferralAttribution {
  code: string;
  source: ReferralAttributionSource;
  capturedAt: string;
  expiresAt: string;
}

export type NativeReferrerStatus =
  | 'OK'
  | 'FEATURE_NOT_SUPPORTED'
  | 'SERVICE_UNAVAILABLE'
  | 'DISCONNECTED'
  | 'DEVELOPER_ERROR'
  | 'ERROR'
  | 'UNAVAILABLE_IN_EXPO_GO';

export interface InstallReferrerResult {
  status: NativeReferrerStatus;
  referrerUrl: string | null;
  clickTimestampSeconds?: number;
  installBeginTimestampSeconds?: number;
  googlePlayInstant?: boolean;
  error?: string;
}

export interface IInstallReferrerProvider {
  readonly name: string;
  getInstallReferrer(): Promise<InstallReferrerResult>;
}

const STORAGE_KEY = 'adpayon_pending_referral_v1';
const PLAY_REFERRER_DONE_KEY = 'adpayon_play_referrer_done_v1';
const ATTRIBUTION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const REFERRAL_CODE_REGEX = /^[A-Z0-9]{3,24}$/;

/**
 * Default safe adapter invoking the official Google Play Install Referrer native module
 * when linked (standalone Android build), and gracefully falling back in Expo Go.
 */
class NativePlayInstallReferrerProvider implements IInstallReferrerProvider {
  public readonly name = 'NativePlayInstallReferrerProvider';
  public async getInstallReferrer(): Promise<InstallReferrerResult> {
    if (Platform.OS !== 'android') {
      return { status: 'FEATURE_NOT_SUPPORTED', referrerUrl: null };
    }
    const nativeMod = NativeModules?.PlayInstallReferrer;
    if (!nativeMod || typeof nativeMod.getInstallReferrer !== 'function') {
      return { status: 'UNAVAILABLE_IN_EXPO_GO', referrerUrl: null };
    }
    try {
      const res = await nativeMod.getInstallReferrer();
      return {
        status: (res?.status || 'ERROR') as NativeReferrerStatus,
        referrerUrl: typeof res?.referrerUrl === 'string' ? res.referrerUrl : null,
        clickTimestampSeconds: Number(res?.clickTimestampSeconds || 0),
        installBeginTimestampSeconds: Number(res?.installBeginTimestampSeconds || 0),
        googlePlayInstant: Boolean(res?.googlePlayInstant),
        error: typeof res?.error === 'string' ? res.error : undefined,
      };
    } catch (err) {
      return {
        status: 'ERROR',
        referrerUrl: null,
        error: err instanceof Error ? err.message : 'Native Play Install Referrer failed',
      };
    }
  }
}

let installReferrerProvider: IInstallReferrerProvider = new NativePlayInstallReferrerProvider();

export function setInstallReferrerProvider(provider: IInstallReferrerProvider): void {
  installReferrerProvider = provider;
}

export function isValidReferralCode(raw: unknown): raw is string {
  return typeof raw === 'string' && REFERRAL_CODE_REGEX.test(raw.trim().toUpperCase());
}

/**
 * Safely parses a referral code from:
 *   - https://<host>/r/<CODE>
 *   - https://<host>/join?ref=<CODE>
 *   - adpayon://r/<CODE>
 *   - adpayon://join?ref=<CODE>
 *   - raw Play Install Referrer query string (e.g. ref=<CODE>&utm_source=referral)
 * Rejects malformed, tampered, or oversized inputs.
 */
export function extractReferralCodeFromInput(rawInput?: string | null): string | null {
  if (!rawInput || typeof rawInput !== 'string' || rawInput.length > 512) {
    return null;
  }
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.includes('://')) {
      const parsed = new URL(trimmed);
      const pathMatch = parsed.pathname.match(/^\/r\/([A-Za-z0-9]{3,24})\/?$/);
      if (pathMatch && isValidReferralCode(pathMatch[1])) {
        return pathMatch[1].toUpperCase();
      }
      // Also support adpayon://r/<CODE> where "r" is parsed as hostname in custom schemes
      if (parsed.hostname.toLowerCase() === 'r') {
        const seg = parsed.pathname.replace(/^\/+|\/+$/g, '');
        if (isValidReferralCode(seg)) {
          return seg.toUpperCase();
        }
      }
      const qp = parsed.searchParams.get('ref') || parsed.searchParams.get('code');
      if (qp && isValidReferralCode(qp)) {
        return qp.toUpperCase();
      }
      return null;
    }

    // Play Install Referrer query string (e.g., "ref=UATROOT1&utm_source=referral")
    const qs = new URLSearchParams(trimmed);
    const refVal = qs.get('ref') || qs.get('referral_code') || qs.get('code');
    if (refVal && isValidReferralCode(refVal)) {
      return refVal.toUpperCase();
    }
    return null;
  } catch {
    return null;
  }
}

export async function getPendingReferralAttribution(): Promise<PendingReferralAttribution | null> {
  try {
    const raw = await SecureStore.getItemAsync(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingReferralAttribution;
    if (!parsed?.code || !isValidReferralCode(parsed.code) || !parsed.expiresAt) {
      await clearPendingReferralAttribution();
      return null;
    }
    if (new Date(parsed.expiresAt).getTime() <= Date.now()) {
      await clearPendingReferralAttribution();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Deterministic first-touch conflict policy:
 * Preserves the FIRST valid unexpired captured referral and refuses to overwrite it
 * with later links so attribution cannot be hijacked.
 */
export async function savePendingReferralAttribution(
  code: string,
  source: ReferralAttributionSource
): Promise<PendingReferralAttribution | null> {
  const normalized = (code || '').trim().toUpperCase();
  if (!isValidReferralCode(normalized)) return null;

  const existing = await getPendingReferralAttribution();
  if (existing) {
    return existing;
  }

  const now = Date.now();
  const record: PendingReferralAttribution = {
    code: normalized,
    source,
    capturedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ATTRIBUTION_TTL_MS).toISOString(),
  };

  try {
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Non-fatal on web/restricted storage
  }
  return record;
}

export async function clearPendingReferralAttribution(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(STORAGE_KEY);
  } catch {
    // Non-fatal
  }
}

export async function captureReferralFromUrl(
  url?: string | null,
  source: ReferralAttributionSource = 'DEEP_LINK'
): Promise<PendingReferralAttribution | null> {
  const code = extractReferralCodeFromInput(url);
  if (!code) return null;
  const resolvedSource: ReferralAttributionSource =
    url && /^https:\/\//i.test(url) ? 'APP_LINK' : source;
  return savePendingReferralAttribution(code, resolvedSource);
}

/**
 * Runs on app launch: checks cold-start URL and Play Install Referrer adapter.
 * Safe in Expo Go and never throws.
 */
export async function captureInitialReferralAttribution(): Promise<PendingReferralAttribution | null> {
  const existing = await getPendingReferralAttribution();
  if (existing) return existing;

  try {
    const initialUrl = await Linking.getInitialURL();
    if (initialUrl) {
      const fromUrl = await captureReferralFromUrl(initialUrl, 'DEEP_LINK');
      if (fromUrl) return fromUrl;
    }
  } catch {
    // Ignore linking errors
  }

  try {
    const alreadyDone = await SecureStore.getItemAsync(PLAY_REFERRER_DONE_KEY).catch(() => null);
    if (alreadyDone !== '1') {
      const refResult = await installReferrerProvider.getInstallReferrer();
      // Only mark retrieval complete on terminal outcomes (OK or FEATURE_NOT_SUPPORTED).
      // Transient failures (SERVICE_UNAVAILABLE, DISCONNECTED, ERROR) remain retryable!
      if (refResult.status === 'OK' || refResult.status === 'FEATURE_NOT_SUPPORTED') {
        await SecureStore.setItemAsync(PLAY_REFERRER_DONE_KEY, '1').catch(() => {});
      }
      if (refResult.status === 'OK' && refResult.referrerUrl) {
        const code = extractReferralCodeFromInput(refResult.referrerUrl);
        if (code) {
          return savePendingReferralAttribution(code, 'PLAY_INSTALL_REFERRER');
        }
      }
    }
  } catch {
    // Ignore Play referrer errors; remains retryable on next launch
  }

  return null;
}
