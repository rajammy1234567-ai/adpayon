import { Schema, model, Document, Types } from 'mongoose';

export type BeneficiaryMethod = 'UPI' | 'INR_BANK' | 'USD_INTERNATIONAL_BANK';
export type BeneficiaryVerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface IPayoutBeneficiary extends Document {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  currency: 'INR' | 'USD';
  method: BeneficiaryMethod;
  label: string;
  countryCode: string;
  details: {
    upiId?: string;
    accountHolderName: string;
    accountNumberMasked?: string;
    accountNumberLast4?: string;
    ifscCode?: string;
    bankName?: string;
    swiftBic?: string;
    ibanOrRouting?: string;
    bankCountry?: string;
  };
  verificationStatus: BeneficiaryVerificationStatus;
  rejectionReason?: string;
  isDefault: boolean;
  verifiedBy?: Types.ObjectId | null;
  verifiedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const payoutBeneficiarySchema = new Schema<IPayoutBeneficiary>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    currency: { type: String, enum: ['INR', 'USD'], required: true, index: true },
    method: {
      type: String,
      enum: ['UPI', 'INR_BANK', 'USD_INTERNATIONAL_BANK'],
      required: true,
    },
    label: { type: String, required: true, trim: true, maxlength: 100 },
    countryCode: { type: String, required: true, trim: true, uppercase: true, minlength: 2, maxlength: 3 },
    details: {
      upiId: { type: String, trim: true, maxlength: 120 },
      accountHolderName: { type: String, required: true, trim: true, maxlength: 140 },
      accountNumberMasked: { type: String, trim: true, maxlength: 40 },
      accountNumberLast4: { type: String, trim: true, maxlength: 4 },
      ifscCode: { type: String, trim: true, uppercase: true, maxlength: 20 },
      bankName: { type: String, trim: true, maxlength: 140 },
      swiftBic: { type: String, trim: true, uppercase: true, maxlength: 20 },
      ibanOrRouting: { type: String, trim: true, maxlength: 60 },
      bankCountry: { type: String, trim: true, uppercase: true, maxlength: 3 },
    },
    verificationStatus: {
      type: String,
      enum: ['PENDING', 'VERIFIED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    rejectionReason: { type: String, trim: true, maxlength: 400, default: '' },
    isDefault: { type: Boolean, default: false },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'payout_beneficiaries' }
);

payoutBeneficiarySchema.index({ userId: 1, currency: 1, createdAt: -1 });

export const PayoutBeneficiary = model<IPayoutBeneficiary>('PayoutBeneficiary', payoutBeneficiarySchema);
