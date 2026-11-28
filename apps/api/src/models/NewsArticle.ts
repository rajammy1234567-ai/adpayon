import { Schema, model, Document, Types } from 'mongoose';

export interface INewsArticle extends Document {
  _id: Types.ObjectId;
  title: string;
  summary: string;
  source: string;
  url: string;
  canonicalUrl?: string;
  imageUrl?: string;
  externalId?: string;
  provider: string;
  language?: string;
  country?: string;
  category: string;
  isPublished: boolean;
  isRewardBearing: boolean;
  rewardPoints: number;
  readDurationSeconds: number;
  priority: number;
  publishedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const newsArticleSchema = new Schema<INewsArticle>(
  {
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: 300,
    },
    summary: {
      type: String,
      required: [true, 'Summary is required'],
      trim: true,
      maxlength: 1000,
    },
    source: {
      type: String,
      required: [true, 'Source is required'],
      trim: true,
      maxlength: 100,
    },
    url: {
      type: String,
      required: [true, 'URL is required'],
      trim: true,
    },
    canonicalUrl: {
      type: String,
      trim: true,
    },
    imageUrl: {
      type: String,
      default: '',
      trim: true,
    },
    externalId: {
      type: String,
      trim: true,
    },
    provider: {
      type: String,
      default: 'manual',
      trim: true,
    },
    language: {
      type: String,
      default: 'en',
      trim: true,
    },
    country: {
      type: String,
      default: 'in',
      trim: true,
    },
    category: {
      type: String,
      default: 'announcement',
      trim: true,
    },
    isPublished: {
      type: Boolean,
      default: true,
      index: true,
    },
    isRewardBearing: {
      type: Boolean,
      default: false,
      index: true,
    },
    rewardPoints: {
      type: Number,
      default: 10,
      min: 0,
    },
    readDurationSeconds: {
      type: Number,
      default: 30,
      min: 5,
    },
    priority: {
      type: Number,
      default: 0,
      index: true,
    },
    publishedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

newsArticleSchema.index({ isPublished: 1, publishedAt: -1 });
newsArticleSchema.index(
  { provider: 1, externalId: 1 },
  { unique: true, partialFilterExpression: { externalId: { $type: 'string' } } }
);
newsArticleSchema.index(
  { canonicalUrl: 1 },
  { unique: true, partialFilterExpression: { canonicalUrl: { $type: 'string' } } }
);

export const NewsArticle = model<INewsArticle>('NewsArticle', newsArticleSchema);

