import { apiClient } from '../api/client';

export const AD_PLACEMENT_KEYS = [
  'homeBanner',
  'homeNative',
  'earnHubNative',
  'earnHubInterstitial',
  'newsFeedNative',
  'newsDetailsBanner',
  'videoWallNative',
  'gamesBanner',
  'gamesNative',
  'gameCompletionInterstitial',
  'dailyQuizBanner',
  'quizResultsInterstitial',
  'spinWheelBanner',
  'shoppingBanner',
  'shoppingNative',
  'shoppingCategoriesNative',
  'offersListingNative',
  'socialMediaNative',
  'businessPromotionBanner',
  'marketingMaterialsNative',
  'academyCoursesBanner',
  'academyCoursesNative',
  'courseDetailsBanner',
  'liveMeetingsBanner',
  'referralBanner',
  'profileBanner',
] as const;

export type AdPlacementKey = (typeof AD_PLACEMENT_KEYS)[number];

export const PROHIBITED_AD_SCREENS = new Set<string>([
  'Splash',
  'OTPLogin',
  'OTPVerify',
  'Signup',
  'StagingReviewer',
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
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
    rewardedInterstitial: 'ca-app-pub-3940256099942544/5354046379',
    appOpen: 'ca-app-pub-3940256099942544/9257395921',
  },
  ios: {
    appId: 'ca-app-pub-3940256099942544~1458002511',
    banner: 'ca-app-pub-3940256099942544/2435281174',
    native: 'ca-app-pub-3940256099942544/3986624511',
    interstitial: 'ca-app-pub-3940256099942544/4411468910',
    rewarded: 'ca-app-pub-3940256099942544/1712485313',
    rewardedInterstitial: 'ca-app-pub-3940256099942544/6978759866',
    appOpen: 'ca-app-pub-3940256099942544/5575463023',
  },
} as const;

export interface PublicAdConfig {
  adsEnabled: boolean;
  emergencyShutdown: boolean;
  testPreviewMode: boolean;
  umpConsentRequired: boolean;
  targetCountries: string[];
  mediationEnabled: false;
  formats: {
    banner: boolean;
    native: boolean;
    interstitial: boolean;
    appOpen: false;
    rewarded: false;
    rewardedInterstitial: false;
  };
  placements: Record<AdPlacementKey, boolean>;
  nativeInterval: number;
  interstitialCooldownSeconds: number;
  interstitialMaxPerSession: number;
  interstitialInitialGraceSeconds: number;
  maxVisibleBanners: number;
  units: {
    android: {
      banner: string;
      native: string;
      interstitial: string;
      rewarded?: string;
      rewardedInterstitial?: string;
      appOpen?: string;
    };
    ios: {
      banner: string;
      native: string;
      interstitial: string;
      rewarded?: string;
      rewardedInterstitial?: string;
      appOpen?: string;
    };
  };
  updatedAt?: string;
}

const DEFAULT_PLACEMENTS = AD_PLACEMENT_KEYS.reduce<Record<AdPlacementKey, boolean>>((acc, k) => {
  acc[k] = false;
  return acc;
}, {} as Record<AdPlacementKey, boolean>);

export const DEFAULT_SAFE_AD_CONFIG: PublicAdConfig = {
  adsEnabled: false,
  emergencyShutdown: false,
  testPreviewMode: false,
  umpConsentRequired: true,
  targetCountries: ['IN', 'US'],
  mediationEnabled: false,
  formats: {
    banner: false,
    native: false,
    interstitial: false,
    appOpen: false,
    rewarded: false,
    rewardedInterstitial: false,
  },
  placements: { ...DEFAULT_PLACEMENTS },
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
      rewarded: OFFICIAL_GOOGLE_TEST_UNITS.android.rewarded,
      rewardedInterstitial: OFFICIAL_GOOGLE_TEST_UNITS.android.rewardedInterstitial,
      appOpen: OFFICIAL_GOOGLE_TEST_UNITS.android.appOpen,
    },
    ios: {
      banner: OFFICIAL_GOOGLE_TEST_UNITS.ios.banner,
      native: OFFICIAL_GOOGLE_TEST_UNITS.ios.native,
      interstitial: OFFICIAL_GOOGLE_TEST_UNITS.ios.interstitial,
      rewarded: OFFICIAL_GOOGLE_TEST_UNITS.ios.rewarded,
      rewardedInterstitial: OFFICIAL_GOOGLE_TEST_UNITS.ios.rewardedInterstitial,
      appOpen: OFFICIAL_GOOGLE_TEST_UNITS.ios.appOpen,
    },
  },
};

export function sanitizePublicAdConfig(raw?: Partial<PublicAdConfig> | null): PublicAdConfig {
  const base = DEFAULT_SAFE_AD_CONFIG;
  if (!raw) return base;
  const placements = { ...DEFAULT_PLACEMENTS };
  for (const key of AD_PLACEMENT_KEYS) {
    placements[key] = Boolean(raw.placements?.[key]);
  }
  const emergencyShutdown = Boolean(raw.emergencyShutdown);

  return {
    adsEnabled: Boolean(raw.adsEnabled) && !emergencyShutdown,
    emergencyShutdown,
    testPreviewMode: Boolean(raw.testPreviewMode) && !emergencyShutdown,
    umpConsentRequired: raw.umpConsentRequired !== false,
    targetCountries: Array.isArray(raw.targetCountries) ? raw.targetCountries : ['IN', 'US'],
    mediationEnabled: false,
    formats: {
      banner: Boolean(raw.formats?.banner),
      native: Boolean(raw.formats?.native),
      interstitial: Boolean(raw.formats?.interstitial),
      appOpen: false,
      rewarded: false,
      rewardedInterstitial: false,
    },
    placements,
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
    const res = await apiClient<{ success: boolean; data: PublicAdConfig }>('/ads/config', {
      requiresAuth: false,
    });
    return sanitizePublicAdConfig(res?.data);
  } catch {
    return DEFAULT_SAFE_AD_CONFIG;
  }
}
