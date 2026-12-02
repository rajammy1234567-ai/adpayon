import { Schema, model, Document, Types } from 'mongoose';

export interface IReferralLevelRule {
  level: number;
  enabled: boolean;
  percentage: number;
  fixedPoints: number;
}

export interface IReferralPolicy extends Document {
  key: string;
  referralSystemEnabled: boolean;
  rewardsEnabled: boolean;
  maxLevels: number;
  levels: IReferralLevelRule[];
  eligibility: {
    requireActiveSponsor: boolean;
    requireActiveSourceUser: boolean;
    minActivityPoints: number;
    dailyMaxPointsPerEarner: number;
    monthlyMaxPointsPerEarner: number;
    eligibleSources: {
      offerApproval: boolean;
      taskCompletion: boolean;
    };
  };
  eligibilityRulesText: string[];
  updatedBy?: Types.ObjectId | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export function buildDefaultReferralLevels(): IReferralLevelRule[] {
  return Array.from({ length: 8 }, (_, idx) => ({
    level: idx + 1,
    enabled: false,
    percentage: 0,
    fixedPoints: 0,
  }));
}

export const DEFAULT_ELIGIBILITY_RULES_TEXT: string[] = [
  'Each user can link only one permanent direct sponsor at signup.',
  'Referral network tracks up to 8 verified levels (Level 1 direct, Levels 2-8 indirect).',
  'Referral rewards are promotional, non-withdrawable ADPAYON Points only.',
  'Rewards apply only to genuine verified activity when referral rewards are enabled by Admin.',
  'Self-referrals, duplicate accounts, and circular referrals are strictly prohibited.',
];

const referralLevelRuleSchema = new Schema<IReferralLevelRule>(
  {
    level: { type: Number, required: true, min: 1, max: 8 },
    enabled: { type: Boolean, default: false },
    percentage: { type: Number, default: 0, min: 0, max: 100 },
    fixedPoints: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const referralPolicySchema = new Schema<IReferralPolicy>(
  {
    key: { type: String, default: 'global', unique: true },
    referralSystemEnabled: { type: Boolean, default: true },
    rewardsEnabled: { type: Boolean, default: false },
    maxLevels: { type: Number, default: 8, min: 1, max: 8 },
    levels: {
      type: [referralLevelRuleSchema],
      default: buildDefaultReferralLevels,
    },
    eligibility: {
      requireActiveSponsor: { type: Boolean, default: true },
      requireActiveSourceUser: { type: Boolean, default: true },
      minActivityPoints: { type: Number, default: 1, min: 0 },
      dailyMaxPointsPerEarner: { type: Number, default: 500, min: 0 },
      monthlyMaxPointsPerEarner: { type: Number, default: 5000, min: 0 },
      eligibleSources: {
        offerApproval: { type: Boolean, default: true },
        taskCompletion: { type: Boolean, default: true },
      },
    },
    eligibilityRulesText: {
      type: [String],
      default: () => [...DEFAULT_ELIGIBILITY_RULES_TEXT],
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    version: { type: Number, default: 1 },
  },
  {
    timestamps: true,
    collection: 'referral_policies',
  }
);

export const ReferralPolicy = model<IReferralPolicy>('ReferralPolicy', referralPolicySchema);
