import { Schema, model, Document, Types } from 'mongoose';

export type DevicePlatform = 'android' | 'ios';
export type DeviceDeactivationReason =
  | 'LOGOUT'
  | 'ACCOUNT_SWITCH'
  | 'DEVICE_NOT_REGISTERED'
  | 'INVALID_TOKEN'
  | 'USER_DISABLED';

export interface IDevicePushToken extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  token: string;
  platform: DevicePlatform;
  environment: string;
  appVersion?: string;
  deviceLabel?: string;
  active: boolean;
  pushEnabled: boolean;
  lastSeenAt: Date;
  deactivatedAt?: Date;
  deactivationReason?: DeviceDeactivationReason;
  createdAt: Date;
  updatedAt: Date;
}

const devicePushTokenSchema = new Schema<IDevicePushToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    token: { type: String, required: true, trim: true, maxlength: 256 },
    platform: { type: String, enum: ['android', 'ios'], required: true, default: 'android' },
    environment: { type: String, required: true, trim: true, default: 'development' },
    appVersion: { type: String, trim: true, maxlength: 32 },
    deviceLabel: { type: String, trim: true, maxlength: 64 },
    active: { type: Boolean, required: true, default: true },
    pushEnabled: { type: Boolean, required: true, default: true },
    lastSeenAt: { type: Date, required: true, default: Date.now },
    deactivatedAt: { type: Date },
    deactivationReason: {
      type: String,
      enum: ['LOGOUT', 'ACCOUNT_SWITCH', 'DEVICE_NOT_REGISTERED', 'INVALID_TOKEN', 'USER_DISABLED'],
    },
  },
  { timestamps: true }
);

// Strictly enforce unique token ownership across the entire database
devicePushTokenSchema.index({ token: 1 }, { unique: true });
devicePushTokenSchema.index({ userId: 1, active: 1, environment: 1 });
devicePushTokenSchema.index({ environment: 1, active: 1, pushEnabled: 1 });

export const DevicePushToken = model<IDevicePushToken>('DevicePushToken', devicePushTokenSchema);
