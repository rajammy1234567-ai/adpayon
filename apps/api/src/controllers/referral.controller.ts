import { Response, Request } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { User, IUser, WalletLedgerEntry, RankPolicy } from '../models';
import { evaluateAllRanks, RANK_TIERS, RankTierDefinition } from '@adpayon/shared';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { logger } from '../config/logger';
import { MAX_REFERRAL_LEVELS, getOrCreateReferralPolicy } from '../services/referralService';
import { buildPersonalReferralLink } from '../routes/referralLink.routes';

/**
 * Masks Indian mobile numbers for downline privacy (e.g. +91 98****3210).
 */
export function maskMobile(rawMobile?: string): string {
  if (!rawMobile) return '**********';
  const clean = rawMobile.replace(/\D/g, '');
  if (clean.length === 10) {
    return `+91 ${clean.slice(0, 2)}****${clean.slice(6)}`;
  }
  if (clean.length === 12 && clean.startsWith('91')) {
    const local = clean.slice(2);
    return `+91 ${local.slice(0, 2)}****${local.slice(6)}`;
  }
  return rawMobile.slice(0, 4) + '****' + rawMobile.slice(-2);
}

/**
 * Formats name for downline privacy (e.g. "Rahul S.").
 */
export function maskName(name: string): string {
  if (!name) return 'Member';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1].charAt(0).toUpperCase()}.`;
}

/**
 * GET /api/referrals/summary
 * Returns direct referral counts, total downline counts, referral code, and sponsor details.
 */
export async function getReferralSummary(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'User not authenticated' } });
    return;
  }

  const userId = req.user._id;
  const currentUser = req.user;

  // Consistent counting:
  // directCount: all registered direct referrals
  // activeDirectCount: verified active direct referrals
  // totalDownlineCount: all registered downstream nodes across all levels
  // activeDownlineCount: verified active downstream nodes
  const [directCount, activeDirectCount, totalDownlineCount, activeDownlineCount, referralPtsAgg, policy] =
    await Promise.all([
      User.countDocuments({ sponsorId: userId }),
      User.countDocuments({ sponsorId: userId, status: 'ACTIVE' }),
      User.countDocuments({ ancestors: userId }),
      User.countDocuments({ ancestors: userId, status: 'ACTIVE' }),
      WalletLedgerEntry.aggregate([
        { $match: { userId: new Types.ObjectId(userId), entryType: 'REFERRAL_COMMISSION', status: 'CONFIRMED' } },
        { $group: { _id: null, pts: { $sum: '$pointsEquivalent' } } },
      ]),
      getOrCreateReferralPolicy(),
    ]);

  let sponsorData = null;
  if (currentUser.sponsorId) {
    const sponsor = await User.findById(currentUser.sponsorId)
      .select('name referralCode mobile')
      .lean();
    if (sponsor) {
      sponsorData = {
        name: sponsor.name,
        referralCode: sponsor.referralCode,
        mobileMasked: maskMobile(sponsor.mobile),
      };
    }
  }

  const referralPointsTotal = referralPtsAgg[0]?.pts || 0;
  const referralLink = buildPersonalReferralLink(currentUser.referralCode);

  res.status(200).json({
    success: true,
    data: {
      directCount,
      activeDirectCount,
      totalDownlineCount,
      activeDownlineCount,
      referralPointsTotal,
      referralCode: currentUser.referralCode,
      referralLink,
      maxLevels: MAX_REFERRAL_LEVELS,
      referralSystemEnabled: policy.referralSystemEnabled,
      rewardsEnabled: policy.rewardsEnabled,
      eligibilityRules: policy.eligibilityRulesText || [],
      sponsor: sponsorData,
    },
  });
}

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['ALL', 'ACTIVE', 'PENDING_VERIFICATION', 'SUSPENDED']).default('ALL'),
});

/**
 * GET /api/referrals/directs
 * Returns paginated direct referrals (Level 1) with privacy masking.
 */
export async function getDirectReferrals(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'User not authenticated' } });
    return;
  }

  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const { page, limit, status } = parsed.data;
  const userId = req.user._id;

  const filter: any = { sponsorId: userId };
  if (status !== 'ALL') {
    filter.status = status;
  }

  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select('name mobile referralCode status directReferralsCount createdAt')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);

  const userIds = users.map((u) => u._id.toString());
  const earningsAgg = await WalletLedgerEntry.aggregate([
    {
      $match: {
        userId: new Types.ObjectId(userId),
        entryType: 'REFERRAL_COMMISSION',
        status: 'CONFIRMED',
        'metadata.sourceUserId': { $in: userIds },
      },
    },
    {
      $group: {
        _id: '$metadata.sourceUserId',
        totalPaise: { $sum: '$amountPaise' },
      },
    },
  ]);

  const earningsMap = new Map<string, number>();
  for (const e of earningsAgg) {
    if (e._id) {
      earningsMap.set(e._id.toString(), e.totalPaise || 0);
    }
  }

  const items = users.map((u) => {
    const paise = earningsMap.get(u._id.toString()) || 0;
    return {
      id: u._id.toString(),
      name: maskName(u.name),
      referralCode: u.referralCode,
      mobileMasked: maskMobile(u.mobile),
      level: 1,
      status: u.status,
      isActive: u.status === 'ACTIVE',
      directReferralsCount: u.directReferralsCount || 0,
      hasChildren: (u.directReferralsCount || 0) > 0,
      joinedAt: u.createdAt,
      earningsPaise: paise,
      earningsRupees: `₹${(paise / 100).toFixed(2)}`,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
}

const treeQuerySchema = z.object({
  nodeId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * GET /api/referrals/tree
 * Returns dynamic, lazy-expandable single-level children for a node in the user's subtree.
 * Strictly enforces subtree authorization: A user can NEVER query nodes outside their downstream tree.
 */
export async function getTreeChildren(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'User not authenticated' } });
    return;
  }

  const parsed = treeQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const requesterId = req.user._id;
  const targetNodeIdStr = parsed.data.nodeId || requesterId.toString();

  if (!Types.ObjectId.isValid(targetNodeIdStr)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_NODE_ID', message: 'Target node ID is not a valid ObjectId.' },
    });
    return;
  }

  const targetNodeId = new Types.ObjectId(targetNodeIdStr);
  const requester = await User.findById(requesterId);
  if (!requester) {
    res.status(404).json({
      success: false,
      error: { code: 'USER_NOT_FOUND', message: 'User record not found.' },
    });
    return;
  }

  // 1. Multi-Tenant Authorization Check
  // Allowed IF: targetNode is the requester OR requester is in targetNode's ancestors
  let targetAncestorsLength = requester.ancestors ? requester.ancestors.length : 0;
  if (!targetNodeId.equals(requesterId)) {
    const targetNode = await User.findById(targetNodeId).select('ancestors').lean();
    if (!targetNode) {
      res.status(404).json({
        success: false,
        error: { code: 'NODE_NOT_FOUND', message: 'Requested tree node was not found.' },
      });
      return;
    }

    const isDescendant = (targetNode.ancestors || []).some((a) => a.equals(requesterId));
    if (!isDescendant) {
      logger.warn(
        { requesterId: requesterId.toString(), targetNodeId: targetNodeId.toString() },
        'SECURITY ALERT: Unauthorized attempt to access referral subtree'
      );
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN_SUBTREE',
          message: 'You are not authorized to view this referral branch.',
        },
      });
      return;
    }
    targetAncestorsLength = (targetNode.ancestors || []).length;
  }

  const requesterAncestorsLength = requester.ancestors ? requester.ancestors.length : 0;

  // Enforce max depth server-side (prevent expanding beyond level 8)
  const targetDepth = targetNodeId.equals(requesterId)
    ? 0
    : Math.max(0, targetAncestorsLength - requesterAncestorsLength);
  if (targetDepth >= MAX_REFERRAL_LEVELS) {
    res.status(200).json({
      success: true,
      data: {
        nodeId: targetNodeId.toString(),
        children: [],
        pagination: { page: 1, limit: parsed.data.limit, total: 0, totalPages: 0 },
      },
    });
    return;
  }

  // 2. Fetch children of targetNode with pagination
  const { page, limit } = parsed.data;
  const [totalChildren, children, rankPolicy] = await Promise.all([
    User.countDocuments({ sponsorId: targetNodeId }),
    User.find({ sponsorId: targetNodeId })
      .select('name mobile referralCode status directReferralsCount ancestors createdAt pointsBalance')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    RankPolicy.findOne({ key: 'global' }).lean(),
  ]);

  const childObjectIds = children.map((c) => c._id as Types.ObjectId);
  const childIds = childObjectIds.map((id) => id.toString());

  // 3. Single batched aggregation for unique descendant team counts (zero N+1, cycle-safe via $addToSet)
  const [earningsAgg, downlineAgg] =
    childObjectIds.length > 0
      ? await Promise.all([
          WalletLedgerEntry.aggregate([
            {
              $match: {
                userId: new Types.ObjectId(requesterId),
                entryType: 'REFERRAL_COMMISSION',
                status: 'CONFIRMED',
                'metadata.sourceUserId': { $in: childIds },
              },
            },
            {
              $group: {
                _id: '$metadata.sourceUserId',
                totalPaise: { $sum: '$amountPaise' },
              },
            },
          ]),
          User.aggregate([
            { $match: { ancestors: { $in: childObjectIds } } },
            { $project: { _id: 1, ancestors: 1 } },
            { $unwind: '$ancestors' },
            { $match: { ancestors: { $in: childObjectIds } } },
            {
              $group: {
                _id: '$ancestors',
                uniqueMembers: { $addToSet: '$_id' },
              },
            },
            {
              $project: {
                totalDownlineCount: { $size: '$uniqueMembers' },
              },
            },
          ]),
        ])
      : [[], []];

  const earningsMap = new Map<string, number>();
  for (const e of earningsAgg) {
    if (e._id) {
      earningsMap.set(e._id.toString(), e.totalPaise || 0);
    }
  }

  const downlineCountMap = new Map<string, number>();
  for (const d of downlineAgg) {
    if (d._id) {
      downlineCountMap.set(d._id.toString(), d.totalDownlineCount || 0);
    }
  }

  const rawTiers =
    rankPolicy?.tiers && rankPolicy.tiers.length > 0 ? rankPolicy.tiers : RANK_TIERS;
  const tiers = rawTiers.map((t: any) => ({
    ...t,
    teamRankRequirements: t.teamRankRequirements || {},
  })) as readonly RankTierDefinition[];
  const rankApproved = rankPolicy?.policyStatus === 'APPROVED';
  const incomeBasisApproved = Boolean(rankPolicy?.incomeBasisApproved);

  const mappedChildren = children.map((c) => {
    // Relative level from the requesting user's perspective
    const relativeLevel = c.ancestors
      ? c.ancestors.length - requesterAncestorsLength
      : 1;
    const paise = earningsMap.get(c._id.toString()) || 0;
    const directCount = c.directReferralsCount || 0;
    const totalDownlineCount = downlineCountMap.get(c._id.toString()) || 0;

    // Evaluate rank using existing RankPolicy & evaluateAllRanks (never expose pointsBalance)
    const rankEval = evaluateAllRanks(
      {
        directCount,
        totalTeamCount: totalDownlineCount,
        totalIncome: incomeBasisApproved ? ((c as any).pointsBalance ?? 0) : null,
        incomeBasisApproved,
        teamRankCounts: {},
      },
      tiers
    );
    const verifiedRank = rankApproved ? rankEval.highestQualifiedRank : null;
    const rankLabel = verifiedRank || 'Unranked';

    return {
      id: c._id.toString(),
      name: maskName(c.name),
      referralCode: c.referralCode,
      mobileMasked: maskMobile(c.mobile),
      level: relativeLevel,
      status: c.status,
      isActive: c.status === 'ACTIVE',
      directReferralsCount: directCount,
      totalDownlineCount,
      rank: verifiedRank,
      rankLabel,
      hasChildren: directCount > 0 && relativeLevel < MAX_REFERRAL_LEVELS,
      joinedAt: c.createdAt,
      earningsPaise: paise,
      earningsRupees: `₹${(paise / 100).toFixed(2)}`,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      nodeId: targetNodeId.toString(),
      children: mappedChildren,
      pagination: {
        page,
        limit,
        total: totalChildren,
        totalPages: Math.ceil(totalChildren / limit) || 1,
        hasMore: page * limit < totalChildren,
      },
    },
  });
}

/**
 * GET /api/referrals/downline
 * Returns paginated full downline across all levels with optional level filtering.
 */
export async function getDownline(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'User not authenticated' } });
    return;
  }

  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const { page, limit, status } = parsed.data;
  const userId = req.user._id;
  const requester = await User.findById(userId);

  if (!requester) {
    res.status(404).json({
      success: false,
      error: { code: 'USER_NOT_FOUND', message: 'User record not found.' },
    });
    return;
  }

  const filter: any = { ancestors: userId };
  if (status !== 'ALL') {
    filter.status = status;
  }

  const requesterAncestorsLength = requester.ancestors ? requester.ancestors.length : 0;

  const [total, users] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select('name mobile referralCode status directReferralsCount ancestors createdAt')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);

  const userIds = users.map((u) => u._id.toString());
  const earningsAgg = await WalletLedgerEntry.aggregate([
    {
      $match: {
        userId: new Types.ObjectId(userId),
        entryType: 'REFERRAL_COMMISSION',
        status: 'CONFIRMED',
        'metadata.sourceUserId': { $in: userIds },
      },
    },
    {
      $group: {
        _id: '$metadata.sourceUserId',
        totalPaise: { $sum: '$amountPaise' },
      },
    },
  ]);

  const earningsMap = new Map<string, number>();
  for (const e of earningsAgg) {
    if (e._id) {
      earningsMap.set(e._id.toString(), e.totalPaise || 0);
    }
  }

  const items = users.map((u) => {
    const relativeLevel = u.ancestors
      ? u.ancestors.length - requesterAncestorsLength
      : 1;
    const paise = earningsMap.get(u._id.toString()) || 0;

    return {
      id: u._id.toString(),
      name: maskName(u.name),
      referralCode: u.referralCode,
      mobileMasked: maskMobile(u.mobile),
      level: relativeLevel,
      status: u.status,
      isActive: u.status === 'ACTIVE',
      directReferralsCount: u.directReferralsCount || 0,
      hasChildren: (u.directReferralsCount || 0) > 0,
      joinedAt: u.createdAt,
      earningsPaise: paise,
      earningsRupees: `₹${(paise / 100).toFixed(2)}`,
    };
  });

  res.status(200).json({
    success: true,
    data: {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
}

/**
 * GET /api/referrals/leaderboard
 * Returns privacy-masked leaderboard derived strictly from genuine server-side ledger earnings.
 */
export async function getReferralLeaderboard(
  _req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    // Aggregate confirmed credited points by user
    const topEarners = await WalletLedgerEntry.aggregate([
      {
        $match: {
          type: 'CREDIT',
          status: 'CONFIRMED',
          pointsAmount: { $gt: 0 },
        },
      },
      {
        $group: {
          _id: '$userId',
          totalPoints: { $sum: '$pointsAmount' },
          totalUsd: { $sum: '$usdAmount' },
        },
      },
      { $sort: { totalPoints: -1 } },
      { $limit: 20 },
    ]);

    if (!topEarners || topEarners.length === 0) {
      res.json({ success: true, data: [] });
      return;
    }

    const userIds = topEarners.map((e) => e._id);
    const users = await User.find({ _id: { $in: userIds }, role: 'USER' }).select(
      'name mobile directReferralsCount'
    );
    const userMap = new Map<string, IUser>();
    for (const u of users) {
      userMap.set(u._id.toString(), u);
    }

    const leaderboard = topEarners
      .filter((entry) => userMap.has(entry._id.toString()))
      .map((entry, index) => {
        const u = userMap.get(entry._id.toString())!;
        const points = Math.round(entry.totalPoints);
        const usdValue = Number((points / 1000).toFixed(3));

        return {
          rank: index + 1,
          maskedName: maskName(u.name),
          maskedIdentifier: maskMobile(u.mobile),
          directReferralsCount: u.directReferralsCount || 0,
          totalEarnedPoints: points,
          totalEarnedUsd: usdValue,
        };
      });

    res.json({ success: true, data: leaderboard });
  } catch (error: any) {
    logger.error({ err: error }, 'Failed to retrieve referral leaderboard');
    res.status(500).json({ success: false, error: { message: 'Failed to retrieve leaderboard' } });
  }
}

/**
 * GET /api/referrals/validate/:code
 * Public validation for referral code during signup / deep link.
 */
export async function validateReferralCode(req: Request, res: Response): Promise<void> {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!code || code.length < 3) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_CODE', message: 'Invalid referral code format.' },
    });
    return;
  }

  const sponsor = await User.findOne({ referralCode: code }).select('name referralCode status');
  if (!sponsor) {
    res.status(404).json({
      success: false,
      error: { code: 'REFERRAL_NOT_FOUND', message: 'Referral code not found.' },
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: {
      valid: true,
      referralCode: sponsor.referralCode,
      sponsorName: maskName(sponsor.name),
    },
  });
}

/**
 * GET /api/referrals/levels
 * Returns Level 1 through Level 8 downline breakdown, points earned per level, and active policy rules.
 */
export async function getReferralLevels(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'User not authenticated' } });
    return;
  }

  const userId = req.user._id;
  const [downlineUsers, pointsByLevelAgg, policy] = await Promise.all([
    User.find({ ancestors: userId })
      .select('name mobile referralCode status ancestors directReferralsCount createdAt')
      .sort({ createdAt: -1 })
      .limit(500)
      .lean(),
    WalletLedgerEntry.aggregate([
      {
        $match: {
          userId: new Types.ObjectId(userId),
          entryType: 'REFERRAL_COMMISSION',
          status: 'CONFIRMED',
        },
      },
      {
        $group: {
          _id: '$metadata.level',
          pointsEarned: { $sum: '$pointsEquivalent' },
        },
      },
    ]),
    getOrCreateReferralPolicy(),
  ]);

  const pointsMap = new Map<number, number>();
  for (const row of pointsByLevelAgg) {
    if (typeof row._id === 'number') {
      pointsMap.set(row._id, row.pointsEarned || 0);
    }
  }

  const levelMembersMap = new Map<number, any[]>();
  for (let l = 1; l <= MAX_REFERRAL_LEVELS; l++) levelMembersMap.set(l, []);

  for (const u of downlineUsers) {
    const anc = (u.ancestors || []).map((a) => a.toString());
    const idxFromEnd = [...anc].reverse().indexOf(userId.toString());
    const level = idxFromEnd >= 0 ? idxFromEnd + 1 : 0;
    if (level >= 1 && level <= MAX_REFERRAL_LEVELS) {
      levelMembersMap.get(level)!.push({
        id: u._id.toString(),
        name: maskName(u.name),
        referralCode: u.referralCode,
        mobileMasked: maskMobile(u.mobile),
        level,
        status: u.status,
        isActive: u.status === 'ACTIVE',
        directReferralsCount: u.directReferralsCount || 0,
        hasChildren: (u.directReferralsCount || 0) > 0,
        joinedAt: u.createdAt,
      });
    }
  }

  const levels = Array.from({ length: MAX_REFERRAL_LEVELS }, (_, idx) => {
    const lvl = idx + 1;
    const members = levelMembersMap.get(lvl) || [];
    const policyRule = policy.levels.find((p) => p.level === lvl);
    return {
      level: lvl,
      membersCount: members.length,
      activeCount: members.filter((m) => m.isActive).length,
      pointsEarned: pointsMap.get(lvl) || 0,
      rewardEnabled: Boolean(policy.rewardsEnabled && policyRule?.enabled),
      percentage: policyRule?.percentage || 0,
      fixedPoints: policyRule?.fixedPoints || 0,
      members: members.slice(0, 20),
    };
  });

  res.status(200).json({
    success: true,
    data: {
      referralSystemEnabled: policy.referralSystemEnabled,
      rewardsEnabled: policy.rewardsEnabled,
      eligibilityRules: policy.eligibilityRulesText || [],
      levels,
    },
  });
}

/**
 * GET /api/referrals/rewards
 * Returns authenticated user's referral reward history.
 */
export async function getReferralRewards(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'User not authenticated' } });
    return;
  }

  const parsed = paginationSchema.safeParse(req.query);
  const page = parsed.success ? parsed.data.page : 1;
  const limit = parsed.success ? parsed.data.limit : 20;

  const filter = {
    userId: req.user._id,
    entryType: 'REFERRAL_COMMISSION' as const,
  };

  const [total, entries] = await Promise.all([
    WalletLedgerEntry.countDocuments(filter),
    WalletLedgerEntry.find(filter)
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
        points: e.pointsEquivalent || 0,
        status: e.status,
        level: e.metadata?.level || 1,
        notes: e.notes || '',
        createdAt: e.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
}

