import { Schema, model, Document, Types } from 'mongoose';

export const OFFICIAL_GOOGLE_TEST_AD_UNITS = {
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

export interface IAdUnitGroup {
  groupKey: string;
  label: string;
  androidBannerUnitId?: string;
  androidNativeUnitId?: string;
  androidInterstitialUnitId?: string;
  iosBannerUnitId?: string;
  iosNativeUnitId?: string;
  iosInterstitialUnitId?: string;
}

export interface IAdConfig extends Document {
  key: string;
  adsEnabled: boolean;
  emergencyShutdown: boolean;
  testPreviewMode: boolean;
  publisherId: string;
  appAdsTxtVerified: boolean;
  umpConsentRequired: boolean;
  targetCountries: string[];
  mediationEnabled: boolean;
  mediationAdapters: string[];
  reportingConnected: boolean;
  formats: {
    banner: boolean;
    native: boolean;
    interstitial: boolean;
    appOpen: boolean;
    rewarded: boolean;
    rewardedInterstitial: boolean;
  };
  placements: Record<AdPlacementKey, boolean>;
  unitGroups: IAdUnitGroup[];
  nativeInterval: number;
  interstitialCooldownSeconds: number;
  interstitialMaxPerSession: number;
  interstitialInitialGraceSeconds: number;
  units: {
    android: {
      appId: string;
      banner: string;
      native: string;
      interstitial: string;
      rewarded: string;
      rewardedInterstitial: string;
      appOpen: string;
    };
    ios: {
      appId: string;
      banner: string;
      native: string;
      interstitial: string;
      rewarded: string;
      rewardedInterstitial: string;
      appOpen: string;
    };
  };
  updatedBy?: Types.ObjectId | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const placementSchemaFields = AD_PLACEMENT_KEYS.reduce<Record<string, { type: BooleanConstructor; default: boolean }>>(
  (acc, key) => {
    acc[key] = { type: Boolean, default: false };
    return acc;
  },
  {}
);

const adUnitGroupSchema = new Schema<IAdUnitGroup>(
  {
    groupKey: { type: String, required: true, trim: true, maxlength: 60 },
    label: { type: String, required: true, trim: true, maxlength: 100 },
    androidBannerUnitId: { type: String, trim: true, default: '' },
    androidNativeUnitId: { type: String, trim: true, default: '' },
    androidInterstitialUnitId: { type: String, trim: true, default: '' },
    iosBannerUnitId: { type: String, trim: true, default: '' },
    iosNativeUnitId: { type: String, trim: true, default: '' },
    iosInterstitialUnitId: { type: String, trim: true, default: '' },
  },
  { _id: false }
);

const adConfigSchema = new Schema<IAdConfig>(
  {
    key: { type: String, default: 'global', unique: true },
    adsEnabled: { type: Boolean, default: false },
    emergencyShutdown: { type: Boolean, default: false },
    testPreviewMode: { type: Boolean, default: false },
    publisherId: { type: String, trim: true, default: '' },
    appAdsTxtVerified: { type: Boolean, default: false },
    umpConsentRequired: { type: Boolean, default: true },
    targetCountries: { type: [String], default: ['IN', 'US'] },
    mediationEnabled: { type: Boolean, default: false },
    mediationAdapters: { type: [String], default: [] },
    reportingConnected: { type: Boolean, default: false },
    formats: {
      banner: { type: Boolean, default: false },
      native: { type: Boolean, default: false },
      interstitial: { type: Boolean, default: false },
      appOpen: { type: Boolean, default: false },
      rewarded: { type: Boolean, default: false },
      rewardedInterstitial: { type: Boolean, default: false },
    },
    placements: placementSchemaFields,
    unitGroups: {
      type: [adUnitGroupSchema],
      default: () => [
        { groupKey: 'home_earn', label: 'Home & Earn Hub' },
        { groupKey: 'content_media', label: 'News & Video Wall' },
        { groupKey: 'games_quiz', label: 'Games, Quiz & Spin' },
        { groupKey: 'commerce_offers', label: 'Shopping & Offers' },
        { groupKey: 'growth_community', label: 'Social, Business, Marketing, Academy & Meetings' },
        { groupKey: 'account_network', label: 'Referrals & Profile' },
      ],
    },
    nativeInterval: { type: Number, default: 6, min: 6 },
    interstitialCooldownSeconds: { type: Number, default: 300, min: 300 },
    interstitialMaxPerSession: { type: Number, default: 3, min: 0, max: 3 },
    interstitialInitialGraceSeconds: { type: Number, default: 180, min: 180 },
    units: {
      android: {
        appId: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.android.appId, trim: true },
        banner: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.android.banner, trim: true },
        native: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.android.native, trim: true },
        interstitial: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.android.interstitial, trim: true },
        rewarded: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.android.rewarded, trim: true },
        rewardedInterstitial: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.android.rewardedInterstitial, trim: true },
        appOpen: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.android.appOpen, trim: true },
      },
      ios: {
        appId: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.appId, trim: true },
        banner: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.banner, trim: true },
        native: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.native, trim: true },
        interstitial: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.interstitial, trim: true },
        rewarded: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.rewarded, trim: true },
        rewardedInterstitial: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.rewardedInterstitial, trim: true },
        appOpen: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.appOpen, trim: true },
      },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    version: { type: Number, default: 1 },
  },
  {
    timestamps: true,
    collection: 'ad_configs',
  }
);

export const AdConfig = model<IAdConfig>('AdConfig', adConfigSchema);
