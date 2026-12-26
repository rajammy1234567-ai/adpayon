import { Schema, model } from 'mongoose';

const currencyLimitSchema = new Schema(
  {
    minMinor: { type: Number, default: 10000, min: 0, validate: Number.isInteger },
    maxMinor: { type: Number, default: 1000000, min: 0, validate: Number.isInteger },
    dailyLimitMinor: { type: Number, default: 2500000, min: 0, validate: Number.isInteger },
    monthlyLimitMinor: { type: Number, default: 20000000, min: 0, validate: Number.isInteger },
    feePercentBps: { type: Number, default: 0, min: 0, max: 2500, validate: Number.isInteger },
    fixedFeeMinor: { type: Number, default: 0, min: 0, validate: Number.isInteger },
  },
  { _id: false }
);

const schema = new Schema(
  {
    key: { type: String, default: 'wallet', unique: true },
    livePayoutsEnabled: { type: Boolean, default: false },
    emergencyDisabled: { type: Boolean, default: false },
    inrEnabled: { type: Boolean, default: false },
    usdEnabled: { type: Boolean, default: false },
    methods: {
      upi: { type: Boolean, default: false },
      inrBank: { type: Boolean, default: false },
      usdInternationalBank: { type: Boolean, default: false },
    },
    supportedCountries: {
      type: [String],
      default: ['IN', 'US'],
    },
    kycRequired: { type: Boolean, default: true },
    beneficiaryVerificationRequired: { type: Boolean, default: true },
    inrLimits: {
      type: currencyLimitSchema,
      default: () => ({
        minMinor: 10000,
        maxMinor: 1000000,
        dailyLimitMinor: 2500000,
        monthlyLimitMinor: 20000000,
        feePercentBps: 0,
        fixedFeeMinor: 0,
      }),
    },
    usdLimits: {
      type: currencyLimitSchema,
      default: () => ({
        minMinor: 1000,
        maxMinor: 50000,
        dailyLimitMinor: 100000,
        monthlyLimitMinor: 500000,
        feePercentBps: 0,
        fixedFeeMinor: 0,
      }),
    },
    // Integer paise for 1 USD; explicit admin rate, never guessed or hardcoded.
    paisePerUsd: {
      type: Number,
      min: 1,
      validate: (v: any) => v == null || Number.isSafeInteger(v),
      default: null,
    },
    usdInstructions: { type: String, maxlength: 1000, default: '' },
    payoutProviderStatus: {
      type: String,
      enum: ['DISABLED_PENDING_COMPLIANCE', 'MANUAL_REVIEW'],
      default: 'DISABLED_PENDING_COMPLIANCE',
    },
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);

export const RedemptionPolicy = model('RedemptionPolicy', schema);
