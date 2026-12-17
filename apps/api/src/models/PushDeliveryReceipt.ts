import { Schema, model, Document, Types } from 'mongoose';

export type ReceiptStatus =
  | 'PENDING_RECEIPT'
  | 'DELIVERED_TO_PROVIDER'
  | 'ERROR'
  | 'RETRY_SCHEDULED'
  | 'PERMANENT_FAILURE';

export interface IPushDeliveryReceipt extends Document {
  _id: Types.ObjectId;
  campaignId: Types.ObjectId;
  userNotificationId: Types.ObjectId;
  userId: Types.ObjectId;
  tokenId: Types.ObjectId;
  provider: 'expo_fcm' | 'mock' | 'disabled';
  ticketId?: string;
  status: ReceiptStatus;
  errorCode?: string;
  errorMessage?: string;
  attempts: number;
  nextAttemptAt?: Date;
  checkedAt?: Date;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days bounded retention

const pushDeliveryReceiptSchema = new Schema<IPushDeliveryReceipt>(
  {
    campaignId: { type: Schema.Types.ObjectId, ref: 'NotificationCampaign', required: true },
    userNotificationId: { type: Schema.Types.ObjectId, ref: 'UserNotification', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    tokenId: { type: Schema.Types.ObjectId, ref: 'DevicePushToken', required: true },
    provider: { type: String, enum: ['expo_fcm', 'mock', 'disabled'], required: true },
    ticketId: { type: String, trim: true, maxlength: 128 },
    status: {
      type: String,
      enum: ['PENDING_RECEIPT', 'DELIVERED_TO_PROVIDER', 'ERROR', 'RETRY_SCHEDULED', 'PERMANENT_FAILURE'],
      required: true,
      default: 'PENDING_RECEIPT',
    },
    errorCode: { type: String, trim: true, maxlength: 64 },
    errorMessage: { type: String, trim: true, maxlength: 300 },
    attempts: { type: Number, required: true, default: 1 },
    nextAttemptAt: { type: Date },
    checkedAt: { type: Date },
    expiresAt: {
      type: Date,
      required: true,
      default: () => new Date(Date.now() + RETENTION_MS),
    },
  },
  { timestamps: true }
);

// TTL index for automatic bounded retention (30 days)
pushDeliveryReceiptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
pushDeliveryReceiptSchema.index({ status: 1, nextAttemptAt: 1 });
pushDeliveryReceiptSchema.index({ campaignId: 1, status: 1 });
pushDeliveryReceiptSchema.index({ ticketId: 1 }, { sparse: true });

export const PushDeliveryReceipt = model<IPushDeliveryReceipt>(
  'PushDeliveryReceipt',
  pushDeliveryReceiptSchema
);
