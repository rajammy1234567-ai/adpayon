import crypto from 'node:crypto';
import { Schema, model, Document, Types } from 'mongoose';

export type RechargeStatus =
  | 'CREATED'
  | 'POINTS_RESERVED'
  | 'SUBMITTING'
  | 'PENDING'
  | 'SUCCESS'
  | 'FAILED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'RECONCILIATION_REQUIRED';

export const ALLOWED_RECHARGE_TRANSITIONS: Record<RechargeStatus, ReadonlyArray<RechargeStatus>> = {
  CREATED: ['POINTS_RESERVED', 'FAILED'],
  POINTS_RESERVED: ['SUBMITTING', 'REFUND_PENDING', 'REFUNDED'],
  SUBMITTING: ['PENDING', 'SUCCESS', 'FAILED', 'RECONCILIATION_REQUIRED'],
  PENDING: ['SUCCESS', 'FAILED', 'RECONCILIATION_REQUIRED'],
  SUCCESS: [], // Terminal — NEVER refund a confirmed successful recharge automatically
  FAILED: ['REFUND_PENDING', 'REFUNDED'],
  REFUND_PENDING: ['REFUNDED', 'RECONCILIATION_REQUIRED'],
  REFUNDED: [], // Terminal
  RECONCILIATION_REQUIRED: ['PENDING', 'SUCCESS', 'FAILED', 'REFUND_PENDING', 'REFUNDED'],
};

const ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export function generateRechargeCode(): string {
  const bytes = crypto.randomBytes(12);
  let out = 'RCH-';
  for (let i = 0; i < 12; i++) {
    out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  }
  return out;
}

export interface IRechargeTransaction extends Document {
  _id: Types.ObjectId;
  rechargeCode: string; // Permanent public ID RCH-XXXXXXXXXXXX
  userId: Types.ObjectId;
  mobile: string; // Normalized +91XXXXXXXXXX
  operatorCode: string;
  circle?: string;
  planId: string;
  planTitle: string;
  amountPaise: number;
  pointsRequired: number;
  policySnapshot: {
    policyKey: string;
    policyVersion: number;
    pointsPerRupee: number;
  };
  idempotencyKey: string;
  providerName: 'disabled' | 'mock';
  providerRef?: string;
  status: RechargeStatus;
  reserveLedgerId?: Types.ObjectId;
  settlementLedgerId?: Types.ObjectId;
  refundLedgerId?: Types.ObjectId;
  failureReason?: string;
  reconciliationNotes?: string;
  reconciledBy?: Types.ObjectId;
  isSynthetic: boolean;
  attempts: number;
  submittedAt?: Date;
  settledAt?: Date;
  refundedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const rechargeTransactionSchema = new Schema<IRechargeTransaction>(
  {
    rechargeCode: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      uppercase: true,
      default: () => generateRechargeCode(),
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    mobile: {
      type: String,
      required: true,
      trim: true,
      match: [/^\+91[6-9]\d{9}$/, 'Invalid Indian mobile number'],
    },
    operatorCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 32 },
    circle: { type: String, trim: true, maxlength: 48 },
    planId: { type: String, required: true, trim: true, maxlength: 64 },
    planTitle: { type: String, required: true, trim: true, maxlength: 140 },
    amountPaise: {
      type: Number,
      required: true,
      min: 100,
      validate: { validator: Number.isInteger, message: 'amountPaise must be an integer' },
    },
    pointsRequired: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isInteger, message: 'pointsRequired must be an integer' },
    },
    policySnapshot: {
      policyKey: { type: String, required: true },
      policyVersion: { type: Number, required: true },
      pointsPerRupee: { type: Number, required: true },
    },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 200 },
    providerName: { type: String, enum: ['disabled', 'mock'], required: true },
    providerRef: { type: String, trim: true, maxlength: 128 },
    status: {
      type: String,
      enum: [
        'CREATED',
        'POINTS_RESERVED',
        'SUBMITTING',
        'PENDING',
        'SUCCESS',
        'FAILED',
        'REFUND_PENDING',
        'REFUNDED',
        'RECONCILIATION_REQUIRED',
      ],
      required: true,
      default: 'CREATED',
    },
    reserveLedgerId: { type: Schema.Types.ObjectId, ref: 'WalletLedgerEntry' },
    settlementLedgerId: { type: Schema.Types.ObjectId, ref: 'WalletLedgerEntry' },
    refundLedgerId: { type: Schema.Types.ObjectId, ref: 'WalletLedgerEntry' },
    failureReason: { type: String, trim: true, maxlength: 400 },
    reconciliationNotes: { type: String, trim: true, maxlength: 600 },
    reconciledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    isSynthetic: { type: Boolean, required: true, default: false },
    attempts: { type: Number, required: true, default: 0 },
    submittedAt: { type: Date },
    settledAt: { type: Date },
    refundedAt: { type: Date },
  },
  { timestamps: true, collection: 'recharge_transactions' }
);

rechargeTransactionSchema.index({ rechargeCode: 1 }, { unique: true });
rechargeTransactionSchema.index({ idempotencyKey: 1 }, { unique: true });
rechargeTransactionSchema.index({ userId: 1, createdAt: -1, _id: -1 });
rechargeTransactionSchema.index({ status: 1, createdAt: -1 });
rechargeTransactionSchema.index({ providerRef: 1 }, { sparse: true });

export const RechargeTransaction = model<IRechargeTransaction>(
  'RechargeTransaction',
  rechargeTransactionSchema
);
