import { PublicAdConfig } from './AdConfigurationService';

/**
 * Enforces conservative AdMob lifecycle & frequency caps:
 * - Max 1 visible banner at any time
 * - Native ads strictly every N (default >= 6) eligible items
 * - Interstitial cooldown >= 300s, initial grace >= 180s, max 3 per session
 */
export class AdFrequencyController {
  private sessionStartMs: number;
  private lastInterstitialShownMs: number | null = null;
  private interstitialsShownCount = 0;
  private activeBannerSlot: string | null = null;

  constructor(nowMs: number = Date.now()) {
    this.sessionStartMs = nowMs;
  }

  public resetSession(nowMs: number = Date.now()): void {
    this.sessionStartMs = nowMs;
    this.lastInterstitialShownMs = null;
    this.interstitialsShownCount = 0;
    this.activeBannerSlot = null;
  }

  public claimBannerSlot(slotId: string): boolean {
    if (this.activeBannerSlot && this.activeBannerSlot !== slotId) {
      return false;
    }
    this.activeBannerSlot = slotId;
    return true;
  }

  public releaseBannerSlot(slotId: string): void {
    if (this.activeBannerSlot === slotId) {
      this.activeBannerSlot = null;
    }
  }

  public getActiveBannerSlot(): string | null {
    return this.activeBannerSlot;
  }

  /**
   * Returns true if a native ad should appear AFTER item at 0-based `index`.
   * Example with interval=6: renders after index 5 (6th item), 11 (12th item), etc.
   */
  public shouldRenderNativeAfterIndex(index: number, interval: number = 6): boolean {
    const safeInterval = Math.max(6, interval);
    return index >= 0 && (index + 1) % safeInterval === 0;
  }

  public canShowInterstitial(
    config: PublicAdConfig,
    nowMs: number = Date.now()
  ): { allowed: boolean; reason?: string } {
    if (!config.adsEnabled || !config.formats.interstitial) {
      return { allowed: false, reason: 'INTERSTITIAL_DISABLED' };
    }
    if (this.interstitialsShownCount >= config.interstitialMaxPerSession) {
      return { allowed: false, reason: 'SESSION_CAP_REACHED' };
    }
    const elapsedSinceStartSec = (nowMs - this.sessionStartMs) / 1000;
    if (elapsedSinceStartSec < config.interstitialInitialGraceSeconds) {
      return { allowed: false, reason: 'INITIAL_GRACE_PERIOD' };
    }
    if (this.lastInterstitialShownMs !== null) {
      const elapsedSinceLastSec = (nowMs - this.lastInterstitialShownMs) / 1000;
      if (elapsedSinceLastSec < config.interstitialCooldownSeconds) {
        return { allowed: false, reason: 'COOLDOWN_ACTIVE' };
      }
    }
    return { allowed: true };
  }

  public recordInterstitialShown(nowMs: number = Date.now()): void {
    this.lastInterstitialShownMs = nowMs;
    this.interstitialsShownCount += 1;
  }

  public getStats() {
    return {
      sessionStartMs: this.sessionStartMs,
      lastInterstitialShownMs: this.lastInterstitialShownMs,
      interstitialsShownCount: this.interstitialsShownCount,
      activeBannerSlot: this.activeBannerSlot,
    };
  }
}
