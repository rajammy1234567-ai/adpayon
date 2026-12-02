import mongoose, { Types } from 'mongoose';
import {
  User,
  IUser,
  WalletLedgerEntry,
  ReferralPolicy,
  IReferralPolicy,
  AdminAuditLog,
  buildDefaultReferralLevels,
  DEFAULT_ELIGIBILITY_RULES_TEXT,
} from '../models';
import { logger } from '../config/logger';

export const MAX_REFERRAL_LEVELS = 8;

export async function getOrCreateReferralPolicy(): Promise<IReferralPolicy> {
  let policy = await ReferralPolicy.findOne({ key: 'global' });
  if (!policy) {
    policy = await ReferralPolicy.create({
      key: 'global',
      referralSystemEnabled: true,
      rewardsEnabled: false,
      maxLevels: MAX_REFERRAL_LEVELS,
      levels: buildDefaultReferralLevels(),
      eligibilityRulesText: [...DEFAULT_ELIGIBILITY_RULES_TEXT],
    });
  }
  return policy;
}

export interface SponsorResolutionResult {
  sponsorId: Types.ObjectId | null;
  ancestors: Types.ObjectId[];
  sponsor?: IUser | null;
}

export class ReferralValidationError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Resolves and validates a sponsor referral code for user registration.
 * Enforces single permanent sponsor immutability, self-referral blocking,
 * cycle prevention, and the 8-level ancestor cap.
 */
export async function resolveAndValidateSponsorForRegistration(params: {
  sponsorReferralCode?: string;
  existingUser?: IUser | null;
}): Promise<SponsorResolutionResult> {
  const { sponsorReferralCode, existingUser } = params;
  const trimmedCode = sponsorReferralCode?.trim().toUpperCase() || '';

  // If user already has an immutable sponsor assigned, never allow reassignment
  if (existingUser?.sponsorId) {
    if (trimmedCode) {
      const requestedSponsor = await User.findOne({ referralCode: trimmedCode }).select('_id');
      if (!requestedSponsor || !requestedSponsor._id.equals(existingUser.sponsorId)) {
        throw new ReferralValidationError(
          409,
          'SPONSOR_IMMUTABLE',
          'Direct sponsor is already permanently assigned and cannot be changed.'
        );
      }
    }
    return {
      sponsorId: existingUser.sponsorId,
      ancestors: (existingUser.ancestors || []).slice(-MAX_REFERRAL_LEVELS),
    };
  }

  if (!trimmedCode) {
    return { sponsorId: null, ancestors: [] };
  }

  if (existingUser?.referralCode && existingUser.referralCode.toUpperCase() === trimmedCode) {
    throw new ReferralValidationError(400, 'SELF_REFERRAL', 'Self-referral is not permitted.');
  }

  const sponsor = await User.findOne({ referralCode: trimmedCode });
  if (!sponsor) {
    // Preserve bootstrap edge-case for empty DB root ADP1000
    const userCount = await User.countDocuments();
    if (userCount === 0 && trimmedCode === 'ADP1000') {
      return { sponsorId: null, ancestors: [] };
    }
    throw new ReferralValidationError(
      400,
      'INVALID_SPONSOR',
      'Sponsor referral code was not found. Please verify the code.'
    );
  }

  if (existingUser) {
    if (
      sponsor._id.equals(existingUser._id) ||
      (sponsor.ancestors || []).some((a) => a.equals(existingUser._id))
    ) {
      throw new ReferralValidationError(
        400,
        'CIRCULAR_REFERRAL',
        'Referral cycle detected. Sponsor cannot be in your downline.'
      );
    }
  }

  const ancestors = [...(sponsor.ancestors || []), sponsor._id].slice(-MAX_REFERRAL_LEVELS);
  return {
    sponsorId: sponsor._id,
    ancestors,
    sponsor,
  };
}

/**
 * Atomically assigns a sponsor only if sponsorId is currently null.
 * Prevents concurrent requests from assigning multiple sponsors.
 */
export async function assignSponsorAtomically(
  userId: Types.ObjectId | string,
  sponsorId: Types.ObjectId,
  ancestors: Types.ObjectId[]
): Promise<IUser | null> {
  const targetObjectId = typeof userId === 'string' ? new Types.ObjectId(userId) : userId;
  if (sponsorId.equals(targetObjectId)) {
    throw new ReferralValidationError(400, 'SELF_REFERRAL', 'Self-referral is not permitted.');
  }
  const cappedAncestors = ancestors.slice(-MAX_REFERRAL_LEVELS);
  if (cappedAncestors.length === 0 || !cappedAncestors[cappedAncestors.length - 1].equals(sponsorId)) {
    throw new ReferralValidationError(400, 'INVALID_ANCESTRY', 'Sponsor must be the immediate ancestor.');
  }

  // Use native collection findOneAndUpdate so Mongoose schema `immutable: true`
  // does not strip initial null -> sponsorId assignment while MongoDB guarantees atomicity.
  const updated = await User.collection.findOneAndUpdate(
    { _id: targetObjectId, sponsorId: null },
    { $set: { sponsorId, ancestors: cappedAncestors, updatedAt: new Date() } },
    { returnDocument: 'after' }
  );
  return (updated as unknown as IUser) || null;
}

/**
 * Distributes 8-level promotional Points rewards for verified activity
 * strictly according to Admin-configured ReferralPolicy.
 * Disabled by default until owner explicitly activates rewardsEnabled.
 */
export async function distributeReferralRewards(params: {
  sourceUserId: Types.ObjectId;
  referenceEntity: 'Offer' | 'TaskCompletion';
  referenceId: Types.ObjectId;
  sourcePoints: number;
  session?: mongoose.ClientSession;
}): Promise<{ distributedCount: number; totalPointsDistributed: number; skippedReason?: string }> {
  const policy = await getOrCreateReferralPolicy();
  if (!policy.referralSystemEnabled || !policy.rewardsEnabled) {
    return { distributedCount: 0, totalPointsDistributed: 0, skippedReason: 'REWARDS_DISABLED' };
  }

  if (params.referenceEntity === 'Offer' && !policy.eligibility.eligibleSources.offerApproval) {
    return { distributedCount: 0, totalPointsDistributed: 0, skippedReason: 'SOURCE_DISABLED' };
  }
  if (params.referenceEntity === 'TaskCompletion' && !policy.eligibility.eligibleSources.taskCompletion) {
    return { distributedCount: 0, totalPointsDistributed: 0, skippedReason: 'SOURCE_DISABLED' };
  }
  if (params.sourcePoints < policy.eligibility.minActivityPoints) {
    return { distributedCount: 0, totalPointsDistributed: 0, skippedReason: 'BELOW_MIN_POINTS' };
  }

  const sourceUser = await User.findById(params.sourceUserId).session(params.session || null);
  if (!sourceUser) {
    return { distributedCount: 0, totalPointsDistributed: 0, skippedReason: 'SOURCE_USER_NOT_FOUND' };
  }
  if (policy.eligibility.requireActiveSourceUser && sourceUser.status !== 'ACTIVE') {
    return { distributedCount: 0, totalPointsDistributed: 0, skippedReason: 'SOURCE_USER_INACTIVE' };
  }

  const ancestorsReversed = [...(sourceUser.ancestors || [])]
    .reverse()
    .slice(0, Math.min(MAX_REFERRAL_LEVELS, policy.maxLevels));

  if (ancestorsReversed.length === 0) {
    return { distributedCount: 0, totalPointsDistributed: 0, skippedReason: 'NO_ANCESTORS' };
  }

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const startOfMonth = new Date(Date.UTC(startOfDay.getUTCFullYear(), startOfDay.getUTCMonth(), 1));

  let distributedCount = 0;
  let totalPointsDistributed = 0;

  for (let idx = 0; idx < ancestorsReversed.length; idx++) {
    const level = idx + 1;
    const ancestorId = ancestorsReversed[idx];
    if (!ancestorId || ancestorId.equals(sourceUser._id)) continue;

    const levelRule = policy.levels.find((l) => l.level === level);
    if (!levelRule || !levelRule.enabled) continue;

    const rawPoints =
      levelRule.fixedPoints > 0
        ? levelRule.fixedPoints
        : Math.floor((params.sourcePoints * levelRule.percentage) / 100);

    if (rawPoints <= 0) continue;

    const ancestorUser = await User.findById(ancestorId)
      .select('status')
      .session(params.session || null);
    if (!ancestorUser) continue;
    if (policy.eligibility.requireActiveSponsor && ancestorUser.status !== 'ACTIVE') continue;

    // Enforce daily/monthly earner caps
    const [dailyAgg, monthlyAgg] = await Promise.all([
      WalletLedgerEntry.aggregate([
        {
          $match: {
            userId: ancestorId,
            entryType: 'REFERRAL_COMMISSION',
            status: 'CONFIRMED',
            createdAt: { $gte: startOfDay },
          },
        },
        { $group: { _id: null, pts: { $sum: '$pointsEquivalent' } } },
      ]).session(params.session || null),
      WalletLedgerEntry.aggregate([
        {
          $match: {
            userId: ancestorId,
            entryType: 'REFERRAL_COMMISSION',
            status: 'CONFIRMED',
            createdAt: { $gte: startOfMonth },
          },
        },
        { $group: { _id: null, pts: { $sum: '$pointsEquivalent' } } },
      ]).session(params.session || null),
    ]);

    const dailyUsed = dailyAgg[0]?.pts || 0;
    const monthlyUsed = monthlyAgg[0]?.pts || 0;
    const dailyCap = policy.eligibility.dailyMaxPointsPerEarner;
    const monthlyCap = policy.eligibility.monthlyMaxPointsPerEarner;

    if (dailyCap > 0 && dailyUsed + rawPoints > dailyCap) continue;
    if (monthlyCap > 0 && monthlyUsed + rawPoints > monthlyCap) continue;

    const idempotencyKey = `ref-comm-${params.referenceEntity}-${params.referenceId.toString()}-src-${sourceUser._id.toString()}-anc-${ancestorId.toString()}-lvl-${level}`;

    try {
      await WalletLedgerEntry.create(
        [
          {
            userId: ancestorId,
            entryType: 'REFERRAL_COMMISSION',
            amountPaise: 0,
            pointsEquivalent: rawPoints,
            status: 'CONFIRMED',
            referenceEntity: params.referenceEntity,
            referenceId: params.referenceId,
            idempotencyKey,
            notes: `Level ${level} verified referral reward (+${rawPoints} Points)`,
            metadata: {
              sourceUserId: sourceUser._id.toString(),
              level,
              percentage: levelRule.percentage,
              fixedPoints: levelRule.fixedPoints,
              policyVersion: policy.version,
              unit: 'POINTS',
              points: rawPoints,
            },
          },
        ],
        params.session ? { session: params.session } : undefined
      );
      distributedCount++;
      totalPointsDistributed += rawPoints;
    } catch (err: any) {
      if (err?.code === 11000) {
        logger.info({ idempotencyKey }, 'Duplicate referral reward prevented by idempotency key');
        continue;
      }
      throw err;
    }
  }

  return { distributedCount, totalPointsDistributed };
}

/**
 * Auditable reversal of a single referral commission ledger entry.
 */
export async function reverseReferralLedgerEntry(params: {
  entryId: Types.ObjectId;
  adminId: Types.ObjectId;
  reason: string;
  ipAddress?: string;
}): Promise<{ reversed: boolean; compensatingEntryId?: string }> {
  const entry = await WalletLedgerEntry.findOneAndUpdate(
    {
      _id: params.entryId,
      entryType: 'REFERRAL_COMMISSION',
      status: 'CONFIRMED',
    },
    {
      $set: {
        status: 'REVERSED',
        'metadata.reversedBy': params.adminId.toString(),
        'metadata.reversedAt': new Date().toISOString(),
        'metadata.reversalReason': params.reason,
      },
    },
    { new: true }
  );

  if (!entry) {
    return { reversed: false };
  }

  const pts = entry.pointsEquivalent || 0;
  const revKey = `rev-${entry._id.toString()}`;
  const compensating = await WalletLedgerEntry.create({
    userId: entry.userId,
    entryType: 'ADMIN_ADJUSTMENT',
    amountPaise: 0,
    pointsEquivalent: -Math.abs(pts),
    status: 'CONFIRMED',
    referenceEntity: 'WalletLedgerEntry',
    referenceId: entry._id,
    idempotencyKey: revKey,
    notes: `Referral reward reversal (-${Math.abs(pts)} Points): ${params.reason}`,
    metadata: {
      reversedLedgerEntryId: entry._id.toString(),
      reason: params.reason,
      adminId: params.adminId.toString(),
      unit: 'POINTS',
    },
  });

  await AdminAuditLog.create({
    adminId: params.adminId,
    action: 'REFERRAL_REWARD_REVERSED',
    targetEntity: 'WalletLedgerEntry',
    targetId: entry._id.toString(),
    details: {
      userId: entry.userId.toString(),
      reversedPoints: pts,
      compensatingEntryId: compensating._id.toString(),
      reason: params.reason,
    },
    ipAddress: params.ipAddress || 'unknown',
  });

  return { reversed: true, compensatingEntryId: compensating._id.toString() };
}

export interface ReferralAuditIssue {
  userId: string;
  referralCode: string;
  issueType: 'SELF_SPONSOR' | 'CYCLE_DETECTED' | 'DEPTH_EXCEEDED' | 'ANCESTRY_MISMATCH' | 'MISSING_SPONSOR';
  details: string;
}

/**
 * Read-only audit of existing referral relationships.
 * Never silently reassigns sponsors.
 */
export async function auditReferralIntegrity(): Promise<{
  totalUsersScanned: number;
  issues: ReferralAuditIssue[];
}> {
  const users = await User.find({})
    .select('_id referralCode sponsorId ancestors')
    .lean();

  const userIds = new Set(users.map((u) => u._id.toString()));
  const issues: ReferralAuditIssue[] = [];

  for (const u of users) {
    const uid = u._id.toString();
    const ancestors = (u.ancestors || []).map((a) => a.toString());

    if (u.sponsorId && u.sponsorId.toString() === uid) {
      issues.push({
        userId: uid,
        referralCode: u.referralCode,
        issueType: 'SELF_SPONSOR',
        details: 'User sponsorId references self.',
      });
    }
    if (ancestors.includes(uid)) {
      issues.push({
        userId: uid,
        referralCode: u.referralCode,
        issueType: 'CYCLE_DETECTED',
        details: 'User appears in own ancestors array.',
      });
    }
    if (ancestors.length > MAX_REFERRAL_LEVELS) {
      issues.push({
        userId: uid,
        referralCode: u.referralCode,
        issueType: 'DEPTH_EXCEEDED',
        details: `Ancestors length (${ancestors.length}) exceeds max ${MAX_REFERRAL_LEVELS}.`,
      });
    }
    if (u.sponsorId) {
      const sid = u.sponsorId.toString();
      if (!userIds.has(sid)) {
        issues.push({
          userId: uid,
          referralCode: u.referralCode,
          issueType: 'MISSING_SPONSOR',
          details: `sponsorId ${sid} does not exist.`,
        });
      } else if (ancestors.length === 0 || ancestors[ancestors.length - 1] !== sid) {
        issues.push({
          userId: uid,
          referralCode: u.referralCode,
          issueType: 'ANCESTRY_MISMATCH',
          details: 'Last ancestor does not match sponsorId.',
        });
      }
    }
  }

  return { totalUsersScanned: users.length, issues };
}
