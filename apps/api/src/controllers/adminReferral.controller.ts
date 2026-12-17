import { Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import {
  User,
  WalletLedgerEntry,
  AdminAuditLog,
  AuthSecurityEvent,
  RankPolicy,
} from '../models';
import { evaluateAllRanks, RANK_TIERS, RankTierDefinition } from '@adpayon/shared';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  MAX_REFERRAL_LEVELS,
  getOrCreateReferralPolicy,
  reverseReferralLedgerEntry,
  auditReferralIntegrity,
} from '../services/referralService';
import { maskMobile, maskName } from './referral.controller';

const updatePolicySchema = z.object({
  referralSystemEnabled: z.boolean().optional(),
  rewardsEnabled: z.boolean().optional(),
  maxLevels: z.number().int().min(1).max(MAX_REFERRAL_LEVELS).optional(),
  levels: z
    .array(
      z.object({
        level: z.number().int().min(1).max(MAX_REFERRAL_LEVELS),
        enabled: z.boolean(),
        percentage: z.number().min(0).max(100),
        fixedPoints: z.number().int().min(0),
      })
    )
    .optional(),
  eligibility: z
    .object({
      requireActiveSponsor: z.boolean().optional(),
      requireActiveSourceUser: z.boolean().optional(),
      minActivityPoints: z.number().int().min(0).optional(),
      dailyMaxPointsPerEarner: z.number().int().min(0).optional(),
      monthlyMaxPointsPerEarner: z.number().int().min(0).optional(),
      eligibleSources: z
        .object({
          offerApproval: z.boolean().optional(),
          taskCompletion: z.boolean().optional(),
        })
        .optional(),
    })
    .optional(),
  eligibilityRulesText: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
});

/**
 * GET /api/admin/referrals/policy
 */
export async function getAdminReferralPolicy(
  _req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const policy = await getOrCreateReferralPolicy();
  res.status(200).json({ success: true, data: policy });
}

/**
 * PUT /api/admin/referrals/policy
 */
export async function updateAdminReferralPolicy(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const parsed = updatePolicySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const policy = await getOrCreateReferralPolicy();
  const data = parsed.data;

  if (typeof data.referralSystemEnabled === 'boolean') {
    policy.referralSystemEnabled = data.referralSystemEnabled;
  }
  if (typeof data.rewardsEnabled === 'boolean') {
    policy.rewardsEnabled = data.rewardsEnabled;
  }
  if (typeof data.maxLevels === 'number') {
    policy.maxLevels = data.maxLevels;
  }
  if (data.levels) {
    const levelMap = new Map(data.levels.map((l) => [l.level, l]));
    policy.levels = Array.from({ length: MAX_REFERRAL_LEVELS }, (_, i) => {
      const lvl = i + 1;
      return levelMap.get(lvl) || policy.levels.find((p) => p.level === lvl) || {
        level: lvl,
        enabled: false,
        percentage: 0,
        fixedPoints: 0,
      };
    });
  }
  if (data.eligibility) {
    if (typeof data.eligibility.requireActiveSponsor === 'boolean') {
      policy.eligibility.requireActiveSponsor = data.eligibility.requireActiveSponsor;
    }
    if (typeof data.eligibility.requireActiveSourceUser === 'boolean') {
      policy.eligibility.requireActiveSourceUser = data.eligibility.requireActiveSourceUser;
    }
    if (typeof data.eligibility.minActivityPoints === 'number') {
      policy.eligibility.minActivityPoints = data.eligibility.minActivityPoints;
    }
    if (typeof data.eligibility.dailyMaxPointsPerEarner === 'number') {
      policy.eligibility.dailyMaxPointsPerEarner = data.eligibility.dailyMaxPointsPerEarner;
    }
    if (typeof data.eligibility.monthlyMaxPointsPerEarner === 'number') {
      policy.eligibility.monthlyMaxPointsPerEarner = data.eligibility.monthlyMaxPointsPerEarner;
    }
    if (data.eligibility.eligibleSources) {
      if (typeof data.eligibility.eligibleSources.offerApproval === 'boolean') {
        policy.eligibility.eligibleSources.offerApproval = data.eligibility.eligibleSources.offerApproval;
      }
      if (typeof data.eligibility.eligibleSources.taskCompletion === 'boolean') {
        policy.eligibility.eligibleSources.taskCompletion = data.eligibility.eligibleSources.taskCompletion;
      }
    }
  }
  if (data.eligibilityRulesText) {
    policy.eligibilityRulesText = data.eligibilityRulesText;
  }

  policy.updatedBy = req.user!._id;
  policy.version = (policy.version || 1) + 1;
  await policy.save();

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'REFERRAL_POLICY_UPDATED',
    targetEntity: 'ReferralPolicy',
    targetId: policy._id.toString(),
    details: {
      referralSystemEnabled: policy.referralSystemEnabled,
      rewardsEnabled: policy.rewardsEnabled,
      maxLevels: policy.maxLevels,
      version: policy.version,
    },
    ipAddress: req.ip || 'unknown',
  });

  res.status(200).json({ success: true, data: policy });
}

/**
 * GET /api/admin/referrals/overview
 */
export async function getAdminReferralOverview(
  _req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const [
    totalUsers,
    sponsoredUsers,
    activeReferrers,
    confirmedPointsAgg,
    reversedPointsAgg,
    policy,
  ] = await Promise.all([
    User.countDocuments({ role: 'USER' }),
    User.countDocuments({ role: 'USER', sponsorId: { $ne: null } }),
    User.countDocuments({ role: 'USER', directReferralsCount: { $gt: 0 } }),
    WalletLedgerEntry.aggregate([
      { $match: { entryType: 'REFERRAL_COMMISSION', status: 'CONFIRMED' } },
      { $group: { _id: null, pts: { $sum: '$pointsEquivalent' }, count: { $sum: 1 } } },
    ]),
    WalletLedgerEntry.aggregate([
      { $match: { entryType: 'REFERRAL_COMMISSION', status: 'REVERSED' } },
      { $group: { _id: null, pts: { $sum: '$pointsEquivalent' }, count: { $sum: 1 } } },
    ]),
    getOrCreateReferralPolicy(),
  ]);

  res.status(200).json({
    success: true,
    data: {
      totalUsers,
      sponsoredUsers,
      activeReferrers,
      totalConfirmedPoints: confirmedPointsAgg[0]?.pts || 0,
      totalConfirmedEntries: confirmedPointsAgg[0]?.count || 0,
      totalReversedPoints: reversedPointsAgg[0]?.pts || 0,
      totalReversedEntries: reversedPointsAgg[0]?.count || 0,
      referralSystemEnabled: policy.referralSystemEnabled,
      rewardsEnabled: policy.rewardsEnabled,
    },
  });
}

/**
 * GET /api/admin/referrals/users?q=&page=1&limit=20
 * Search users by name, mobile, or referralCode; inspect sponsor (read-only).
 */
export async function searchAdminReferralUsers(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const q = String(req.query.q || '').trim();
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));

  const filter: Record<string, any> = { role: 'USER' };
  if (q) {
    const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { referralCode: regex }, { mobile: regex }, { email: regex }];
  }

  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select('name mobile email referralCode status sponsorId ancestors directReferralsCount createdAt')
      .populate('sponsorId', 'name referralCode mobile')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);

  const userIds = users.map((u) => u._id);
  const downlineAgg = await User.aggregate([
    { $match: { ancestors: { $in: userIds } } },
    { $unwind: '$ancestors' },
    { $match: { ancestors: { $in: userIds } } },
    { $group: { _id: '$ancestors', count: { $sum: 1 } } },
  ]);
  const downlineMap = new Map(downlineAgg.map((d) => [d._id.toString(), d.count]));

  res.status(200).json({
    success: true,
    data: {
      items: users.map((u: any) => ({
        id: u._id.toString(),
        name: u.name,
        mobileMasked: maskMobile(u.mobile),
        email: u.email || null,
        referralCode: u.referralCode,
        status: u.status,
        directReferralsCount: u.directReferralsCount || 0,
        totalDownlineCount: downlineMap.get(u._id.toString()) || 0,
        sponsor: u.sponsorId
          ? {
              id: u.sponsorId._id?.toString(),
              name: u.sponsorId.name,
              referralCode: u.sponsorId.referralCode,
              mobileMasked: maskMobile(u.sponsorId.mobile),
            }
          : null,
        createdAt: u.createdAt,
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    },
  });
}

/**
 * GET /api/admin/referrals/users/:id/network
 * Inspect direct sponsor (read-only) and Level 1..8 downline breakdown for a user.
 */
export async function getAdminUserReferralNetwork(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid user ID' } });
    return;
  }

  const target = await User.findById(id)
    .select('name mobile email referralCode status sponsorId ancestors directReferralsCount createdAt')
    .populate('sponsorId', 'name referralCode mobile status')
    .lean();

  if (!target) {
    res.status(404).json({ success: false, error: { code: 'USER_NOT_FOUND', message: 'User not found' } });
    return;
  }

  const [downlineUsers, rankPolicy] = await Promise.all([
    User.find({ ancestors: target._id })
      .select('name mobile referralCode status ancestors directReferralsCount createdAt pointsBalance')
      .sort({ createdAt: -1 })
      .limit(500)
      .lean(),
    RankPolicy.findOne({ key: 'global' }).lean(),
  ]);

  const allIds = [target._id as Types.ObjectId, ...downlineUsers.map((d) => d._id as Types.ObjectId)];
  const downlineCountAgg =
    allIds.length > 0
      ? await User.aggregate([
          { $match: { ancestors: { $in: allIds } } },
          { $project: { _id: 1, ancestors: 1 } },
          { $unwind: '$ancestors' },
          { $match: { ancestors: { $in: allIds } } },
          { $group: { _id: '$ancestors', uniqueMembers: { $addToSet: '$_id' } } },
          { $project: { totalDownlineCount: { $size: '$uniqueMembers' } } },
        ])
      : [];

  const downlineCountMap = new Map<string, number>();
  for (const row of downlineCountAgg) {
    if (row._id) downlineCountMap.set(row._id.toString(), row.totalDownlineCount || 0);
  }

  const rawTiers =
    rankPolicy?.tiers && rankPolicy.tiers.length > 0 ? rankPolicy.tiers : RANK_TIERS;
  const tiers = rawTiers.map((t: any) => ({
    ...t,
    teamRankRequirements: t.teamRankRequirements || {},
  })) as readonly RankTierDefinition[];
  const rankApproved = rankPolicy?.policyStatus === 'APPROVED';
  const incomeBasisApproved = Boolean(rankPolicy?.incomeBasisApproved);

  const computeRankLabel = (directCount: number, totalTeamCount: number, pointsBalance?: number) => {
    const ev = evaluateAllRanks(
      {
        directCount,
        totalTeamCount,
        totalIncome: incomeBasisApproved ? (pointsBalance ?? 0) : null,
        incomeBasisApproved,
        teamRankCounts: {},
      },
      tiers
    );
    const verified = rankApproved ? ev.highestQualifiedRank : null;
    return { rank: verified, rankLabel: verified || 'Unranked' };
  };

  const levelsMap = new Map<number, any[]>();
  for (let l = 1; l <= MAX_REFERRAL_LEVELS; l++) levelsMap.set(l, []);

  for (const d of downlineUsers) {
    const anc = (d.ancestors || []).map((a) => a.toString());
    const idxFromEnd = [...anc].reverse().indexOf(target._id.toString());
    const level = idxFromEnd >= 0 ? idxFromEnd + 1 : 0;
    if (level >= 1 && level <= MAX_REFERRAL_LEVELS) {
      const directCount = d.directReferralsCount || 0;
      const totalTeamCount = downlineCountMap.get(d._id.toString()) || 0;
      const { rank, rankLabel } = computeRankLabel(directCount, totalTeamCount, (d as any).pointsBalance);
      levelsMap.get(level)!.push({
        id: d._id.toString(),
        name: d.name,
        referralCode: d.referralCode,
        mobileMasked: maskMobile(d.mobile),
        status: d.status,
        directReferralsCount: directCount,
        totalDownlineCount: totalTeamCount,
        rank,
        rankLabel,
        joinedAt: d.createdAt,
      });
    }
  }

  const levels = Array.from({ length: MAX_REFERRAL_LEVELS }, (_, i) => {
    const lvl = i + 1;
    const members = levelsMap.get(lvl) || [];
    return {
      level: lvl,
      totalCount: members.length,
      activeCount: members.filter((m) => m.status === 'ACTIVE').length,
      members: members.slice(0, 25),
    };
  });

  const sponsor = target.sponsorId as any;
  res.status(200).json({
    success: true,
    data: {
      user: {
        id: target._id.toString(),
        name: target.name,
        referralCode: target.referralCode,
        mobileMasked: maskMobile(target.mobile),
        status: target.status,
        directReferralsCount: target.directReferralsCount || 0,
        totalDownlineCount: downlineCountMap.get(target._id.toString()) || 0,
      },
      sponsor: sponsor
        ? {
            id: sponsor._id?.toString(),
            name: sponsor.name,
            referralCode: sponsor.referralCode,
            mobileMasked: maskMobile(sponsor.mobile),
            status: sponsor.status,
          }
        : null,
      levels,
    },
  });
}

/**
 * GET /api/admin/referrals/ledger?status=ALL&page=1&limit=25
 */
export async function getAdminReferralLedger(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const status = String(req.query.status || 'ALL').toUpperCase();
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '25'), 10) || 25));

  const filter: Record<string, any> = { entryType: 'REFERRAL_COMMISSION' };
  if (['CONFIRMED', 'PENDING', 'REVERSED'].includes(status)) {
    filter.status = status;
  }

  const [total, entries] = await Promise.all([
    WalletLedgerEntry.countDocuments(filter),
    WalletLedgerEntry.find(filter)
      .populate('userId', 'name referralCode mobile')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);

  res.status(200).json({
    success: true,
    data: {
      items: entries.map((e: any) => ({
        id: e._id.toString(),
        user: e.userId
          ? {
              id: e.userId._id?.toString(),
              name: maskName(e.userId.name),
              referralCode: e.userId.referralCode,
              mobileMasked: maskMobile(e.userId.mobile),
            }
          : null,
        points: e.pointsEquivalent || 0,
        status: e.status,
        level: e.metadata?.level || null,
        sourceUserId: e.metadata?.sourceUserId || null,
        referenceEntity: e.referenceEntity || null,
        notes: e.notes || '',
        createdAt: e.createdAt,
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    },
  });
}

/**
 * POST /api/admin/referrals/ledger/:id/reverse
 */
export async function reverseAdminReferralReward(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid ledger entry ID' } });
    return;
  }
  const reason = String(req.body?.reason || '').trim();
  if (reason.length < 3) {
    res.status(400).json({ success: false, error: { code: 'REASON_REQUIRED', message: 'Reversal reason (min 3 chars) is required.' } });
    return;
  }

  const result = await reverseReferralLedgerEntry({
    entryId: new Types.ObjectId(id),
    adminId: req.user!._id,
    reason,
    ipAddress: req.ip,
  });

  if (!result.reversed) {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_REVERSIBLE', message: 'Confirmed referral reward entry not found or already reversed.' },
    });
    return;
  }

  res.status(200).json({ success: true, data: result });
}

/**
 * GET /api/admin/referrals/audit
 * Suspicious referral monitoring & integrity audit (read-only).
 */
export async function getAdminReferralAudit(
  _req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const [integrity, recentAuditLogs, recentSecurityEvents] = await Promise.all([
    auditReferralIntegrity(),
    AdminAuditLog.find({
      action: { $in: ['REFERRAL_POLICY_UPDATED', 'REFERRAL_REWARD_REVERSED'] },
    })
      .sort({ createdAt: -1 })
      .limit(25)
      .lean(),
    AuthSecurityEvent.find({
      'metadata.reason': /referral|sponsor|cycle/i,
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  res.status(200).json({
    success: true,
    data: {
      integrity,
      recentAuditLogs,
      recentSecurityEvents,
    },
  });
}
