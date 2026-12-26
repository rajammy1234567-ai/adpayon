import { PublicAdConfig } from './AdConfigurationService';
import { AdConsentManager } from './AdConsentManager';
import { AdFrequencyController } from './AdFrequencyController';

/**
 * InterstitialAdManager — strictly enforces natural content breaks,
 * grace period (180s), cooldown (300s), session cap (3), and consent gates.
 * App-Open and Rewarded ads remain disabled.
 */
export class InterstitialAdManager {
  private isLoaded = false;

  constructor(private readonly frequency: AdFrequencyController) {}

  public async preload(config: PublicAdConfig, isNativeSdkReady: boolean): Promise<boolean> {
    if (!isNativeSdkReady || !config.adsEnabled || !config.formats.interstitial) {
      this.isLoaded = false;
      return false;
    }
    if (!AdConsentManager.canRequestAds()) {
      this.isLoaded = false;
      return false;
    }
    // Native SDK preload hook goes here when dev-client native build is linked
    this.isLoaded = false;
    return false;
  }

  public async showAtNaturalBreak(
    config: PublicAdConfig,
    isNativeSdkReady: boolean,
    nowMs: number = Date.now(),
    placement?: keyof PublicAdConfig['placements']
  ): Promise<{ shown: boolean; reason?: string }> {
    if (config.emergencyShutdown || !config.adsEnabled || !config.formats.interstitial) {
      return { shown: false, reason: 'ADS_DISABLED' };
    }
    if (placement && !config.placements[placement]) {
      return { shown: false, reason: 'PLACEMENT_DISABLED' };
    }
    if (!AdConsentManager.canRequestAds()) {
      return { shown: false, reason: 'CONSENT_REQUIRED' };
    }
    const check = this.frequency.canShowInterstitial(config, nowMs);
    if (!check.allowed) {
      return { shown: false, reason: check.reason };
    }
    if (!isNativeSdkReady || !this.isLoaded) {
      return { shown: false, reason: 'NOT_LOADED_OR_EXPO_GO' };
    }
    this.frequency.recordInterstitialShown(nowMs);
    this.isLoaded = false;
    return { shown: true };
  }
}
