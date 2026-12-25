import { Schema, model, Document, Types } from 'mongoose';

export type SocialPlatform =
  | 'YOUTUBE'
  | 'INSTAGRAM'
  | 'FACEBOOK'
  | 'TWITTER_X'
  | 'TELEGRAM'
  | 'WHATSAPP'
  | 'OTHER';

export type SocialActionType =
  | 'FOLLOW'
  | 'LIKE'
  | 'SHARE'
  | 'COMMENT'
  | 'SUBSCRIBE'
  | 'POST_STORY'
  | 'VIDEO_REEL'
  | 'CUSTOM';

export type SocialTaskStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'COMPLETED' | 'ARCHIVED';
export type SocialSubmissionStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'RESUBMISSION_REQUESTED';

export interface ISocialMediaTask extends Document {
  _id: Types.ObjectId;
  title: string;
  description: string;
  platform: SocialPlatform;
  actionType: SocialActionType;
  targetUrl: string;
  campaignName?: string;
  campaignId?: Types.ObjectId | null;
  instructions: string;
  hashtags: string[];
  rewardPoints: number;
  isFundedReward: boolean;
  budgetPointsTotal: number;
  budgetPointsSpent: number;
  maxSubmissionsPerUser: number;
  maxGlobalSubmissions?: number | null;
  dailySubmissionCap: number;
  displayOrder: number;
  approvedCount: number;
  badgeTag?: string;
  requiresProofScreenshot: boolean;
  requiresProofUrl: boolean;
  requiresHandle: boolean;
  status: SocialTaskStatus;
  startsAt?: Date | null;
  endsAt?: Date | null;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const socialMediaTaskSchema = new Schema<ISocialMediaTask>(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    platform: {
      type: String,
      enum: ['YOUTUBE', 'INSTAGRAM', 'FACEBOOK', 'TWITTER_X', 'TELEGRAM', 'WHATSAPP', 'OTHER'],
      required: true,
      index: true,
    },
    actionType: {
      type: String,
      enum: ['FOLLOW', 'LIKE', 'SHARE', 'COMMENT', 'SUBSCRIBE', 'POST_STORY', 'VIDEO_REEL', 'CUSTOM'],
      required: true,
    },
    targetUrl: { type: String, required: true, trim: true, maxlength: 512 },
    campaignName: { type: String, trim: true, maxlength: 120, default: '' },
    campaignId: { type: Schema.Types.ObjectId, ref: 'Campaign', default: null },
    instructions: { type: String, default: '', trim: true, maxlength: 2000 },
    hashtags: { type: [String], default: [] },
    rewardPoints: {
      type: Number,
      required: true,
      min: 0,
      max: 100000,
      validate: { validator: Number.isInteger, message: 'rewardPoints must be an integer' },
    },
    isFundedReward: { type: Boolean, default: true },
    budgetPointsTotal: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'budgetPointsTotal must be an integer' },
    },
    budgetPointsSpent: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'budgetPointsSpent must be an integer' },
    },
    maxSubmissionsPerUser: { type: Number, default: 1, min: 1, max: 50 },
    maxGlobalSubmissions: { type: Number, default: null, min: 1 },
    dailySubmissionCap: { type: Number, default: 500, min: 1 },
    displayOrder: { type: Number, default: 10 },
    approvedCount: { type: Number, default: 0, min: 0 },
    badgeTag: { type: String, trim: true, maxlength: 60, default: '' },
    requiresProofScreenshot: { type: Boolean, default: true },
    requiresProofUrl: { type: Boolean, default: false },
    requiresHandle: { type: Boolean, default: true },
    status: {
      type: String,
      enum: ['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'],
      default: 'DRAFT',
      index: true,
    },
    startsAt: { type: Date, default: null },
    endsAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, collection: 'social_media_tasks' }
);

socialMediaTaskSchema.index({ status: 1, platform: 1, createdAt: -1 });

export const SocialMediaTask = model<ISocialMediaTask>('SocialMediaTask', socialMediaTaskSchema);

export interface ISocialReviewHistoryEntry {
  action: 'SUBMITTED' | 'RESUBMITTED' | 'APPROVED' | 'REJECTED' | 'RESUBMISSION_REQUESTED';
  actorId: Types.ObjectId;
  actorName: string;
  actorRole: string;
  notes?: string;
  createdAt: Date;
}

export interface ISocialMediaSubmission extends Document {
  _id: Types.ObjectId;
  taskId: Types.ObjectId;
  userId: Types.ObjectId;
  socialHandle: string;
  proofUrl?: string;
  proofImageUrl?: string;
  notes?: string;
  status: SocialSubmissionStatus;
  rewardPointsGranted: number;
  ledgerEntryId?: Types.ObjectId | null;
  reviewedBy?: Types.ObjectId | null;
  reviewedAt?: Date | null;
  rejectionReason?: string;
  resubmissionRequestedReason?: string;
  reviewHistory: ISocialReviewHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const socialReviewHistorySchema = new Schema<ISocialReviewHistoryEntry>(
  {
    action: {
      type: String,
      enum: ['SUBMITTED', 'RESUBMITTED', 'APPROVED', 'REJECTED', 'RESUBMISSION_REQUESTED'],
      required: true,
    },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: { type: String, trim: true, maxlength: 100, default: '' },
    actorRole: { type: String, trim: true, maxlength: 30, default: 'USER' },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const socialMediaSubmissionSchema = new Schema<ISocialMediaSubmission>(
  {
    taskId: { type: Schema.Types.ObjectId, ref: 'SocialMediaTask', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    socialHandle: { type: String, trim: true, maxlength: 120, default: '' },
    proofUrl: { type: String, trim: true, maxlength: 512, default: '' },
    proofImageUrl: { type: String, trim: true, maxlength: 512, default: '' },
    notes: { type: String, trim: true, maxlength: 500, default: '' },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED', 'RESUBMISSION_REQUESTED'],
      default: 'PENDING',
      index: true,
    },
    rewardPointsGranted: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'rewardPointsGranted must be an integer' },
    },
    ledgerEntryId: { type: Schema.Types.ObjectId, ref: 'WalletLedgerEntry', default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 400, default: '' },
    resubmissionRequestedReason: { type: String, trim: true, maxlength: 400, default: '' },
    reviewHistory: { type: [socialReviewHistorySchema], default: [] },
  },
  { timestamps: true, collection: 'social_media_submissions' }
);

socialMediaSubmissionSchema.index({ taskId: 1, userId: 1, createdAt: -1 });
socialMediaSubmissionSchema.index({ status: 1, createdAt: -1 });

export const SocialMediaSubmission = model<ISocialMediaSubmission>(
  'SocialMediaSubmission',
  socialMediaSubmissionSchema
);

export interface ISocialMediaProfile extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  handles: {
    youtube?: string;
    instagram?: string;
    facebook?: string;
    twitterX?: string;
    telegram?: string;
    whatsapp?: string;
  };
  currentStreakDays: number;
  longestStreakDays: number;
  lastApprovedIstDate?: string | null;
  totalSubmitted: number;
  totalApproved: number;
  totalPointsEarned: number;
  platformsCompleted: string[];
  badges: string[];
  createdAt: Date;
  updatedAt: Date;
}

const socialMediaProfileSchema = new Schema<ISocialMediaProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    handles: {
      youtube: { type: String, trim: true, maxlength: 100, default: '' },
      instagram: { type: String, trim: true, maxlength: 100, default: '' },
      facebook: { type: String, trim: true, maxlength: 100, default: '' },
      twitterX: { type: String, trim: true, maxlength: 100, default: '' },
      telegram: { type: String, trim: true, maxlength: 100, default: '' },
      whatsapp: { type: String, trim: true, maxlength: 30, default: '' },
    },
    currentStreakDays: { type: Number, default: 0, min: 0 },
    longestStreakDays: { type: Number, default: 0, min: 0 },
    lastApprovedIstDate: { type: String, default: null },
    totalSubmitted: { type: Number, default: 0, min: 0 },
    totalApproved: { type: Number, default: 0, min: 0 },
    totalPointsEarned: { type: Number, default: 0, min: 0 },
    platformsCompleted: { type: [String], default: [] },
    badges: { type: [String], default: [] },
  },
  { timestamps: true, collection: 'social_media_profiles' }
);

export const SocialMediaProfile = model<ISocialMediaProfile>(
  'SocialMediaProfile',
  socialMediaProfileSchema
);
