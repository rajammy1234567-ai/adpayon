import { Schema, model, Document, Types } from 'mongoose';

export interface IOffer18ProviderConfig extends Document {
  key: string;
  enabled: boolean;
  accountType: 'AFFILIATE' | 'NETWORK';
  apiUrl: string;
  mid?: string;
  affiliateId?: string;
  apiKey?: string;
  secretKey?: string;
  postbackSecret?: string;
  onlyIncentivizedAuthorized: boolean;
  allowedCountries: string[];
  allowedDevices: string[];
  dailyConversionCap: number;
  lastSyncAt?: Date | null;
  lastSyncStatus?: string;
  lastSyncMessage?: string;
  lastSyncCount?: number;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const offer18ConfigSchema = new Schema<IOffer18ProviderConfig>(
  {
    key: { type: String, default: 'offer18', unique: true },
    enabled: { type: Boolean, default: false },
    accountType: { type: String, enum: ['AFFILIATE', 'NETWORK'], default: 'AFFILIATE' },
    apiUrl: {
      type: String,
      trim: true,
      default: 'https://api.offer18.com/api/af/offers',
    },
    mid: { type: String, trim: true, default: '' },
    affiliateId: { type: String, trim: true, default: '' },
    apiKey: { type: String, trim: true, select: false, default: '' },
    secretKey: { type: String, trim: true, select: false, default: '' },
    postbackSecret: { type: String, trim: true, select: false, default: '' },
    onlyIncentivizedAuthorized: { type: Boolean, default: true },
    allowedCountries: { type: [String], default: ['IN'] },
    allowedDevices: { type: [String], default: ['ANDROID', 'IOS', 'WEB'] },
    dailyConversionCap: { type: Number, default: 200, min: 0 },
    lastSyncAt: { type: Date, default: null },
    lastSyncStatus: { type: String, default: 'NOT_CONNECTED' },
    lastSyncMessage: { type: String, default: '' },
    lastSyncCount: { type: Number, default: 0 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'offer18_configs' }
);

export const Offer18ProviderConfig = model<IOffer18ProviderConfig>(
  'Offer18ProviderConfig',
  offer18ConfigSchema
);
