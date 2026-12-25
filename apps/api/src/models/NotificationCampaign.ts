import { Schema, model, Document, Types } from 'mongoose';

export type NotificationType =
  | 'TASK_PUBLISHED'
  | 'TASK_APPROVED'
  | 'TASK_REJECTED'
  | 'WALLET_CREDIT'
  | 'REFERRAL_JOINED'
  | 'RANK_UPGRADED'
  | 'ADMIN_ANNOUNCEMENT';

export type NotificationCampaignStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'PARTIAL_FAILURE'
  | 'FAILED'
  | 'CANCELLED';

export type NotificationAudienceType =
  | 'ALL_ELIGIBLE'
  | 'SELECTED_USERS'
  | 'ACTIVE_USERS'
  | 'RANK_GROUP'
  | 'TASK_ELIGIBLE'
  | 'SINGLE_USER'
  | 'DOWNLINE';

export interface INotificationDeepLink {
  screen: string;
  params?: Record<string, string>;
}

export interface INotificationCampaign extends Document {
  _id: Types.ObjectId;
  title: string;
  body: string;
  type: NotificationType;
  status: NotificationCampaignStatus;
  dedupeKey?: string;
  deepLink?: INotificationDeepLink;
  audienceType: NotificationAudienceType;
  audienceFilter: {
    userIds?: Types.ObjectId[];
    rankCodes?: string[];
    minRankOrder?: number;
    taskId?: Types.ObjectId;
    activeWithinDays?: number;
    hostUserId?: Types.ObjectId;
  };
  environment: string;
  scheduledFor: Date;
  startedAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  cancelledBy?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  workerId?: string;
  leaseExpiresAt?: Date;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt?: Date;
  lastError?: string;
  cursorLastUserId?: Types.ObjectId;
  sourceEntity?: {
    entityType?: string;
    entityId?: string;
  };
  metrics: {
    audienceCount: number;
    inAppCreated: number;
    pushAttempted: number;
    pushAccepted: number;
    pushFailed: number;
    invalidTokensCleaned: number;
  };
  createdAt: Date;
  updatedAt: Date;
}

const notificationCampaignSchema = new Schema<INotificationCampaign>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    body: { type: String, required: true, trim: true, maxlength: 500 },
    type: {
      type: String,
      enum: [
        'TASK_PUBLISHED',
        'TASK_APPROVED',
        'TASK_REJECTED',
        'WALLET_CREDIT',
        'REFERRAL_JOINED',
        'RANK_UPGRADED',
        'ADMIN_ANNOUNCEMENT',
      ],
      required: true,
      default: 'ADMIN_ANNOUNCEMENT',
    },
    status: {
      type: String,
      enum: ['DRAFT', 'SCHEDULED', 'PROCESSING', 'COMPLETED', 'PARTIAL_FAILURE', 'FAILED', 'CANCELLED'],
      required: true,
      default: 'DRAFT',
    },
    dedupeKey: { type: String, trim: true, maxlength: 200 },
    deepLink: {
      screen: { type: String, trim: true, maxlength: 64 },
      params: { type: Map, of: String },
    },
    audienceType: {
      type: String,
      enum: ['ALL_ELIGIBLE', 'SELECTED_USERS', 'ACTIVE_USERS', 'RANK_GROUP', 'TASK_ELIGIBLE', 'SINGLE_USER', 'DOWNLINE'],
      required: true,
      default: 'ALL_ELIGIBLE',
    },
    audienceFilter: {
      userIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      rankCodes: [{ type: String, trim: true }],
      minRankOrder: { type: Number },
      taskId: { type: Schema.Types.ObjectId, ref: 'Task' },
      activeWithinDays: { type: Number, min: 1, max: 365 },
      hostUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    environment: { type: String, required: true, trim: true, default: 'development' },
    scheduledFor: { type: Date, required: true, default: Date.now },
    startedAt: { type: Date },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    workerId: { type: String, trim: true, maxlength: 128 },
    leaseExpiresAt: { type: Date },
    attemptCount: { type: Number, required: true, default: 0 },
    maxAttempts: { type: Number, required: true, default: 5 },
    nextRetryAt: { type: Date },
    lastError: { type: String, maxlength: 500 },
    cursorLastUserId: { type: Schema.Types.ObjectId },
    sourceEntity: {
      entityType: { type: String, trim: true, maxlength: 64 },
      entityId: { type: String, trim: true, maxlength: 64 },
    },
    metrics: {
      audienceCount: { type: Number, required: true, default: 0 },
      inAppCreated: { type: Number, required: true, default: 0 },
      pushAttempted: { type: Number, required: true, default: 0 },
      pushAccepted: { type: Number, required: true, default: 0 },
      pushFailed: { type: Number, required: true, default: 0 },
      invalidTokensCleaned: { type: Number, required: true, default: 0 },
    },
  },
  { timestamps: true }
);

notificationCampaignSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });
notificationCampaignSchema.index({ status: 1, scheduledFor: 1, leaseExpiresAt: 1 });
notificationCampaignSchema.index({ status: 1, nextRetryAt: 1 });
notificationCampaignSchema.index({ type: 1, createdAt: -1 });
notificationCampaignSchema.index({ createdAt: -1 });

export const NotificationCampaign = model<INotificationCampaign>(
  'NotificationCampaign',
  notificationCampaignSchema
);
