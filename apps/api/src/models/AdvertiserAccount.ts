import { Schema, model, Document, Types } from 'mongoose';
import { SPONSOR_ID_REGEX } from '../utils/publicIds';

export type AdvertiserAccountStatus =
  | 'PENDING_APPROVAL'
  | 'ACTIVE'
  | 'REJECTED'
  | 'SUSPENDED';

export interface IAdvertiserAccount extends Document {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  businessName: string;
  contactPerson: string;
  mobile: string;
  email?: string;
  passwordHash: string;
  website?: string;
  businessRegNumber?: string;
  status: AdvertiserAccountStatus;
  rejectionReason?: string;
  suspensionReason?: string;
  approvedAt?: Date;
  approvedBy?: Types.ObjectId;
  sponsorRef?: Types.ObjectId;
  sponsorId?: string; // Permanent canonical SPN-XXXXXXXXXXXX
  // Authoritative integer minor currency units (paise) — strictly separate from customer points
  budgetBalancePaise: number;
  reservedBudgetPaise: number;
  spentBudgetPaise: number;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const advertiserAccountSchema = new Schema<IAdvertiserAccount>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: false },
    businessName: { type: String, required: true, trim: true, maxlength: 140 },
    contactPerson: { type: String, required: true, trim: true, maxlength: 100 },
    mobile: {
      type: String,
      required: true,
      trim: true,
      match: [/^\+?[1-9]\d{9,14}$/, 'Invalid mobile number format'],
    },
    email: { type: String, trim: true, lowercase: true, maxlength: 160 },
    passwordHash: { type: String, required: true, select: false },
    website: { type: String, trim: true, maxlength: 240 },
    businessRegNumber: { type: String, trim: true, maxlength: 80 },
    status: {
      type: String,
      enum: ['PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'SUSPENDED'],
      required: true,
      default: 'PENDING_APPROVAL',
    },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    suspensionReason: { type: String, trim: true, maxlength: 500 },
    approvedAt: { type: Date },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    sponsorRef: { type: Schema.Types.ObjectId, ref: 'Sponsor', immutable: true },
    sponsorId: {
      type: String,
      trim: true,
      uppercase: true,
      immutable: true,
      validate: {
        validator: (v: string | undefined) => !v || SPONSOR_ID_REGEX.test(v),
        message: 'Sponsor ID must match format SPN-XXXXXXXXXXXX',
      },
    },
    budgetBalancePaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'budgetBalancePaise must be an integer' },
    },
    reservedBudgetPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'reservedBudgetPaise must be an integer' },
    },
    spentBudgetPaise: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'spentBudgetPaise must be an integer' },
    },
    lastLoginAt: { type: Date },
  },
  { timestamps: true, collection: 'advertiser_accounts' }
);

advertiserAccountSchema.index({ mobile: 1 }, { unique: true });
advertiserAccountSchema.index({ userId: 1 }, { unique: true, sparse: true });
advertiserAccountSchema.index({ email: 1 }, { unique: true, sparse: true });
advertiserAccountSchema.index({ sponsorRef: 1 }, { unique: true, sparse: true });
advertiserAccountSchema.index({ sponsorId: 1 }, { sparse: true });
advertiserAccountSchema.index({ status: 1, createdAt: -1 });

export const AdvertiserAccount = model<IAdvertiserAccount>(
  'AdvertiserAccount',
  advertiserAccountSchema
);
