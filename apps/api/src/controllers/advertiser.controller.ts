import { Request, Response } from 'express';
import crypto from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import {
  AdminAuditLog,
  AdvertiserAccount,
  AdvertiserBudgetLedger,
  Campaign,
  Sponsor,
  Task,
  TaskCompletion,
  User,
} from '../models';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  AdvertiserAuthenticatedRequest,
  generateAdvertiserAccessToken,
} from '../middleware/advertiserAuth';
import { hashPassword, verifyPassword } from '../services/passwordService';
import {
  notifyCampaignPublished,
  notifyTaskPublished,
} from '../services/notifications/notificationEvents';
import { normalizeIndianMobile } from './auth.controller';
import { createWithPublicIdRetry, generateSponsorId, generateTaskId } from '../utils/publicIds';
import {
  BudgetOperationError,
  creditAdvertiserBudget,
  releaseCampaignBudget,
  reserveCampaignBudget,
} from '../services/advertiser/budgetService';

const registerSchema = z.object({
  businessName: z.string().trim().min(2).max(140),
  contactPerson: z.string().trim().min(2).max(100),
  mobile: z.string().trim().min(10).max(16),
  email: z.string().trim().email().max(160).optional().or(z.literal('')),
  password: z.string().min(8).max(128),
  website: z.string().trim().url().max(240).optional().or(z.literal('')),
  businessRegNumber: z.string().trim().max(80).optional().or(z.literal('')),
});

const loginSchema = z.object({
  mobile: z.string().trim().min(10).max(16),
  password: z.string().min(1).max(128),
});

const createCampaignSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000).optional(),
  advertiserBudgetPaise: z.number().int().min(0).max(100_000_000_00).default(0),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

const createTaskSchema = z.object({
  campaignId: z.string().trim(),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(1000),
  category: z
    .enum([
      'IN_APP_ACTION',
      'SURVEY',
      'MANUAL_VERIFY',
      'APP_INSTALL',
      'VIDEO_WATCH',
      'ARTICLE_READ',
      'YOUTUBE_LEARNING',
    ])
    .default('MANUAL_VERIFY'),
  rewardPoints: z.number().int().min(1).max(50000).optional(),
  totalCap: z.number().int().min(1).max(100_000_000).optional(),
  dailyCapPerUser: z.number().int().min(1).max(10).default(1),
  instructions: z.string().trim().max(2000).optional(),
  externalActionUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => /^https:\/\//i.test(u), 'Only HTTPS destination URLs are permitted.')
    .optional()
    .or(z.literal('')),
});

const fundSchema = z.object({
  amountPaise: z.number().int().min(100).max(100_000_000_00),
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: z.string().trim().min(6).max(180),
  entryType: z.enum(['SYNTHETIC_FUNDING', 'ADMIN_ADJUSTMENT', 'REFUND_REVERSAL']).default('SYNTHETIC_FUNDING'),
});

/**
 * Neutralizes spreadsheet formula injection in CSV export cells.
 */
function csvSafe(val: unknown): string {
  const s = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function serializeAdvertiser(acc: any) {
  return {
    id: acc._id.toString(),
    businessName: acc.businessName,
    contactPerson: acc.contactPerson,
    mobile: acc.mobile,
    email: acc.email || null,
    website: acc.website || null,
    businessRegNumber: acc.businessRegNumber || null,
    status: acc.status,
    rejectionReason: acc.rejectionReason || null,
    suspensionReason: acc.suspensionReason || null,
    sponsorId: acc.sponsorId || null,
    sponsorRef: acc.sponsorRef ? acc.sponsorRef.toString() : null,
    budgetBalancePaise: acc.budgetBalancePaise || 0,
    reservedBudgetPaise: acc.reservedBudgetPaise || 0,
    spentBudgetPaise: acc.spentBudgetPaise || 0,
    approvedAt: acc.approvedAt || null,
    createdAt: acc.createdAt,
  };
}

// ---------------------------------------------------------------------------
// Public Advertiser Auth
// ---------------------------------------------------------------------------

export async function registerAdvertiser(req: Request, res: Response): Promise<void> {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid advertiser registration details.', details: parsed.error.flatten() },
    });
    return;
  }

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(parsed.data.mobile);
  } catch {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MOBILE', message: 'Please provide a valid 10-digit Indian mobile number.' },
    });
    return;
  }

  const email = parsed.data.email ? parsed.data.email.toLowerCase() : undefined;
  const dupQuery: any[] = [{ mobile: normalizedMobile }];
  if (email) dupQuery.push({ email });
  const existing = await AdvertiserAccount.findOne({ $or: dupQuery }).select('_id').lean();
  if (existing) {
    res.status(409).json({
      success: false,
      error: { code: 'ACCOUNT_EXISTS', message: 'An advertiser account with this mobile or email already exists.' },
    });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.password);

  // Strictly enforce PENDING_APPROVAL & zero balances — prevent mass assignment
  const account = await AdvertiserAccount.create({
    businessName: parsed.data.businessName,
    contactPerson: parsed.data.contactPerson,
    mobile: normalizedMobile,
    email,
    passwordHash,
    website: parsed.data.website || undefined,
    businessRegNumber: parsed.data.businessRegNumber || undefined,
    status: 'PENDING_APPROVAL',
    budgetBalancePaise: 0,
    reservedBudgetPaise: 0,
    spentBudgetPaise: 0,
  });

  const token = generateAdvertiserAccessToken({
    advertiserId: account._id.toString(),
    role: 'ADVERTISER',
    mobile: account.mobile,
  });

  res.status(201).json({
    success: true,
    data: { token, advertiser: serializeAdvertiser(account) },
  });
}

export async function loginAdvertiser(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Mobile number and password are required.' },
    });
    return;
  }

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(parsed.data.mobile);
  } catch {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MOBILE', message: 'Invalid mobile number format.' },
    });
    return;
  }

  const account = await AdvertiserAccount.findOne({ mobile: normalizedMobile }).select('+passwordHash');
  if (!account) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid advertiser mobile or password.' },
    });
    return;
  }

  const valid = await verifyPassword(account.passwordHash, parsed.data.password);
  if (!valid) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid advertiser mobile or password.' },
    });
    return;
  }

  account.lastLoginAt = new Date();
  await account.save();

  const token = generateAdvertiserAccessToken({
    advertiserId: account._id.toString(),
    role: 'ADVERTISER',
    mobile: account.mobile,
  });

  res.status(200).json({
    success: true,
    data: { token, advertiser: serializeAdvertiser(account) },
  });
}

// ---------------------------------------------------------------------------
// Authenticated Advertiser Portal Endpoints
// ---------------------------------------------------------------------------

export async function getAdvertiserMe(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  res.status(200).json({
    success: true,
    data: { advertiser: serializeAdvertiser(req.advertiser!) },
  });
}

export async function updateAdvertiserProfile(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const schema = z.object({
    contactPerson: z.string().trim().min(2).max(100).optional(),
    website: z.string().trim().url().max(240).optional().or(z.literal('')),
    businessRegNumber: z.string().trim().max(80).optional().or(z.literal('')),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid profile update payload.' },
    });
    return;
  }

  // Explicit allowlist: cannot alter sponsorId, status, roles, or budget fields
  const updates: Record<string, unknown> = {};
  if (parsed.data.contactPerson !== undefined) updates.contactPerson = parsed.data.contactPerson;
  if (parsed.data.website !== undefined) updates.website = parsed.data.website || undefined;
  if (parsed.data.businessRegNumber !== undefined) {
    updates.businessRegNumber = parsed.data.businessRegNumber || undefined;
  }

  const updated = await AdvertiserAccount.findByIdAndUpdate(
    req.advertiser!._id,
    { $set: updates },
    { returnDocument: 'after' }
  );

  res.status(200).json({
    success: true,
    data: { advertiser: serializeAdvertiser(updated!) },
  });
}

export async function getAdvertiserDashboard(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const adv = req.advertiser!;
  const sponsorRef = adv.sponsorRef;

  if (!sponsorRef) {
    res.status(200).json({
      success: true,
      data: {
        advertiser: serializeAdvertiser(adv),
        metrics: {
          totalCampaigns: 0,
          activeCampaigns: 0,
          draftCampaigns: 0,
          publishedTasks: 0,
          pendingCompletions: 0,
          approvedCompletions: 0,
          rejectedCompletions: 0,
        },
        recentTransactions: [],
      },
    });
    return;
  }

  const ownedCampaigns = await Campaign.find({ sponsorRef }).select('_id status').lean();
  const campaignIds = ownedCampaigns.map((c) => c._id);

  const [publishedTasks, compAgg, recentTransactions] = await Promise.all([
    campaignIds.length > 0
      ? Task.countDocuments({ campaignId: { $in: campaignIds }, status: 'PUBLISHED' })
      : 0,
    campaignIds.length > 0
      ? TaskCompletion.aggregate([
          { $match: { campaignId: { $in: campaignIds } } },
          { $group: { _id: '$status', count: { $sum: 1 } } },
        ])
      : [],
    AdvertiserBudgetLedger.find({ advertiserId: adv._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(10)
      .lean(),
  ]);

  const statusMap = new Map<string, number>();
  for (const row of compAgg) statusMap.set(String(row._id), Number(row.count));

  res.status(200).json({
    success: true,
    data: {
      advertiser: serializeAdvertiser(adv),
      metrics: {
        totalCampaigns: ownedCampaigns.length,
        activeCampaigns: ownedCampaigns.filter((c) => c.status === 'ACTIVE').length,
        draftCampaigns: ownedCampaigns.filter((c) => c.status === 'DRAFT').length,
        publishedTasks,
        pendingCompletions: statusMap.get('PENDING_REVIEW') || 0,
        approvedCompletions: statusMap.get('VERIFIED') || 0,
        rejectedCompletions: statusMap.get('REJECTED') || 0,
      },
      recentTransactions,
    },
  });
}

export async function listAdvertiserCampaigns(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const adv = req.advertiser!;
  const items = await Campaign.find({ sponsorRef: adv.sponsorRef })
    .select('name description sponsorId status advertiserBudgetPaise spentBudgetPaise startDate endDate createdAt updatedAt')
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .lean();

  res.status(200).json({ success: true, data: { items } });
}

export async function createAdvertiserCampaign(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const adv = req.advertiser!;
  const parsed = createCampaignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid campaign payload.', details: parsed.error.flatten() },
    });
    return;
  }

  // Strictly creates in DRAFT status; advertiser cannot self-publish
  const isOfflineCommercial = parsed.data.advertiserBudgetPaise === 0;
  const campaign = await Campaign.create({
    sponsorRef: adv.sponsorRef!,
    sponsorId: adv.sponsorId!,
    name: parsed.data.name,
    advertiserName: adv.businessName,
    description: parsed.data.description,
    status: 'DRAFT',
    isSandbox: false,
    advertiserBudgetPaise: parsed.data.advertiserBudgetPaise,
    spentBudgetPaise: 0,
    authorizedAgreementRef: isOfflineCommercial
      ? `OFFLINE-${adv.sponsorId}`
      : `ADV-${adv.sponsorId}`,
    webhookSecret: crypto.randomBytes(24).toString('hex'),
    startDate: parsed.data.startDate ? new Date(parsed.data.startDate) : undefined,
    endDate: parsed.data.endDate ? new Date(parsed.data.endDate) : undefined,
    createdBy: adv._id,
  });

  res.status(201).json({
    success: true,
    data: {
      campaign: {
        id: campaign._id.toString(),
        name: campaign.name,
        sponsorId: campaign.sponsorId,
        status: campaign.status,
        advertiserBudgetPaise: campaign.advertiserBudgetPaise,
        spentBudgetPaise: campaign.spentBudgetPaise,
        createdAt: campaign.createdAt,
      },
    },
  });
}

export async function listAdvertiserTasks(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const adv = req.advertiser!;
  const ownedCampaigns = await Campaign.find({ sponsorRef: adv.sponsorRef }).select('_id name').lean();
  const campMap = new Map(ownedCampaigns.map((c) => [c._id.toString(), c.name]));
  const campaignIds = ownedCampaigns.map((c) => c._id);

  if (campaignIds.length === 0) {
    res.status(200).json({ success: true, data: { items: [] } });
    return;
  }

  const tasks = await Task.find({ campaignId: { $in: campaignIds } })
    .select('taskCode campaignId title description category rewardPoints status totalCap completionsCount dailyCapPerUser createdAt')
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .lean();

  res.status(200).json({
    success: true,
    data: {
      items: tasks.map((t) => ({
        ...t,
        id: t._id.toString(),
        campaignName: campMap.get(t.campaignId.toString()) || 'Campaign',
      })),
    },
  });
}

export async function createAdvertiserTask(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const adv = req.advertiser!;
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid task payload.', details: parsed.error.flatten() },
    });
    return;
  }

  if (!Types.ObjectId.isValid(parsed.data.campaignId)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_CAMPAIGN_ID', message: 'Invalid campaign ID.' },
    });
    return;
  }

  // Strict ownership check — advertiser can only add tasks to their own campaign
  const campaign = await Campaign.findOne({
    _id: parsed.data.campaignId,
    sponsorRef: adv.sponsorRef,
  }).lean();
  if (!campaign) {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN_CAMPAIGN_OWNERSHIP', message: 'Campaign not found or not owned by your account.' },
    });
    return;
  }

  // Strictly creates in DRAFT status; Super Admin sets final Reward Points and publishes offline-commercial tasks.
  // totalCap defaults to 100,000,000 (unlimited eligible participants, 1 completion per user per day).
  const { result: task } = await createWithPublicIdRetry(async () =>
    Task.create({
      taskCode: generateTaskId(),
      campaignId: campaign._id,
      title: parsed.data.title,
      description: parsed.data.description,
      category: parsed.data.category,
      verificationMethod: 'MANUAL_REVIEW',
      rewardPoints: parsed.data.rewardPoints ?? 1,
      status: 'DRAFT',
      totalCap: parsed.data.totalCap ?? 100_000_000,
      completionsCount: 0,
      dailyCapPerUser: parsed.data.dailyCapPerUser,
      dwellTimeSeconds: 10,
      instructions: parsed.data.instructions,
      externalActionUrl: parsed.data.externalActionUrl || undefined,
      createdBy: adv._id,
    })
  );

  res.status(201).json({
    success: true,
    data: {
      task: {
        id: task._id.toString(),
        taskCode: task.taskCode,
        campaignId: task.campaignId.toString(),
        title: task.title,
        status: task.status,
        rewardPoints: task.rewardPoints,
        totalCap: task.totalCap,
      },
    },
  });
}

export async function getAdvertiserBudgetLedger(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const adv = req.advertiser!;
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));

  const [items, total] = await Promise.all([
    AdvertiserBudgetLedger.find({ advertiserId: adv._id })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AdvertiserBudgetLedger.countDocuments({ advertiserId: adv._id }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      balance: {
        budgetBalancePaise: adv.budgetBalancePaise,
        reservedBudgetPaise: adv.reservedBudgetPaise,
        spentBudgetPaise: adv.spentBudgetPaise,
      },
      items,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    },
  });
}

export async function getAdvertiserCompletionReport(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const adv = req.advertiser!;
  const ownedCampaigns = await Campaign.find({ sponsorRef: adv.sponsorRef }).select('_id name').lean();
  const campaignIds = ownedCampaigns.map((c) => c._id);
  const campMap = new Map(ownedCampaigns.map((c) => [c._id.toString(), c.name]));

  if (campaignIds.length === 0) {
    res.status(200).json({
      success: true,
      data: { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } },
    });
    return;
  }

  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
  const filter: Record<string, unknown> = { campaignId: { $in: campaignIds } };
  if (typeof req.query.status === 'string' && req.query.status) {
    filter.status = req.query.status;
  }

  // Strictly NO customer phone numbers, emails, or wallet balances exposed
  const [rows, total] = await Promise.all([
    TaskCompletion.find(filter)
      .select('taskId campaignId status rewardPoints completedAt rejectionReason createdAt')
      .sort({ completedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    TaskCompletion.countDocuments(filter),
  ]);

  const taskIds = Array.from(new Set(rows.map((r) => r.taskId.toString())));
  const tasks = await Task.find({ _id: { $in: taskIds } }).select('_id taskCode title').lean();
  const taskMap = new Map(tasks.map((t) => [t._id.toString(), t]));

  res.status(200).json({
    success: true,
    data: {
      items: rows.map((r) => ({
        id: r._id.toString(),
        taskCode: taskMap.get(r.taskId.toString())?.taskCode || '',
        taskTitle: taskMap.get(r.taskId.toString())?.title || '',
        campaignName: campMap.get(r.campaignId.toString()) || '',
        status: r.status,
        rewardPoints: r.rewardPoints,
        rejectionReason: r.rejectionReason || null,
        completedAt: r.completedAt || r.createdAt,
      })),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    },
  });
}

export async function exportAdvertiserCompletionCsv(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const adv = req.advertiser!;
  const ownedCampaigns = await Campaign.find({ sponsorRef: adv.sponsorRef }).select('_id name').lean();
  const campaignIds = ownedCampaigns.map((c) => c._id);
  const campMap = new Map(ownedCampaigns.map((c) => [c._id.toString(), c.name]));

  const rows = campaignIds.length
    ? await TaskCompletion.find({ campaignId: { $in: campaignIds } })
        .select('taskId campaignId status rewardPoints completedAt rejectionReason createdAt')
        .sort({ completedAt: -1 })
        .limit(1000)
        .lean()
    : [];

  const taskIds = Array.from(new Set(rows.map((r) => r.taskId.toString())));
  const tasks = taskIds.length
    ? await Task.find({ _id: { $in: taskIds } }).select('_id taskCode title').lean()
    : [];
  const taskMap = new Map(tasks.map((t) => [t._id.toString(), t]));

  const header = ['CompletionID', 'TaskID', 'TaskTitle', 'Campaign', 'Status', 'RewardPoints', 'CompletedAt', 'RejectionReason'].join(',');
  const lines = rows.map((r) =>
    [
      csvSafe(r._id.toString()),
      csvSafe(taskMap.get(r.taskId.toString())?.taskCode || ''),
      csvSafe(taskMap.get(r.taskId.toString())?.title || ''),
      csvSafe(campMap.get(r.campaignId.toString()) || ''),
      csvSafe(r.status),
      csvSafe(r.rewardPoints),
      csvSafe(new Date(r.completedAt || r.createdAt).toISOString()),
      csvSafe(r.rejectionReason || ''),
    ].join(',')
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="advertiser-${adv.sponsorId}-completions.csv"`);
  res.status(200).send([header, ...lines].join('\n'));
}

// ---------------------------------------------------------------------------
// Admin Advertiser Management Endpoints
// ---------------------------------------------------------------------------

export async function listAdminAdvertisers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const filter: Record<string, unknown> = {};
  if (typeof req.query.status === 'string' && req.query.status) {
    filter.status = req.query.status;
  }
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const q = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { businessName: { $regex: q, $options: 'i' } },
      { sponsorId: { $regex: q, $options: 'i' } },
    ];
  }

  const items = await AdvertiserAccount.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .lean();

  res.status(200).json({
    success: true,
    data: { items: items.map(serializeAdvertiser) },
  });
}

export async function approveAdminAdvertiser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid advertiser ID.' } });
    return;
  }

  const existingSponsorIdInput =
    typeof req.body?.existingSponsorId === 'string'
      ? req.body.existingSponsorId.trim().toUpperCase()
      : '';

  const session = await mongoose.startSession();
  let finalAccount: any = null;
  let errorResponse: { status: number; code: string; message: string } | null = null;

  try {
    await session.withTransaction(async () => {
      errorResponse = null;
      finalAccount = null;

      const account = await AdvertiserAccount.findById(id).session(session);
      if (!account) {
        errorResponse = { status: 404, code: 'NOT_FOUND', message: 'Advertiser account not found.' };
        return;
      }

      const now = account.approvedAt || new Date();
      let sponsorRef = account.sponsorRef;
      let sponsorId = account.sponsorId;

      if (!sponsorRef || !sponsorId) {
        if (existingSponsorIdInput) {
          const existingSponsor = await Sponsor.findOne({ sponsorId: existingSponsorIdInput }).session(session);
          if (!existingSponsor) {
            errorResponse = { status: 404, code: 'SPONSOR_NOT_FOUND', message: 'Specified Sponsor ID not found.' };
            return;
          }
          const alreadyClaimed = await AdvertiserAccount.findOne({
            sponsorRef: existingSponsor._id,
            _id: { $ne: account._id },
          })
            .session(session)
            .lean();
          if (alreadyClaimed) {
            errorResponse = {
              status: 409,
              code: 'SPONSOR_ALREADY_LINKED',
              message: 'That Sponsor ID is already linked to another advertiser.',
            };
            return;
          }
          sponsorRef = existingSponsor._id;
          sponsorId = existingSponsor.sponsorId;
        } else {
          const [createdSponsor] = await Sponsor.create(
            [
              {
                sponsorId: generateSponsorId(),
                displayName: account.businessName,
                status: 'ACTIVE',
                createdBy: req.user!._id,
              },
            ],
            { session }
          );
          sponsorRef = createdSponsor._id;
          sponsorId = createdSponsor.sponsorId;
        }

        // Mongoose ignores immutable: true fields on .save() even when previously unset.
        // Atomically assign ONLY when sponsorRef is currently missing/null inside this transaction.
        await AdvertiserAccount.collection.updateOne(
          {
            _id: account._id,
            $or: [{ sponsorRef: { $exists: false } }, { sponsorRef: null }],
          },
          {
            $set: {
              sponsorRef,
              sponsorId,
              status: 'ACTIVE',
              approvedAt: now,
              approvedBy: req.user!._id,
              updatedAt: new Date(),
            },
            $unset: {
              rejectionReason: 1,
              suspensionReason: 1,
            },
          },
          { session }
        );
      } else {
        // Already linked — idempotently ensure ACTIVE status without mutating immutable Sponsor ID
        await AdvertiserAccount.updateOne(
          { _id: account._id },
          {
            $set: {
              status: 'ACTIVE',
              approvedAt: now,
              approvedBy: req.user!._id,
            },
            $unset: {
              rejectionReason: 1,
              suspensionReason: 1,
            },
          },
          { session }
        );
      }

      finalAccount = await AdvertiserAccount.findById(account._id).session(session);
    });
  } finally {
    await session.endSession();
  }

  if (errorResponse) {
    const e = errorResponse as { status: number; code: string; message: string };
    res.status(e.status).json({ success: false, error: { code: e.code, message: e.message } });
    return;
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'ADVERTISER_APPROVED',
    targetEntity: 'AdvertiserAccount',
    targetId: finalAccount._id.toString(),
    details: { sponsorId: finalAccount.sponsorId, businessName: finalAccount.businessName },
    ipAddress: req.ip || '127.0.0.1',
  }).catch(() => {});

  res.status(200).json({ success: true, data: { advertiser: serializeAdvertiser(finalAccount) } });
}

export async function rejectAdminAdvertiser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid advertiser ID.' } });
    return;
  }
  const reason = String(req.body?.reason || 'Rejected by Admin').trim().slice(0, 500);
  const updated = await AdvertiserAccount.findByIdAndUpdate(
    id,
    { $set: { status: 'REJECTED', rejectionReason: reason } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Advertiser not found.' } });
    return;
  }
  res.status(200).json({ success: true, data: { advertiser: serializeAdvertiser(updated) } });
}

export async function suspendAdminAdvertiser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid advertiser ID.' } });
    return;
  }
  const reason = String(req.body?.reason || 'Suspended by Admin').trim().slice(0, 500);
  const updated = await AdvertiserAccount.findByIdAndUpdate(
    id,
    { $set: { status: 'SUSPENDED', suspensionReason: reason } },
    { returnDocument: 'after' }
  );
  if (!updated) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Advertiser not found.' } });
    return;
  }
  res.status(200).json({ success: true, data: { advertiser: serializeAdvertiser(updated) } });
}

export async function fundAdminAdvertiser(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid advertiser ID.' } });
    return;
  }
  const parsed = fundSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid funding payload.' } });
    return;
  }

  try {
    const { ledger, duplicate } = await creditAdvertiserBudget({
      advertiserId: new Types.ObjectId(id),
      amountPaise: parsed.data.amountPaise,
      entryType: parsed.data.entryType,
      idempotencyKey: parsed.data.idempotencyKey,
      reason: parsed.data.reason,
      actorId: req.user!._id,
      isSynthetic: true,
    });

    await AdminAuditLog.create({
      adminId: req.user!._id,
      action: 'ADVERTISER_SYNTHETIC_FUNDING',
      targetEntity: 'AdvertiserAccount',
      targetId: id,
      details: {
        amountPaise: parsed.data.amountPaise,
        idempotencyKey: parsed.data.idempotencyKey,
        duplicate,
        reason: parsed.data.reason,
      },
      ipAddress: req.ip || '127.0.0.1',
    }).catch(() => {});

    res.status(duplicate ? 200 : 201).json({ success: true, data: { ledger, duplicate } });
  } catch (err) {
    if (err instanceof BudgetOperationError) {
      res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
      return;
    }
    throw err;
  }
}

export async function submitAdvertiserCampaign(req: AdvertiserAuthenticatedRequest, res: Response): Promise<void> {
  const adv = req.advertiser!;
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid campaign ID.' } });
    return;
  }
  const campaign = await Campaign.findOne({ _id: id, sponsorRef: adv.sponsorRef });
  if (!campaign) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Campaign not found for this advertiser.' } });
    return;
  }
  if (campaign.status !== 'DRAFT') {
    res.status(200).json({
      success: true,
      data: { campaign, message: `Campaign is already ${campaign.status}.` },
    });
    return;
  }
  if (campaign.advertiserBudgetPaise > 0 && campaign.advertiserBudgetPaise > adv.budgetBalancePaise) {
    res.status(409).json({
      success: false,
      error: {
        code: 'INSUFFICIENT_ADVERTISER_BUDGET',
        message: 'Available budget is lower than this campaign budget. Please request funding or adjust the campaign.',
      },
    });
    return;
  }

  await AdminAuditLog.create({
    adminId: adv._id,
    action: 'ADVERTISER_CAMPAIGN_SUBMITTED',
    targetEntity: 'Campaign',
    targetId: campaign._id.toString(),
    details: {
      sponsorId: adv.sponsorId,
      campaignName: campaign.name,
      budgetPaise: campaign.advertiserBudgetPaise,
    },
    ipAddress: req.ip || '127.0.0.1',
  }).catch(() => {});

  res.status(200).json({
    success: true,
    data: {
      campaign,
      submitted: true,
      message: 'Campaign submitted for Admin review and approval.',
    },
  });
}

export async function listAdminAdvertiserTasks(req: AuthenticatedRequest, res: Response): Promise<void> {
  const statusFilter = typeof req.query.status === 'string' && req.query.status.trim()
    ? req.query.status.trim().toUpperCase()
    : 'DRAFT';

  const advertiserCampaigns = await Campaign.find({ sponsorRef: { $exists: true, $ne: null } })
    .select('_id name sponsorId sponsorRef advertiserName status advertiserBudgetPaise')
    .lean();
  if (advertiserCampaigns.length === 0) {
    res.status(200).json({ success: true, data: { items: [], eligibleUserCount: 0 } });
    return;
  }

  const campMap = new Map(advertiserCampaigns.map((c) => [c._id.toString(), c]));
  const sponsorRefs = advertiserCampaigns
    .map((c) => c.sponsorRef)
    .filter((id): id is Types.ObjectId => Boolean(id));
  const advertisers = await AdvertiserAccount.find({ sponsorRef: { $in: sponsorRefs } })
    .select('businessName sponsorId sponsorRef mobile email contactPerson')
    .lean();
  const advMap = new Map(advertisers.map((a) => [a.sponsorRef!.toString(), a]));

  const query: Record<string, unknown> = { campaignId: { $in: advertiserCampaigns.map((c) => c._id) } };
  if (statusFilter !== 'ALL') {
    query.status = statusFilter;
  }

  const [tasks, eligibleUserCount] = await Promise.all([
    Task.find(query)
      .select('taskCode campaignId title description category rewardPoints status totalCap completionsCount createdAt')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    User.countDocuments({ role: 'USER', status: 'ACTIVE' }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      eligibleUserCount,
      items: tasks.map((t) => {
        const camp = campMap.get(t.campaignId.toString());
        const adv = camp?.sponsorRef ? advMap.get(camp.sponsorRef.toString()) : null;
        return {
          id: t._id.toString(),
          taskCode: t.taskCode,
          title: t.title,
          description: t.description,
          category: t.category,
          status: t.status,
          rewardPoints: t.rewardPoints,
          completionsCount: t.completionsCount || 0,
          campaignId: t.campaignId.toString(),
          campaignName: camp?.name || 'Campaign',
          sponsorId: camp?.sponsorId || adv?.sponsorId || null,
          businessName: adv?.businessName || camp?.advertiserName || 'Advertiser',
          contactMobile: adv?.mobile || null,
          contactPerson: adv?.contactPerson || null,
          createdAt: t.createdAt,
        };
      }),
    },
  });
}

export async function approveAdminAdvertiserTask(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid task ID.' } });
    return;
  }

  const action = req.body?.action === 'REJECT' ? 'REJECT' : 'APPROVE';
  const task = await Task.findById(id);
  if (!task) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Task not found.' } });
    return;
  }

  if (action === 'REJECT') {
    task.status = 'ARCHIVED';
    await task.save();
    await AdminAuditLog.create({
      adminId: req.user!._id,
      action: 'ADVERTISER_TASK_REJECTED',
      targetEntity: 'Task',
      targetId: task._id.toString(),
      details: { taskCode: task.taskCode, reason: String(req.body?.reason || 'Rejected by Admin').slice(0, 300) },
      ipAddress: req.ip || '127.0.0.1',
    }).catch(() => {});
    res.status(200).json({ success: true, data: { task: { id: task._id.toString(), status: task.status } } });
    return;
  }

  const rewardPoints = Number(req.body?.rewardPoints);
  if (!Number.isInteger(rewardPoints) || rewardPoints < 1 || rewardPoints > 50_000) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_REWARD_POINTS', message: 'Super Admin must assign integer Reward Points between 1 and 50,000.' },
    });
    return;
  }
  if (req.body?.offlineCommercialAuthorized !== true) {
    res.status(400).json({
      success: false,
      error: {
        code: 'OFFLINE_AUTH_REQUIRED',
        message: 'Confirm the offline commercial arrangement before publishing this task.',
      },
    });
    return;
  }

  const campaign = await Campaign.findById(task.campaignId);
  if (campaign && campaign.status === 'DRAFT') {
    campaign.status = 'ACTIVE';
    await campaign.save();
    await notifyCampaignPublished({
      campaignId: campaign._id.toString(),
      name: campaign.name,
    });
  }

  task.rewardPoints = rewardPoints;
  task.totalCap = 100_000_000; // Unlimited eligible participants
  task.status = 'PUBLISHED';
  await task.save();

  await notifyTaskPublished(
    {
      _id: task._id,
      publicTaskId: task.taskCode,
      title: task.title,
      taskType: task.category,
      rewardPoints: task.rewardPoints,
    },
    { enabled: true, adminUserId: req.user!._id }
  );

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'ADVERTISER_TASK_APPROVED_OFFLINE',
    targetEntity: 'Task',
    targetId: task._id.toString(),
    details: {
      taskCode: task.taskCode,
      rewardPoints,
      offlineCommercialAuthorized: true,
      campaignId: task.campaignId.toString(),
    },
    ipAddress: req.ip || '127.0.0.1',
  }).catch(() => {});

  res.status(200).json({
    success: true,
    data: {
      task: {
        id: task._id.toString(),
        taskCode: task.taskCode,
        status: task.status,
        rewardPoints: task.rewardPoints,
        totalCap: task.totalCap,
      },
    },
  });
}

export async function approveAdminAdvertiserCampaign(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid campaign ID.' } });
    return;
  }

  const campaign = await Campaign.findById(id);
  if (!campaign || !campaign.sponsorRef) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Campaign not found.' } });
    return;
  }
  const advertiser = await AdvertiserAccount.findOne({ sponsorRef: campaign.sponsorRef });
  if (!advertiser || advertiser.status !== 'ACTIVE') {
    res.status(400).json({ success: false, error: { code: 'ADVERTISER_NOT_ACTIVE', message: 'Advertiser account is not active.' } });
    return;
  }

  try {
    // Legacy funded campaigns reserve prepaid budget atomically.
    // Offline-commercial campaigns (advertiserBudgetPaise === 0) activate directly after Admin review.
    if (campaign.advertiserBudgetPaise > 0) {
      await reserveCampaignBudget({
        advertiserId: advertiser._id,
        campaignId: campaign._id,
        amountPaise: campaign.advertiserBudgetPaise,
        idempotencyKey: `camp-reserve:${campaign._id.toString()}`,
        reason: `Budget reservation for campaign "${campaign.name}"`,
        actorId: req.user!._id,
        actorRole: 'ADMIN',
      });
    }

    campaign.status = 'ACTIVE';
    await campaign.save();
    await notifyCampaignPublished({
      campaignId: campaign._id.toString(),
      name: campaign.name,
    });
    res.status(200).json({
      success: true,
      data: {
        campaignId: campaign._id.toString(),
        status: campaign.status,
        commercialMode: campaign.advertiserBudgetPaise > 0 ? 'PREPAID_BUDGET' : 'OFFLINE_COMMERCIAL',
      },
    });
  } catch (err) {
    if (err instanceof BudgetOperationError) {
      res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
      return;
    }
    throw err;
  }
}

export async function releaseAdminAdvertiserCampaignBudget(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid campaign ID.' } });
    return;
  }
  const campaign = await Campaign.findById(id);
  if (!campaign || !campaign.sponsorRef) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Campaign not found.' } });
    return;
  }
  const advertiser = await AdvertiserAccount.findOne({ sponsorRef: campaign.sponsorRef });
  if (!advertiser) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Advertiser not found.' } });
    return;
  }
  const remaining = Math.max(0, campaign.advertiserBudgetPaise - campaign.spentBudgetPaise);
  if (remaining === 0) {
    res.status(200).json({ success: true, data: { releasedPaise: 0 } });
    return;
  }

  try {
    await releaseCampaignBudget({
      advertiserId: advertiser._id,
      campaignId: campaign._id,
      amountPaise: remaining,
      idempotencyKey: `camp-release:${campaign._id.toString()}`,
      reason: `Unused budget release for campaign "${campaign.name}"`,
      actorId: req.user!._id,
      actorRole: 'ADMIN',
    });
    campaign.status = 'PAUSED';
    await campaign.save();
    res.status(200).json({ success: true, data: { releasedPaise: remaining, status: campaign.status } });
  } catch (err) {
    if (err instanceof BudgetOperationError) {
      res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
      return;
    }
    throw err;
  }
}

export async function getAdminAdvertiserLedger(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid advertiser ID.' } });
    return;
  }
  const items = await AdvertiserBudgetLedger.find({ advertiserId: id })
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .lean();
  res.status(200).json({ success: true, data: { items } });
}
