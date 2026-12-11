import { Schema, model, Document } from 'mongoose';

export interface IOtpRateLimit extends Document {
  mobile: string;
  lastSentAt?: Date | null;
  inFlightUntil?: Date | null;
  hourWindowStart: Date;
  hourCount: number;
  dayWindowStart: Date;
  dayCount: number;
  expiresAt: Date;
}

const otpRateLimitSchema = new Schema<IOtpRateLimit>(
  {
    mobile: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    lastSentAt: {
      type: Date,
      default: null,
    },
    inFlightUntil: {
      type: Date,
      default: null,
    },
    hourWindowStart: {
      type: Date,
      required: true,
    },
    hourCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    dayWindowStart: {
      type: Date,
      required: true,
    },
    dayCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    collection: 'otp_rate_limits',
  }
);

otpRateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OtpRateLimit = model<IOtpRateLimit>('OtpRateLimit', otpRateLimitSchema);
