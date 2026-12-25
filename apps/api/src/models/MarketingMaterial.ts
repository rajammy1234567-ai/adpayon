import { Schema, model, Document, Types } from 'mongoose';

export type MaterialCategory = 'POSTER' | 'VIDEO' | 'PDF' | 'CAPTION_TEMPLATE';
export type MaterialTopic = 'REFERRAL' | 'BRAND' | 'TRAINING' | 'PROMOTION' | 'PRODUCT';
export type MaterialStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface IMarketingMaterial extends Document {
  _id: Types.ObjectId;
  title: string;
  description: string;
  category: MaterialCategory;
  topic: MaterialTopic;
  language: 'en' | 'hi' | 'bilingual';
  fileUrl?: string;
  thumbnailUrl?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  shareCaptionTemplate: string;
  includeReferralQr: boolean;
  downloadCount: number;
  shareCount: number;
  status: MaterialStatus;
  isFeatured: boolean;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const marketingMaterialSchema = new Schema<IMarketingMaterial>(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 800 },
    category: {
      type: String,
      enum: ['POSTER', 'VIDEO', 'PDF', 'CAPTION_TEMPLATE'],
      required: true,
      index: true,
    },
    topic: {
      type: String,
      enum: ['REFERRAL', 'BRAND', 'TRAINING', 'PROMOTION', 'PRODUCT'],
      default: 'REFERRAL',
      index: true,
    },
    language: {
      type: String,
      enum: ['en', 'hi', 'bilingual'],
      default: 'en',
    },
    fileUrl: { type: String, trim: true, maxlength: 512, default: '' },
    thumbnailUrl: { type: String, trim: true, maxlength: 512, default: '' },
    mimeType: { type: String, trim: true, maxlength: 100, default: '' },
    fileSizeBytes: { type: Number, default: 0, min: 0 },
    shareCaptionTemplate: {
      type: String,
      trim: true,
      maxlength: 1500,
      default:
        'Join me on ADPAYON using my referral code {{REFERRAL_CODE}}! Register via {{REFERRAL_LINK}}',
    },
    includeReferralQr: { type: Boolean, default: true },
    downloadCount: { type: Number, default: 0, min: 0 },
    shareCount: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ['DRAFT', 'PUBLISHED', 'ARCHIVED'],
      default: 'DRAFT',
      index: true,
    },
    isFeatured: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'marketing_materials' }
);

marketingMaterialSchema.index({ status: 1, category: 1, isFeatured: -1, createdAt: -1 });

export const MarketingMaterial = model<IMarketingMaterial>(
  'MarketingMaterial',
  marketingMaterialSchema
);
