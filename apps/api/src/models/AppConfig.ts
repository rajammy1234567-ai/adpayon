import { Schema, model, Document } from 'mongoose';

export interface ISupportDetails {
  whatsappNumber: string;
  email: string;
  businessEmail: string;
  timings: string;
  officeAddress: string;
}

export interface IFeatureFlags {
  socialMediaEnabled: boolean;
  businessPromotionEnabled: boolean;
  academyEnabled: boolean;
  marketingMaterialsEnabled: boolean;
  financialCatalogueEnabled: boolean;
  liveMeetingsDownlineHostEnabled: boolean;
  scanDirectEnabled: boolean;
}

export interface IAppConfig extends Document {
  key: string;
  attendanceEnabled: boolean;
  attendanceRewards: number[];
  coinsPerRupee: number;
  minWithdrawalCoins: number;
  supportDetails: ISupportDetails;
  featureFlags: IFeatureFlags;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const appConfigSchema = new Schema<IAppConfig>(
  {
    key: { type: String, default: 'global', unique: true },
    attendanceEnabled: { type: Boolean, default: true },
    attendanceRewards: {
      type: [Number],
      default: [5, 10, 15, 20, 25, 30, 50],
      validate: {
        validator: (arr: number[]) =>
          Array.isArray(arr) &&
          arr.length === 7 &&
          arr.every((v) => Number.isInteger(v) && v >= 0 && v <= 100000),
        message: 'Attendance rewards must be an array of 7 integers between 0 and 100,000.',
      },
    },
    coinsPerRupee: {
      type: Number,
      default: 100, // 1,000 coins = ₹10 => 100 coins = ₹1
      min: 1,
    },
    minWithdrawalCoins: {
      type: Number,
      default: 5000, // ₹50
      min: 100,
    },
    supportDetails: {
      whatsappNumber: { type: String, default: '+91 9546252445', trim: true },
      email: { type: String, default: 'support@adpayon.com', trim: true },
      businessEmail: { type: String, default: 'business@adpayon.com', trim: true },
      timings: { type: String, default: '10:00 AM - 7:00 PM (सोमवार - शनिवार)', trim: true },
      officeAddress: { type: String, default: 'Adpayon Digital Private Limited, India', trim: true },
    },
    featureFlags: {
      socialMediaEnabled: { type: Boolean, default: true },
      businessPromotionEnabled: { type: Boolean, default: true },
      academyEnabled: { type: Boolean, default: true },
      marketingMaterialsEnabled: { type: Boolean, default: true },
      financialCatalogueEnabled: { type: Boolean, default: true },
      liveMeetingsDownlineHostEnabled: { type: Boolean, default: true },
      scanDirectEnabled: { type: Boolean, default: false },
    },
    version: { type: Number, default: 1 },
  },
  {
    timestamps: true,
    collection: 'app_configs',
  }
);

export const AppConfig = model<IAppConfig>('AppConfig', appConfigSchema);
