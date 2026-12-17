import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  RANK_TIERS,
  RANK_POLICY_AMBIGUITIES,
  PROPOSED_INCOME_LEVELS,
  PROPOSED_INCOME_TOTAL_PERCENTAGE,
  evaluateAllRanks,
  RankTierDefinition,
} from '@adpayon/shared';
import { RankPolicy } from '../models/RankPolicy';
import { User } from '../models/User';
import { AdminAuditLog } from '../models/AdminAuditLog';
import { policyCache } from '../utils/boundedCache';

async function getOrCreateRankPolicy() {
  return policyCache.getOrLoad('rankPolicy:global', async () => {
    let policy = await RankPolicy.findOne({ key: 'global' }).lean();
    if (!policy) {
      const created = await RankPolicy.create({ key: 'global' });
      policy = created.toObject();
    }
    return policy;
  });
}

/**
 * GET /api/ranks/catalogue
 * Returns all 8 proposed rank tiers, proposed 8-level income plan, and policy status.
 */
export async function getRankCatalogue(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const policy = await getOrCreateRankPolicy();
  res.json({
    success: true,
    data: {
      policyStatus: policy.policyStatus,
      incomeBasisApproved: policy.incomeBasisApproved,
      automaticRewardsEnabled: policy.automaticRewardsEnabled,
      monthlyIncomePayoutsEnabled: policy.monthlyIncomePayoutsEnabled,
      version: policy.version,
      tiers: policy.tiers,
      ambiguityNotes: policy.ambiguityNotes ?? RANK_POLICY_AMBIGUITIES,
      proposedIncomePlan: {
        levels: PROPOSED_INCOME_LEVELS,
        totalPercentage: PROPOSED_INCOME_TOTAL_PERCENTAGE,
        monetaryPayoutsEnabled: false,
        policyStatus: 'PENDING_POLICY_APPROVAL',
      },
    },
  });
}

/**
 * GET /api/ranks/my-progress
 * Evaluates the authenticated user's rank progress using bounded aggregate counts.
 */
export async function getMyRankProgress(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user?._id?.toString();
  if (!userId) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    return;
  }

  const [user, policy, directCount, totalTeamCount] = await Promise.all([
    User.findById(userId).select('name referralCode pointsBalance').lean(),
    getOrCreateRankPolicy(),
    User.countDocuments({ sponsorId: req.user!._id }),
    User.countDocuments({ ancestors: req.user!._id }),
  ]);

  if (!user) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
    return;
  }

  const tiers = (policy.tiers && policy.tiers.length > 0 ? policy.tiers : RANK_TIERS) as readonly RankTierDefinition[];

  const evaluation = evaluateAllRanks(
    {
      directCount,
      totalTeamCount,
      totalIncome: policy.incomeBasisApproved ? ((user as any).pointsBalance ?? 0) : null,
      incomeBasisApproved: Boolean(policy.incomeBasisApproved),
      teamRankCounts: {},
    },
    tiers
  );

  res.json({
    success: true,
    data: {
      currentVerifiedRank: policy.policyStatus === 'APPROVED' ? evaluation.highestQualifiedRank : null,
      displayRankLabel:
        policy.policyStatus === 'APPROVED' && evaluation.highestQualifiedRank
          ? evaluation.highestQualifiedRank
          : 'Unranked (Policy Pending Approval)',
      qualifiedUnderProposedRules: evaluation.highestQualifiedRank,
      nextRank: evaluation.nextRank,
      metrics: {
        directCount,
        totalTeamCount,
        totalIncome: policy.incomeBasisApproved ? ((user as any).pointsBalance ?? 0) : null,
        incomeBasisApproved: Boolean(policy.incomeBasisApproved),
      },
      policyStatus: policy.policyStatus,
      automaticRewardsEnabled: policy.automaticRewardsEnabled,
      monthlyIncomePayoutsEnabled: policy.monthlyIncomePayoutsEnabled,
      ambiguityNotes: policy.ambiguityNotes ?? RANK_POLICY_AMBIGUITIES,
      evaluations: evaluation.evaluations,
    },
  });
}

/**
 * GET /api/admin/ranks/policy
 */
export async function getAdminRankPolicy(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const policy = await getOrCreateRankPolicy();
  res.json({ success: true, data: policy });
}

/**
 * PUT /api/admin/ranks/policy
 */
export async function updateAdminRankPolicy(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { policyStatus, incomeBasisApproved, automaticRewardsEnabled, monthlyIncomePayoutsEnabled, tiers } =
    req.body || {};

  const existing = await RankPolicy.findOne({ key: 'global' });
  const nextVersion = (existing?.version ?? 0) + 1;

  const updated = await RankPolicy.findOneAndUpdate(
    { key: 'global' },
    {
      $set: {
        ...(policyStatus ? { policyStatus } : {}),
        ...(typeof incomeBasisApproved === 'boolean' ? { incomeBasisApproved } : {}),
        ...(typeof automaticRewardsEnabled === 'boolean' ? { automaticRewardsEnabled } : {}),
        ...(typeof monthlyIncomePayoutsEnabled === 'boolean' ? { monthlyIncomePayoutsEnabled } : {}),
        ...(Array.isArray(tiers) && tiers.length === 8 ? { tiers } : {}),
        version: nextVersion,
        updatedBy: req.user?._id ?? null,
      },
    },
    { upsert: true, new: true }
  ).lean();

  if (req.user?._id) {
    await AdminAuditLog.create({
      adminId: req.user._id,
      action: 'UPDATE_RANK_POLICY',
      metadata: {
        targetType: 'RankPolicy',
        targetId: updated?._id?.toString() ?? 'global',
        version: nextVersion,
        policyStatus: updated?.policyStatus,
        incomeBasisApproved: updated?.incomeBasisApproved,
      },
    } as any);
  }

  res.json({ success: true, data: updated });
}
