export type UmpConsentStatus =
  | 'UNKNOWN'
  | 'REQUIRED'
  | 'OBTAINED'
  | 'NOT_REQUIRED'
  | 'DENIED';

export interface ConsentState {
  status: UmpConsentStatus;
  canRequestAds: boolean;
  privacyOptionsRequired: boolean;
  personalizedAdsAllowed: boolean;
}

const INITIAL_CONSENT_STATE: ConsentState = {
  status: 'UNKNOWN',
  canRequestAds: false,
  privacyOptionsRequired: false,
  personalizedAdsAllowed: false,
};

/**
 * Google UMP Consent abstraction.
 * Never auto-grants consent or bypasses regional consent requirements.
 */
class AdConsentManagerImpl {
  private state: ConsentState = { ...INITIAL_CONSENT_STATE };

  public getState(): ConsentState {
    return { ...this.state };
  }

  public canRequestAds(): boolean {
    return this.state.canRequestAds && (this.state.status === 'OBTAINED' || this.state.status === 'NOT_REQUIRED');
  }

  /**
   * Checks/updates consent status. In Expo Go or before UMP native SDK is linked,
   * leaves canRequestAds=false unless explicitly obtained by user action.
   */
  public async refreshConsentInfo(isNativeAdsAvailable: boolean): Promise<ConsentState> {
    if (!isNativeAdsAvailable) {
      this.state = {
        status: 'UNKNOWN',
        canRequestAds: false,
        privacyOptionsRequired: false,
        personalizedAdsAllowed: false,
      };
      return this.getState();
    }
    return this.getState();
  }

  public grantConsentForSession(personalized: boolean): ConsentState {
    this.state = {
      status: 'OBTAINED',
      canRequestAds: true,
      privacyOptionsRequired: true,
      personalizedAdsAllowed: personalized,
    };
    return this.getState();
  }

  public denyOrWithdrawConsent(): ConsentState {
    this.state = {
      status: 'DENIED',
      canRequestAds: false,
      privacyOptionsRequired: true,
      personalizedAdsAllowed: false,
    };
    return this.getState();
  }
}

export const AdConsentManager = new AdConsentManagerImpl();
