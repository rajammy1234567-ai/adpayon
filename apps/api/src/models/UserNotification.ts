import { Schema, model, Document, Types } from 'mongoose';
import { INotificationDeepLink, NotificationType } from './NotificationCampaign';

export type UserNotificationPushStatus =
  | 'NOT_SENT'
  | 'SKIPPED_DISABLED'
  | 'SKIPPED_NO_TOKEN'
  | 'QUEUED'
  | 'PROVIDER_ACCEPTED'
  | 'FAILED'
  | 'RECEIPT_OK'
  | 'RECEIPT_ERROR';

export interface IUserNotification extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  campaignId: Types.ObjectId;
  dedupeKey: string;
  title: string;
  body: string;
  type: NotificationType;
  deepLink?: INotificationDeepLink;
  readAt?: Date;
  acknowledgedAt?: Date;
  pushStatus: UserNotificationPushStatus;
  pushError?: string;
  createdAt: Date;
  updatedAt: Date;
}

const userNotificationSchema = new Schema<IUserNotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    campaignId: { type: Schema.Types.ObjectId, ref: 'NotificationCampaign', required: true },
    dedupeKey: { type: String, required: true, trim: true, maxlength: 220 },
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
    },
    deepLink: {
      screen: { type: String, trim: true, maxlength: 64 },
      params: { type: Map, of: String },
    },
    readAt: { type: Date },
    acknowledgedAt: { type: Date },
    pushStatus: {
      type: String,
      enum: [
        'NOT_SENT',
        'SKIPPED_DISABLED',
        'SKIPPED_NO_TOKEN',
        'QUEUED',
        'PROVIDER_ACCEPTED',
        'FAILED',
        'RECEIPT_OK',
        'RECEIPT_ERROR',
      ],
      required: true,
      default: 'NOT_SENT',
    },
    pushError: { type: String, maxlength: 300 },
  },
  { timestamps: true }
);

// Prevent duplicate logical notifications per user
userNotificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true });
userNotificationSchema.index({ userId: 1, createdAt: -1, _id: -1 });
userNotificationSchema.index({ userId: 1, readAt: 1 });
userNotificationSchema.index({ campaignId: 1, pushStatus: 1 });

export const UserNotification = model<IUserNotification>('UserNotification', userNotificationSchema);
