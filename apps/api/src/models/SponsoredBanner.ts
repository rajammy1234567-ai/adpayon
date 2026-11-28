import { Schema, model, Document, Types } from 'mongoose';
import {
  BannerCropFocus,
  BannerDestinationType,
  BannerMediaType,
  BannerPlacement,
  BannerStatus,
} from '@adpayon/shared';

export interface ISponsoredBanner extends Document {
  _id: Types.ObjectId;
  title: string;
  campaignName?: string;
  companyName?: string;
  sponsorName: string;
  imageUrl: string;
  mediaUrl?: string;
  mediaType?: BannerMediaType;
  logoUrl?: string;
  headline?: string;
  description?: string;
  hideOverlayText?: boolean;
  cropFocus?: BannerCropFocus;
  isVerifiedPartner?: boolean;
  placements: BannerPlacement[];
  destinationType: BannerDestinationType;
  targetOfferId?: string;
  targetCategory?: string;
  targetScreen?: string;
  destinationUrl?: string;
  detailPhotoUrl?: string;
  detailDescription?: string;
  detailCtaText?: string;
  ctaText?: string;
  status: BannerStatus;
  active: boolean;
  displayOrder: number;
  startDate?: Date;
  endDate?: Date;
  clicksCount: number;
  impressionsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const sponsoredBannerSchema = new Schema<ISponsoredBanner>(
  {
    title: {
      type: String,
      required: [true, 'Banner title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    campaignName: { type: String, trim: true, maxlength: 200 },
    companyName: { type: String, trim: true, maxlength: 200 },
    sponsorName: {
      type: String,
      required: [true, 'Sponsor name is required'],
      trim: true,
      default: 'AdPayOn Partner',
    },
    imageUrl: {
      type: String,
      required: [true, 'Media URL is required'],
      trim: true,
    },
    mediaUrl: { type: String, trim: true, default: '' },
    mediaType: {
      type: String,
      enum: ['IMAGE', 'VIDEO'],
      default: 'IMAGE',
    },
    logoUrl: { type: String, trim: true, default: '' },
    headline: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, default: '' },
    hideOverlayText: { type: Boolean, default: false },
    cropFocus: {
      type: String,
      enum: ['center', 'top', 'bottom'],
      default: 'center',
    },
    isVerifiedPartner: { type: Boolean, default: false },
    placements: {
      type: [String],
      enum: ['HOME_CAROUSEL', 'HOME_SPONSORED', 'OFFERS_BANNER'],
      default: ['HOME_SPONSORED'],
      index: true,
    },
    destinationType: {
      type: String,
      enum: ['NONE', 'OFFER', 'CATEGORY', 'INTERNAL_SCREEN', 'EXTERNAL_URL', 'CAMPAIGN_DETAIL'],
      default: 'NONE',
    },
    targetOfferId: { type: String, trim: true, default: '' },
    targetCategory: {
      type: String,
      trim: true,
      default: 'ALL',
      index: true,
    },
    targetScreen: { type: String, trim: true, default: '' },
    destinationUrl: { type: String, trim: true, default: '' },
    detailPhotoUrl: { type: String, trim: true, default: '' },
    detailDescription: { type: String, trim: true, default: '' },
    detailCtaText: { type: String, trim: true, default: 'Learn More' },
    ctaText: {
      type: String,
      trim: true,
      default: 'Explore',
    },
    status: {
      type: String,
      enum: ['DRAFT', 'PUBLISHED', 'PAUSED'],
      default: 'PUBLISHED',
      index: true,
    },
    active: {
      type: Boolean,
      default: true,
      index: true,
    },
    displayOrder: {
      type: Number,
      default: 0,
      index: true,
    },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    clicksCount: { type: Number, default: 0 },
    impressionsCount: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    collection: 'sponsored_banners',
  }
);

sponsoredBannerSchema.index({ active: 1, status: 1, displayOrder: 1, createdAt: -1 });

export const SponsoredBanner = model<ISponsoredBanner>('SponsoredBanner', sponsoredBannerSchema);
