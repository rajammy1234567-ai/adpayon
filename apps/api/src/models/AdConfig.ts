import { Schema, model, Document, Types } from 'mongoose';

export const OFFICIAL_GOOGLE_TEST_AD_UNITS = {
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

export interface IAdConfig extends Document {
  key: string;
  adsEnabled: boolean;
  testPreviewMode: boolean;
  formats: {
    banner: boolean;
    native: boolean;
    interstitial: boolean;
    appOpen: boolean;
    rewarded: boolean;
  };
  placements: {
    homeBanner: boolean;
    homeNative: boolean;
    newsFeedNative: boolean;
    newsDetailsBanner: boolean;
    videoWallNative: boolean;
    referralBanner: boolean;
  };
  nativeInterval: number;
  interstitialCooldownSeconds: number;
  interstitialMaxPerSession: number;
  interstitialInitialGraceSeconds: number;
  units: {
    android: { appId: string; banner: string; native: string; interstitial: string };
    ios: { appId: string; banner: string; native: string; interstitial: string };
  };
  updatedBy?: Types.ObjectId | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const adConfigSchema = new Schema<IAdConfig>(
  {
    key: { type: String, default: 'global', unique: true },
    adsEnabled: { type: Boolean, default: false },
    testPreviewMode: { type: Boolean, default: false },
    formats: {
      banner: { type: Boolean, default: false },
      native: { type: Boolean, default: false },
      interstitial: { type: Boolean, default: false },
      appOpen: { type: Boolean, default: false },
      rewarded: { type: Boolean, default: false },
    },
    placements: {
      homeBanner: { type: Boolean, default: false },
      homeNative: { type: Boolean, default: false },
      newsFeedNative: { type: Boolean, default: false },
      newsDetailsBanner: { type: Boolean, default: false },
      videoWallNative: { type: Boolean, default: false },
      referralBanner: { type: Boolean, default: false },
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
      },
      ios: {
        appId: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.appId, trim: true },
        banner: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.banner, trim: true },
        native: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.native, trim: true },
        interstitial: { type: String, default: OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.interstitial, trim: true },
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
