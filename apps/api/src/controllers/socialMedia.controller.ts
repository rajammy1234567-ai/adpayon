import { Response } from 'express';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  AdminAuditLog,
  AppConfig,
  SocialMediaProfile,
  SocialMediaSubmission,
  SocialMediaTask,
  User,
  WalletLedgerEntry,
} from '../models';
import { getIstDateString, getIstYesterdayString } from '../services/attendanceService';
import { notifySocialReviewDecision } from '../services/notifications/notificationEvents';

const createTaskSchema = z.object({
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().max(1000).optional().default(''),
  platform: z.enum(['YOUTUBE', 'INSTAGRAM', 'FACEBOOK', 'TWITTER_X', 'TELEGRAM', 'WHATSAPP', 'OTHER']),
  actionType: z.enum([
    'FOLLOW',
    'LIKE',
    'SHARE',
    'COMMENT',
    'SUBSCRIBE',
    'POST_STORY',
    'VIDEO_REEL',
    'CUSTOM',
  ]),
  targetUrl: z.string().trim().url().max(512),
  campaignName: z.string().trim().max(120).optional().default(''),
  campaignId: z.string().trim().optional().nullable(),
  instructions: z.string().trim().max(2000).optional().default(''),
  hashtags: z.array(z.string().trim().max(50)).max(20).optional().default([]),
  rewardPoints: z.number().int().min(0).max(100000),
  isFundedReward: z.boolean().optional().default(true),
  budgetPointsTotal: z.number().int().min(0).max(100000000).optional().default(0),
  maxSubmissionsPerUser: z.number().int().min(1).max(50).optional().default(1),
  maxGlobalSubmissions: z.number().int().min(1).max(1000000).optional().nullable(),
  dailySubmissionCap: z.number().int().min(1).max(1000000).optional().default(500),
  displayOrder: z.number().int().min(0).max(10000).optional().default(10),
  badgeTag: z.string().trim().max(60).optional().default(''),
  requiresProofScreenshot: z.boolean().optional().default(true),
  requiresProofUrl: z.boolean().optional().default(false),
  requiresHandle: z.boolean().optional().default(true),
  status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED']).optional().default('ACTIVE'),
  startsAt: z.string().optional().nullable(),
  endsAt: z.string().optional().nullable(),
});

function computeSocialBadges(
  profile: {
    totalApproved: number;
    currentStreakDays: number;
    longestStreakDays: number;
    platformsCompleted: string[];
    badges: string[];
  },
  taskBadgeTag?: string
): string[] {
  const set = new Set<string>(profile.badges || []);
  if (profile.totalApproved >= 1) set.add('FIRST_SOCIAL_WIN');
  if (profile.totalApproved >= 5) set.add('SOCIAL_CREATOR_5');
  if (profile.totalApproved >= 10) set.add('SOCIAL_PRO_10');
  if (profile.currentStreakDays >= 3 || profile.longestStreakDays >= 3) set.add('STREAK_3');
  if (profile.currentStreakDays >= 7 || profile.longestStreakDays >= 7) set.add('STREAK_7');
  if ((profile.platformsCompleted || []).length >= 3) set.add('MULTI_PLATFORM_3');
  if (taskBadgeTag && taskBadgeTag.trim()) set.add(taskBadgeTag.trim().toUpperCase());
  return Array.from(set);
}

/**
 * GET /api/social-media/dashboard
 */
export async function getSocialMediaDashboard(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.user!._id;
    const config = await AppConfig.findOne({ key: 'global' }).select('featureFlags').lean();
    const featureEnabled = config?.featureFlags?.socialMediaEnabled ?? true;

    const now = new Date();
    const [tasks, submissions, profileDoc] = await Promise.all([
      SocialMediaTask.find({
        status: 'ACTIVE',
        $and: [
          { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
          { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] },
        ],
      })
        .sort({ displayOrder: 1, createdAt: -1 })
        .limit(50)
        .lean(),
      SocialMediaSubmission.find({ userId }).sort({ createdAt: -1 }).limit(100).lean(),
      SocialMediaProfile.findOne({ userId }).lean(),
    ]);

    const subCountByTask = new Map<
      string,
      { activeOrApproved: number; latestStatus?: string; latestSubmissionId?: string }
    >();
    for (const s of submissions) {
      const tid = s.taskId.toString();
      const entry = subCountByTask.get(tid) || { activeOrApproved: 0 };
      if (s.status === 'PENDING' || s.status === 'APPROVED') {
        entry.activeOrApproved += 1;
      }
      if (!entry.latestStatus) {
        entry.latestStatus = s.status;
        entry.latestSubmissionId = s._id.toString();
      }
      subCountByTask.set(tid, entry);
    }

    const taskMap = new Map(tasks.map((t) => [t._id.toString(), t]));

    const mappedTasks = tasks.map((t) => {
      const stats = subCountByTask.get(t._id.toString()) || { activeOrApproved: 0 };
      const budgetRemaining =
        t.budgetPointsTotal > 0 ? Math.max(0, t.budgetPointsTotal - t.budgetPointsSpent) : null;
      const globalCapReached =
        typeof t.maxGlobalSubmissions === 'number' && t.approvedCount >= t.maxGlobalSubmissions;
      const budgetExhausted =
        budgetRemaining !== null && t.rewardPoints > 0 && budgetRemaining < t.rewardPoints;
      const canSubmit =
        featureEnabled &&
        !globalCapReached &&
        !budgetExhausted &&
        stats.activeOrApproved < t.maxSubmissionsPerUser;

      return {
        id: t._id.toString(),
        title: t.title,
        description: t.description,
        platform: t.platform,
        actionType: t.actionType,
        targetUrl: t.targetUrl,
        campaignName: t.campaignName || '',
        instructions: t.instructions,
        hashtags: t.hashtags || [],
        rewardPoints: t.isFundedReward === false ? 0 : t.rewardPoints,
        isFundedReward: t.isFundedReward !== false,
        budgetPointsTotal: t.budgetPointsTotal,
        budgetPointsSpent: t.budgetPointsSpent,
        maxSubmissionsPerUser: t.maxSubmissionsPerUser,
        userSubmissionCount: stats.activeOrApproved,
        latestSubmissionStatus: stats.latestStatus || null,
        latestSubmissionId: stats.latestSubmissionId || null,
        badgeTag: t.badgeTag || '',
        requiresProofScreenshot: t.requiresProofScreenshot,
        requiresProofUrl: t.requiresProofUrl,
        requiresHandle: t.requiresHandle,
        canSubmit,
      };
    });

    res.status(200).json({
      success: true,
      data: {
        featureEnabled,
        profile: {
          handles: profileDoc?.handles || {},
          currentStreakDays: profileDoc?.currentStreakDays || 0,
          longestStreakDays: profileDoc?.longestStreakDays || 0,
          totalSubmitted: profileDoc?.totalSubmitted || 0,
          totalApproved: profileDoc?.totalApproved || 0,
          totalPointsEarned: profileDoc?.totalPointsEarned || 0,
          platformsCompleted: profileDoc?.platformsCompleted || [],
          badges: profileDoc?.badges || [],
        },
        tasks: mappedTasks,
        submissions: submissions.map((s) => ({
          id: s._id.toString(),
          taskId: s.taskId.toString(),
          taskTitle: taskMap.get(s.taskId.toString())?.title || 'Social Media Task',
          platform: taskMap.get(s.taskId.toString())?.platform || 'OTHER',
          socialHandle: s.socialHandle,
          proofUrl: s.proofUrl || '',
          proofImageUrl: s.proofImageUrl || '',
          notes: s.notes || '',
          status: s.status,
          rewardPointsGranted: s.rewardPointsGranted,
          rejectionReason: s.rejectionReason || '',
          resubmissionRequestedReason: s.resubmissionRequestedReason || '',
          reviewHistory: s.reviewHistory || [],
          createdAt: s.createdAt,
          reviewedAt: s.reviewedAt || null,
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'SOCIAL_DASHBOARD_FAILED', message: err?.message || 'Failed to load Social Media Hub' },
    });
  }
}

/**
 * PUT /api/social-media/handles
 */
export async function updateSocialMediaHandles(req: AuthenticatedRequest, res: Response): Promise<void> {
  const schema = z.object({
    youtube: z.string().trim().max(100).optional(),
    instagram: z.string().trim().max(100).optional(),
    facebook: z.string().trim().max(100).optional(),
    twitterX: z.string().trim().max(100).optional(),
    telegram: z.string().trim().max(100).optional(),
    whatsapp: z.string().trim().max(30).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid social handles payload.' },
    });
    return;
  }

  const profile = await SocialMediaProfile.findOneAndUpdate(
    { userId: req.user!._id },
    {
      $set: {
        'handles.youtube': parsed.data.youtube ?? '',
        'handles.instagram': parsed.data.instagram ?? '',
        'handles.facebook': parsed.data.facebook ?? '',
        'handles.twitterX': parsed.data.twitterX ?? '',
        'handles.telegram': parsed.data.telegram ?? '',
        'handles.whatsapp': parsed.data.whatsapp ?? '',
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  res.status(200).json({ success: true, data: { handles: profile.handles } });
}

/**
 * POST /api/social-media/submissions
 */
export async function submitSocialMediaProof(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const user = req.user!;
    const userId = user._id;
    const config = await AppConfig.findOne({ key: 'global' }).select('featureFlags').lean();
    if (config?.featureFlags?.socialMediaEnabled === false) {
      res.status(403).json({
        success: false,
        error: { code: 'FEATURE_DISABLED', message: 'Social Media Department is currently disabled.' },
      });
      return;
    }

    const schema = z.object({
      taskId: z.string().trim(),
      socialHandle: z.string().trim().max(120).optional().default(''),
      proofUrl: z.string().trim().max(512).optional().default(''),
      proofImageUrl: z.string().trim().max(512).optional().default(''),
      notes: z.string().trim().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !mongoose.Types.ObjectId.isValid(parsed.data.taskId)) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Valid taskId and submission payload required.' },
      });
      return;
    }

    if (parsed.data.proofUrl && !/^https?:\/\//i.test(parsed.data.proofUrl)) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_PROOF_URL', message: 'Proof post URL must begin with http:// or https://.' },
      });
      return;
    }

    const task = await SocialMediaTask.findById(parsed.data.taskId);
    if (!task || task.status !== 'ACTIVE') {
      res.status(404).json({
        success: false,
        error: { code: 'TASK_NOT_ACTIVE', message: 'Social media task is not active or not found.' },
      });
      return;
    }

    const now = new Date();
    if ((task.startsAt && now < task.startsAt) || (task.endsAt && now > task.endsAt)) {
      res.status(400).json({
        success: false,
        error: { code: 'TASK_OUTSIDE_WINDOW', message: 'This campaign is outside its active schedule.' },
      });
      return;
    }

    if (
      task.budgetPointsTotal > 0 &&
      task.rewardPoints > 0 &&
      task.budgetPointsSpent + task.rewardPoints > task.budgetPointsTotal
    ) {
      res.status(409).json({
        success: false,
        error: { code: 'BUDGET_EXHAUSTED', message: 'Campaign points budget is exhausted.' },
      });
      return;
    }

    if (typeof task.maxGlobalSubmissions === 'number' && task.approvedCount >= task.maxGlobalSubmissions) {
      res.status(409).json({
        success: false,
        error: { code: 'CAP_REACHED', message: 'Campaign submission limit reached.' },
      });
      return;
    }

    if (task.requiresHandle && !parsed.data.socialHandle) {
      res.status(400).json({
        success: false,
        error: { code: 'HANDLE_REQUIRED', message: 'Your social profile handle is required.' },
      });
      return;
    }
    if (task.requiresProofScreenshot && !parsed.data.proofImageUrl) {
      res.status(400).json({
        success: false,
        error: { code: 'SCREENSHOT_REQUIRED', message: 'Proof screenshot upload is required.' },
      });
      return;
    }
    if (task.requiresProofUrl && !parsed.data.proofUrl) {
      res.status(400).json({
        success: false,
        error: { code: 'PROOF_URL_REQUIRED', message: 'Proof post URL is required.' },
      });
      return;
    }

    const existingCount = await SocialMediaSubmission.countDocuments({
      taskId: task._id,
      userId,
      status: { $in: ['PENDING', 'APPROVED'] },
    });
    if (existingCount >= task.maxSubmissionsPerUser) {
      res.status(409).json({
        success: false,
        error: {
          code: 'MAX_SUBMISSIONS_REACHED',
          message: 'You already have an active or approved submission for this task.',
        },
      });
      return;
    }

    const submission = await SocialMediaSubmission.create({
      taskId: task._id,
      userId,
      socialHandle: parsed.data.socialHandle,
      proofUrl: parsed.data.proofUrl,
      proofImageUrl: parsed.data.proofImageUrl,
      notes: parsed.data.notes,
      status: 'PENDING',
      rewardPointsGranted: 0,
      reviewHistory: [
        {
          action: 'SUBMITTED',
          actorId: userId,
          actorName: user.name || 'Customer',
          actorRole: user.role,
          notes: parsed.data.notes || 'Initial proof submitted',
          createdAt: now,
        },
      ],
    });

    await SocialMediaProfile.findOneAndUpdate(
      { userId },
      { $inc: { totalSubmitted: 1 } },
      { upsert: true }
    );

    res.status(201).json({
      success: true,
      data: {
        submission: {
          id: submission._id.toString(),
          taskId: task._id.toString(),
          status: submission.status,
          createdAt: submission.createdAt,
        },
      },
      message: 'Submitted / Under Review — proof queued for verification.',
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'SOCIAL_SUBMIT_FAILED', message: err?.message || 'Failed to submit proof' },
    });
  }
}

/**
 * PUT /api/social-media/submissions/:id/resubmit
 */
export async function resubmitSocialMediaProof(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid submission ID.' } });
    return;
  }

  const schema = z.object({
    socialHandle: z.string().trim().max(120).optional(),
    proofUrl: z.string().trim().max(512).optional(),
    proofImageUrl: z.string().trim().max(512).optional(),
    notes: z.string().trim().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid resubmission.' } });
    return;
  }

  const sub = await SocialMediaSubmission.findOne({ _id: id, userId: req.user!._id });
  if (!sub) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Submission not found.' } });
    return;
  }
  if (sub.status !== 'RESUBMISSION_REQUESTED' && sub.status !== 'REJECTED') {
    res.status(409).json({
      success: false,
      error: { code: 'INVALID_STATE', message: 'Only rejected or resubmission-requested entries can be resubmitted.' },
    });
    return;
  }

  if (parsed.data.socialHandle !== undefined) sub.socialHandle = parsed.data.socialHandle;
  if (parsed.data.proofUrl !== undefined) sub.proofUrl = parsed.data.proofUrl;
  if (parsed.data.proofImageUrl !== undefined) sub.proofImageUrl = parsed.data.proofImageUrl;
  if (parsed.data.notes !== undefined) sub.notes = parsed.data.notes;
  sub.status = 'PENDING';
  sub.rejectionReason = '';
  sub.resubmissionRequestedReason = '';
  sub.reviewHistory.push({
    action: 'RESUBMITTED',
    actorId: req.user!._id,
    actorName: req.user!.name || 'Customer',
    actorRole: req.user!.role,
    notes: parsed.data.notes || 'Updated proof resubmitted by user',
    createdAt: new Date(),
  });
  await sub.save();

  res.status(200).json({
    success: true,
    data: { submission: { id: sub._id.toString(), status: sub.status } },
    message: 'Resubmitted / Under Review.',
  });
}

/**
 * GET /api/admin/social-media/tasks
 */
export async function adminListSocialMediaTasks(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const tasks = await SocialMediaTask.find().sort({ displayOrder: 1, createdAt: -1 }).limit(100).lean();
  res.status(200).json({
    success: true,
    data: {
      tasks: tasks.map((t) => ({ ...t, id: t._id.toString() })),
    },
  });
}

/**
 * POST /api/admin/social-media/tasks
 */
export async function adminCreateSocialMediaTask(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid social task payload' },
    });
    return;
  }

  const campaignId =
    parsed.data.campaignId && mongoose.Types.ObjectId.isValid(parsed.data.campaignId)
      ? new Types.ObjectId(parsed.data.campaignId)
      : null;

  const task = await SocialMediaTask.create({
    ...parsed.data,
    rewardPoints: parsed.data.isFundedReward === false ? 0 : parsed.data.rewardPoints,
    campaignId,
    startsAt: parsed.data.startsAt ? new Date(parsed.data.startsAt) : null,
    endsAt: parsed.data.endsAt ? new Date(parsed.data.endsAt) : null,
    createdBy: req.user!._id,
    updatedBy: req.user!._id,
  });

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'SOCIAL_TASK_CREATED',
    targetEntity: 'SocialMediaTask',
    targetId: task._id.toString(),
    details: { title: task.title, platform: task.platform, rewardPoints: task.rewardPoints, isFundedReward: task.isFundedReward },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(201).json({
    success: true,
    data: { task: { ...task.toObject(), id: task._id.toString() } },
  });
}

/**
 * PUT /api/admin/social-media/tasks/:id
 */
export async function adminUpdateSocialMediaTask(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid task ID' } });
    return;
  }
  const parsed = createTaskSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid update payload' },
    });
    return;
  }

  const updates: Record<string, unknown> = { ...parsed.data, updatedBy: req.user!._id };
  if (parsed.data.isFundedReward === false) {
    updates.rewardPoints = 0;
  }
  if (parsed.data.startsAt !== undefined) {
    updates.startsAt = parsed.data.startsAt ? new Date(parsed.data.startsAt) : null;
  }
  if (parsed.data.endsAt !== undefined) {
    updates.endsAt = parsed.data.endsAt ? new Date(parsed.data.endsAt) : null;
  }
  if (parsed.data.campaignId !== undefined) {
    updates.campaignId =
      parsed.data.campaignId && mongoose.Types.ObjectId.isValid(parsed.data.campaignId)
        ? new Types.ObjectId(parsed.data.campaignId)
        : null;
  }

  const updated = await SocialMediaTask.findByIdAndUpdate(
    req.params.id,
    { $set: updates },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Social task not found' } });
    return;
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'SOCIAL_TASK_UPDATED',
    targetEntity: 'SocialMediaTask',
    targetId: updated._id.toString(),
    details: updates,
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    data: { task: { ...updated.toObject(), id: updated._id.toString() } },
  });
}

/**
 * GET /api/admin/social-media/submissions
 */
export async function adminListSocialMediaSubmissions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const status = req.query.status ? String(req.query.status).toUpperCase() : '';
  const platform = req.query.platform ? String(req.query.platform).toUpperCase() : '';
  const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';

  const filter: Record<string, unknown> = {};
  if (['PENDING', 'APPROVED', 'REJECTED', 'RESUBMISSION_REQUESTED'].includes(status)) {
    filter.status = status;
  }

  const subs = await SocialMediaSubmission.find(filter)
    .populate('userId', 'name mobile referralCode')
    .populate('taskId', 'title platform actionType rewardPoints isFundedReward budgetPointsTotal budgetPointsSpent')
    .populate('reviewedBy', 'name role')
    .sort({ createdAt: -1 })
    .limit(150)
    .lean();

  const mapped = subs
    .map((s: any) => ({
      id: s._id.toString(),
      status: s.status,
      socialHandle: s.socialHandle,
      proofUrl: s.proofUrl,
      proofImageUrl: s.proofImageUrl,
      notes: s.notes,
      rewardPointsGranted: s.rewardPointsGranted,
      rejectionReason: s.rejectionReason,
      resubmissionRequestedReason: s.resubmissionRequestedReason || '',
      reviewHistory: s.reviewHistory || [],
      createdAt: s.createdAt,
      reviewedAt: s.reviewedAt,
      reviewer: s.reviewedBy ? { id: s.reviewedBy._id?.toString(), name: s.reviewedBy.name, role: s.reviewedBy.role } : null,
      user: s.userId
        ? { id: s.userId._id?.toString(), name: s.userId.name, mobile: s.userId.mobile, referralCode: s.userId.referralCode }
        : null,
      task: s.taskId
        ? {
            id: s.taskId._id?.toString(),
            title: s.taskId.title,
            platform: s.taskId.platform,
            actionType: s.taskId.actionType,
            rewardPoints: s.taskId.rewardPoints,
            isFundedReward: s.taskId.isFundedReward !== false,
            budgetPointsTotal: s.taskId.budgetPointsTotal,
            budgetPointsSpent: s.taskId.budgetPointsSpent,
          }
        : null,
    }))
    .filter((item) => {
      if (platform && platform !== 'ALL' && item.task?.platform !== platform) {
        return false;
      }
      if (search) {
        const hay = `${item.user?.name || ''} ${item.user?.mobile || ''} ${item.socialHandle || ''} ${item.task?.title || ''}`.toLowerCase();
        return hay.includes(search);
      }
      return true;
    });

  res.status(200).json({
    success: true,
    data: { submissions: mapped },
  });
}

/**
 * POST /api/admin/social-media/submissions/:id/review
 */
export async function adminReviewSocialMediaSubmission(req: AuthenticatedRequest, res: Response): Promise<void> {
  const submissionId = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(submissionId)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid submission ID' } });
    return;
  }

  const decision = String(req.body?.decision || '').toUpperCase();
  const reason = String(req.body?.rejectionReason || req.body?.reason || '').trim().slice(0, 400);
  if (decision !== 'APPROVE' && decision !== 'REJECT' && decision !== 'REQUEST_RESUBMISSION') {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'decision must be APPROVE, REJECT, or REQUEST_RESUBMISSION.' },
    });
    return;
  }

  const reviewer = req.user!;
  const session = await mongoose.startSession();
  try {
    type Outcome =
      | { status: 400 | 404 | 409; code: string; message: string }
      | {
          status: 200;
          data: { id: string; status: string; rewardPointsGranted: number; ledgerEntryId: string | null };
          notify: { userId: Types.ObjectId; taskTitle: string; decision: 'APPROVED' | 'REJECTED' | 'RESUBMISSION_REQUESTED'; reason?: string };
        };

    const outcome = await session.withTransaction(async (): Promise<Outcome> => {
      const claimStatusFilter = { $in: ['PENDING', 'RESUBMISSION_REQUESTED'] };

      if (decision === 'REJECT' || decision === 'REQUEST_RESUBMISSION') {
        const nextStatus = decision === 'REJECT' ? 'REJECTED' : 'RESUBMISSION_REQUESTED';
        const sub: any = await SocialMediaSubmission.findOneAndUpdate(
          { _id: new Types.ObjectId(submissionId), status: claimStatusFilter } as any,
          {
            $set: {
              status: nextStatus,
              reviewedBy: reviewer._id,
              reviewedAt: new Date(),
              ...(decision === 'REJECT'
                ? { rejectionReason: reason || 'Proof could not be verified.' }
                : { resubmissionRequestedReason: reason || 'Please upload a clearer screenshot / post link.' }),
            },
            $push: {
              reviewHistory: {
                action: nextStatus,
                actorId: reviewer._id,
                actorName: reviewer.name || 'Reviewer',
                actorRole: reviewer.role,
                notes: reason || nextStatus,
                createdAt: new Date(),
              },
            },
          },
          { returnDocument: 'after', session }
        );
        if (!sub) {
          const existing = await SocialMediaSubmission.findById(submissionId).session(session);
          if (!existing) return { status: 404, code: 'NOT_FOUND', message: 'Submission not found.' };
          return {
            status: 409,
            code: 'ALREADY_REVIEWED',
            message: `Submission already ${existing.status.toLowerCase()}.`,
          };
        }
        const taskDoc = await SocialMediaTask.findById(sub.taskId).select('title').session(session).lean();
        return {
          status: 200,
          data: { id: sub._id.toString(), status: sub.status, rewardPointsGranted: 0, ledgerEntryId: null },
          notify: {
            userId: sub.userId,
            taskTitle: taskDoc?.title || 'Social Media Task',
            decision: nextStatus,
            reason,
          },
        };
      }

      // APPROVE flow: Atomically claim submission first to prevent concurrent double approvals
      const sub: any = await SocialMediaSubmission.findOneAndUpdate(
        { _id: new Types.ObjectId(submissionId), status: claimStatusFilter } as any,
        {
          $set: {
            status: 'APPROVED',
            reviewedBy: reviewer._id,
            reviewedAt: new Date(),
            rejectionReason: '',
            resubmissionRequestedReason: '',
          },
        },
        { returnDocument: 'after', session }
      );
      if (!sub) {
        const existing = await SocialMediaSubmission.findById(submissionId).session(session);
        if (!existing) return { status: 404, code: 'NOT_FOUND', message: 'Submission not found.' };
        return {
          status: 409,
          code: 'ALREADY_REVIEWED',
          message: `Submission already ${existing.status.toLowerCase()}.`,
        };
      }

      await User.findByIdAndUpdate(sub.userId, { $inc: { walletMutationVersion: 1 } }, { session });

      const task = await SocialMediaTask.findById(sub.taskId).session(session);
      if (!task) {
        throw Object.assign(new Error('Associated task no longer exists.'), { httpStatus: 404, code: 'TASK_NOT_FOUND' });
      }

      // Genuine funding enforcement: unfunded demo tasks cannot mint redeemable points
      if (task.isFundedReward === false && (task.rewardPoints || 0) > 0) {
        throw Object.assign(
          new Error('Unfunded demonstration tasks cannot credit redeemable rewards.'),
          { httpStatus: 409, code: 'UNFUNDED_DEMO_TASK' }
        );
      }

      const rewardPoints = task.isFundedReward === false ? 0 : Number(task.rewardPoints || 0);
      if (
        task.budgetPointsTotal > 0 &&
        rewardPoints > 0 &&
        task.budgetPointsSpent + rewardPoints > task.budgetPointsTotal
      ) {
        throw Object.assign(
          new Error('Campaign points budget is exhausted; increase budget before approving.'),
          { httpStatus: 409, code: 'BUDGET_EXHAUSTED' }
        );
      }

      if (typeof task.maxGlobalSubmissions === 'number' && task.approvedCount >= task.maxGlobalSubmissions) {
        throw Object.assign(new Error('Task global completion cap reached.'), { httpStatus: 409, code: 'CAP_REACHED' });
      }

      let ledgerEntryId: Types.ObjectId | null = null;
      if (rewardPoints > 0) {
        const idempotencyKey = `SOCIAL_MEDIA_REWARD_${sub._id.toString()}`;
        const existingLedger = await WalletLedgerEntry.findOne({ idempotencyKey }).session(session);
        if (!existingLedger) {
          const [ledgerDoc] = await WalletLedgerEntry.create(
            [
              {
                userId: sub.userId,
                entryType: 'TASK_REWARD',
                amountPaise: 0,
                pointsEquivalent: rewardPoints,
                status: 'CONFIRMED',
                balanceBeforePaise: 0,
                balanceAfterPaise: 0,
                referenceEntity: 'SocialMediaSubmission',
                referenceId: sub._id,
                idempotencyKey,
                notes: `Social Media Task: ${task.title} (${task.platform})`,
                metadata: {
                  activity: 'SOCIAL_MEDIA_TASK',
                  taskId: task._id.toString(),
                  platform: task.platform,
                  actionType: task.actionType,
                  rewardPolicy: 'REDEEMABLE_V1',
                  rewardClassification: 'PROMOTIONAL_POINTS',
                  unit: 'POINTS',
                  points: rewardPoints,
                  reviewedBy: reviewer._id.toString(),
                },
              },
            ],
            { session }
          );
          ledgerEntryId = ledgerDoc._id;
        } else {
          ledgerEntryId = existingLedger._id;
        }
      }

      sub.rewardPointsGranted = rewardPoints;
      sub.ledgerEntryId = ledgerEntryId;
      sub.reviewHistory.push({
        action: 'APPROVED',
        actorId: reviewer._id,
        actorName: reviewer.name || 'Reviewer',
        actorRole: reviewer.role,
        notes: rewardPoints > 0 ? `Approved & credited +${rewardPoints} PTS` : 'Verified (unfunded/demo 0 PTS)',
        createdAt: new Date(),
      });
      await sub.save({ session });

      task.approvedCount += 1;
      task.budgetPointsSpent += rewardPoints;
      if (
        (task.budgetPointsTotal > 0 &&
          rewardPoints > 0 &&
          task.budgetPointsSpent + rewardPoints > task.budgetPointsTotal) ||
        (typeof task.maxGlobalSubmissions === 'number' && task.approvedCount >= task.maxGlobalSubmissions)
      ) {
        task.status = 'COMPLETED';
      }
      await task.save({ session });

      const now = new Date();
      const todayIst = getIstDateString(now);
      const yesterdayIst = getIstYesterdayString(now);
      let profile = await SocialMediaProfile.findOne({ userId: sub.userId }).session(session);
      if (!profile) {
        profile = new SocialMediaProfile({ userId: sub.userId });
      }

      let nextStreak = profile.currentStreakDays || 0;
      if (profile.lastApprovedIstDate === todayIst) {
        nextStreak = Math.max(1, nextStreak);
      } else if (profile.lastApprovedIstDate === yesterdayIst) {
        nextStreak += 1;
      } else {
        nextStreak = 1;
      }

      const platformSet = new Set(profile.platformsCompleted || []);
      platformSet.add(task.platform);

      profile.currentStreakDays = nextStreak;
      profile.longestStreakDays = Math.max(profile.longestStreakDays || 0, nextStreak);
      profile.lastApprovedIstDate = todayIst;
      profile.totalApproved += 1;
      profile.totalPointsEarned += rewardPoints;
      profile.platformsCompleted = Array.from(platformSet);
      profile.badges = computeSocialBadges(profile, task.badgeTag);
      await profile.save({ session });

      return {
        status: 200,
        data: {
          id: sub._id.toString(),
          status: sub.status,
          rewardPointsGranted: rewardPoints,
          ledgerEntryId: ledgerEntryId ? ledgerEntryId.toString() : null,
        },
        notify: {
          userId: sub.userId,
          taskTitle: task.title,
          decision: 'APPROVED',
        },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({
        success: false,
        error: { code: outcome.code, message: outcome.message },
      });
      return;
    }

    await AdminAuditLog.create({
      adminId: reviewer._id,
      action:
        decision === 'APPROVE'
          ? 'SOCIAL_SUBMISSION_APPROVED'
          : decision === 'REJECT'
          ? 'SOCIAL_SUBMISSION_REJECTED'
          : 'SOCIAL_SUBMISSION_RESUBMISSION_REQUESTED',
      targetEntity: 'SocialMediaSubmission',
      targetId: submissionId,
      details: { ...outcome.data, reviewerRole: reviewer.role, reason },
      ipAddress: req.ip || '127.0.0.1',
    });

    await notifySocialReviewDecision({
      submissionId,
      userId: outcome.notify.userId,
      taskTitle: outcome.notify.taskTitle,
      decision: outcome.notify.decision,
      rewardPoints: outcome.data.rewardPointsGranted,
      reason: outcome.notify.reason,
    });

    res.status(200).json({ success: true, data: outcome.data });
  } catch (err: any) {
    if (err?.httpStatus && err?.code) {
      res.status(err.httpStatus).json({
        success: false,
        error: { code: err.code, message: err.message },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'SOCIAL_REVIEW_FAILED', message: err?.message || 'Failed to review submission' },
    });
  } finally {
    await session.endSession();
  }
}

/**
 * GET /api/admin/social-media/audit-logs
 */
export async function adminListSocialMediaAuditLogs(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const logs = await AdminAuditLog.find({
    targetEntity: { $in: ['SocialMediaTask', 'SocialMediaSubmission'] },
  })
    .populate('adminId', 'name mobile role')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.status(200).json({
    success: true,
    data: {
      logs: logs.map((l: any) => ({
        id: l._id.toString(),
        action: l.action,
        targetEntity: l.targetEntity,
        targetId: l.targetId,
        details: l.details,
        createdAt: l.createdAt,
        actor: l.adminId ? { id: l.adminId._id?.toString(), name: l.adminId.name, role: l.adminId.role } : null,
      })),
    },
  });
}
