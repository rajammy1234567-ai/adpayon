import { apiClient } from '../api/client';

export type AdPlacementKey =
  | 'homeBanner'
  | 'homeNative'
  | 'newsFeedNative'
  | 'newsDetailsBanner'
  | 'videoWallNative'
  | 'referralBanner';

export type ProhibitedScreenName =
  | 'Splash'
  | 'Intro'
  | 'OTPLogin'
  | 'OTPVerify'
  | 'Signup'
  | 'ForgotPassword'
  | 'ChallengeList'
  | 'Wallet'
  | 'Withdraw'
  | 'MobileRecharge'
  | 'KycUpload'
  | 'OfferDetails'
  | 'AppInstallTask'
  | 'TaskCompletion'
  | 'VideoWatchTask'
  | 'YouTubeLearningTask';

export const PROHIBITED_AD_SCREENS = new Set<string>([
  'Splash',
  'Intro',
  'OTPLogin',
  'OTPVerify',
  'Signup',
  'ForgotPassword',
  'ChallengeList',
  'Wallet',
  'Withdraw',
  'MobileRecharge',
  'KycUpload',
  'OfferDetails',
  'AppInstallTask',
  'TaskCompletion',
  'VideoWatchTask',
  'YouTubeLearningTask',
]);

// Official Google AdMob Test Unit IDs (safe for development only)
export const OFFICIAL_GOOGLE_TEST_UNITS = {
  android: {
    appId: 'ca-app-pub-3940256099942544~3347511713',
    banner: 'ca-app-pub-3940256099942544/9214589741',
    native: 'ca-app-pub-3940256099942544/2247696110',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
  },
  ios: {
    appId: 'ca-app-pub-3940256099942544~1458002511',
    banner: 'ca-app-pub-3940256099942544/2435281174',
    native: 'ca-app-pub-3940256099942544/3986624511',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
  },
} as const;

export interface PublicAdConfig {
  adsEnabled: boolean;
  testPreviewMode: boolean;
  formats: {
    banner: boolean;
    native: boolean;
    interstitial: boolean;
    appOpen: false;
    rewarded: false;
  };
  placements: Record<AdPlacementKey, boolean>;
  nativeInterval: number;
  interstitialCooldownSeconds: number;
  interstitialMaxPerSession: number;
  interstitialInitialGraceSeconds: number;
  maxVisibleBanners: number;
  units: {
    android: { banner: string; native: string; interstitial: string };
    ios: { banner: string; native: string; interstitial: string };
  };
  updatedAt?: string;
}

export const DEFAULT_SAFE_AD_CONFIG: PublicAdConfig = {
  adsEnabled: false,
  testPreviewMode: false,
  formats: {
    banner: false,
    native: false,
    interstitial: false,
    appOpen: false,
    rewarded: false,
  },
  placements: {
    homeBanner: false,
    homeNative: false,
    newsFeedNative: false,
    newsDetailsBanner: false,
    videoWallNative: false,
    referralBanner: false,
  },
  nativeInterval: 6,
  interstitialCooldownSeconds: 300,
  interstitialMaxPerSession: 3,
  interstitialInitialGraceSeconds: 180,
  maxVisibleBanners: 1,
  units: {
    android: {
      banner: OFFICIAL_GOOGLE_TEST_UNITS.android.banner,
      native: OFFICIAL_GOOGLE_TEST_UNITS.android.native,
      interstitial: OFFICIAL_GOOGLE_TEST_UNITS.android.interstitial,
    },
    ios: {
      banner: OFFICIAL_GOOGLE_TEST_UNITS.ios.banner,
      native: OFFICIAL_GOOGLE_TEST_UNITS.ios.native,
      interstitial: OFFICIAL_GOOGLE_TEST_UNITS.ios.interstitial,
    },
  },
};

export function sanitizePublicAdConfig(raw?: Partial<PublicAdConfig> | null): PublicAdConfig {
  const base = DEFAULT_SAFE_AD_CONFIG;
  if (!raw) return base;
  return {
    adsEnabled: Boolean(raw.adsEnabled),
    testPreviewMode: Boolean(raw.testPreviewMode),
    formats: {
      banner: Boolean(raw.formats?.banner),
      native: Boolean(raw.formats?.native),
      interstitial: Boolean(raw.formats?.interstitial),
      // Hard safety locks: App-Open and Rewarded remain disabled
      appOpen: false,
      rewarded: false,
    },
    placements: {
      homeBanner: Boolean(raw.placements?.homeBanner),
      homeNative: Boolean(raw.placements?.homeNative),
      newsFeedNative: Boolean(raw.placements?.newsFeedNative),
      newsDetailsBanner: Boolean(raw.placements?.newsDetailsBanner),
      videoWallNative: Boolean(raw.placements?.videoWallNative),
      referralBanner: Boolean(raw.placements?.referralBanner),
    },
    nativeInterval: Math.max(6, Number(raw.nativeInterval) || 6),
    interstitialCooldownSeconds: Math.max(300, Number(raw.interstitialCooldownSeconds) || 300),
    interstitialMaxPerSession: Math.min(3, Math.max(0, Number(raw.interstitialMaxPerSession ?? 3))),
    interstitialInitialGraceSeconds: Math.max(180, Number(raw.interstitialInitialGraceSeconds) || 180),
    maxVisibleBanners: 1,
    units: raw.units || base.units,
    updatedAt: raw.updatedAt,
  };
}

export async function fetchPublicAdConfig(): Promise<PublicAdConfig> {
  try {
    const res = await apiClient<{ success: boolean; data: Partial<PublicAdConfig> }>('/ads/config', {
      method: 'GET',
      requiresAuth: false,
    });
    if (res?.success && res.data) {
      return sanitizePublicAdConfig(res.data);
    }
  } catch {
    // Never block app startup on ad configuration failure
  }
  return DEFAULT_SAFE_AD_CONFIG;
}
