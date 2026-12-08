import { Schema, model, Document, Types } from 'mongoose';
import {
  RANK_TIERS,
  RANK_POLICY_AMBIGUITIES,
  RankKey,
  PolicyApprovalStatus,
} from '@adpayon/shared';

export interface IRankTierConfig {
  order: number;
  key: RankKey;
  name: string;
  totalIncomeThreshold: number;
  directJoiningRequired: number;
  totalTeamRequired: number;
  teamRankRequirements: Record<string, number>;
  proposedReward: string;
  proposedMonthlyUsd: number;
  policyStatus: PolicyApprovalStatus;
  badgeColor: string;
}

export interface IRankPolicy extends Document {
  key: string;
  policyStatus: PolicyApprovalStatus;
  incomeBasisApproved: boolean;
  automaticRewardsEnabled: boolean;
  monthlyIncomePayoutsEnabled: boolean;
  tiers: IRankTierConfig[];
  ambiguityNotes: string[];
  version: number;
  updatedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const rankTierSchema = new Schema<IRankTierConfig>(
  {
    order: { type: Number, required: true, min: 1, max: 8 },
    key: { type: String, required: true },
    name: { type: String, required: true },
    totalIncomeThreshold: { type: Number, required: true, min: 0 },
    directJoiningRequired: { type: Number, required: true, min: 0 },
    totalTeamRequired: { type: Number, required: true, min: 0 },
    teamRankRequirements: { type: Schema.Types.Mixed, default: {} },
    proposedReward: { type: String, required: true },
    proposedMonthlyUsd: { type: Number, required: true, min: 0 },
    policyStatus: {
      type: String,
      enum: ['PENDING_POLICY_APPROVAL', 'APPROVED', 'DISABLED'],
      default: 'PENDING_POLICY_APPROVAL',
    },
    badgeColor: { type: String, default: '#94A3B8' },
  },
  { _id: false }
);

const rankPolicySchema = new Schema<IRankPolicy>(
  {
    key: { type: String, default: 'global', unique: true },
    policyStatus: {
      type: String,
      enum: ['PENDING_POLICY_APPROVAL', 'APPROVED', 'DISABLED'],
      default: 'PENDING_POLICY_APPROVAL',
    },
    incomeBasisApproved: { type: Boolean, default: false },
    automaticRewardsEnabled: { type: Boolean, default: false },
    monthlyIncomePayoutsEnabled: { type: Boolean, default: false },
    tiers: {
      type: [rankTierSchema],
      default: () =>
        RANK_TIERS.map((t) => ({
          ...t,
          teamRankRequirements: { ...t.teamRankRequirements },
        })),
    },
    ambiguityNotes: {
      type: [String],
      default: () => [...RANK_POLICY_AMBIGUITIES],
    },
    version: { type: Number, default: 1 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    collection: 'rank_policies',
  }
);

export const RankPolicy = model<IRankPolicy>('RankPolicy', rankPolicySchema);
