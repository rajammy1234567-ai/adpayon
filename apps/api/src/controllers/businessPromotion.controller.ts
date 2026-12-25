import crypto from 'node:crypto';
import { Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  AdvertiserAccount,
  AdvertiserBudgetLedger,
  AppConfig,
  Campaign,
  Task,
} from '../models';
import { hashPassword } from '../services/passwordService';
import { createWithPublicIdRetry, generateTaskId } from '../utils/publicIds';
import {
  releaseCampaignBudget,
  reserveCampaignBudget,
} from '../services/advertiser/budgetService';

const enrollSchema = z.object({
  businessName: z.string().trim().min(2).max(140),
  contactPerson: z.string().trim().min(2).max(100),
  website: z.string().trim().url().max(240).optional().or(z.literal('')),
  businessRegNumber: z.string().trim().max(80).optional().or(z.literal('')),
});

const campaignSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000).optional().default(''),
  advertiserBudgetPaise: z.number().int().min(1000).max(100_000_000),
  reserveBudgetNow: z.boolean().optional().default(false),
});

const taskSchema = z.object({
  campaignId: z.string().trim(),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(1000),
  category: z
    .enum(['IN_APP_ACTION', 'MANUAL_VERIFY', 'SURVEY', 'VIDEO_WATCH', 'ARTICLE_READ', 'APP_INSTALL'])
    .optional()
    .default('MANUAL_VERIFY'),
  rewardPoints: z.number().int().min(1).max(10000).optional().default(10),
  dailyCapPerUser: z.number().int().min(1).max(10).optional().default(1),
  totalCap: z.number().int().min(1).max(10000000).optional().default(500),
  instructions: z.string().trim().max(1500).optional().default(''),
  externalActionUrl: z.string().trim().url().max(512).optional().or(z.literal('')),
});

async function findCustomerAdvertiser(user: { _id: Types.ObjectId; mobile?: string }) {
  let adv = await AdvertiserAccount.findOne({ userId: user._id });
  if (!adv && user.mobile) {
    adv = await AdvertiserAccount.findOne({ mobile: user.mobile });
    if (adv && !adv.userId) {
      adv.userId = user._id;
      await adv.save();
    }
  }
  return adv;
}

/**
 * GET /api/business-promotion/me
 */
export async function getMyBusinessPromotion(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const user = req.user!;
    const config = await AppConfig.findOne({ key: 'global' }).select('featureFlags').lean();
    const featureEnabled = config?.featureFlags?.businessPromotionEnabled ?? true;

    const adv = await findCustomerAdvertiser({ _id: user._id, mobile: user.mobile });
    if (!adv) {
      res.status(200).json({
        success: true,
        data: {
          featureEnabled,
          enrolled: false,
          advertiser: null,
          campaigns: [],
          tasks: [],
          ledger: [],
        },
      });
      return;
    }

    const ownedCampaigns = adv.sponsorRef
      ? await Campaign.find({ sponsorRef: adv.sponsorRef }).sort({ createdAt: -1 }).limit(50).lean()
      : [];
    const campaignIds = ownedCampaigns.map((c) => c._id);

    const [tasks, ledger] = await Promise.all([
      campaignIds.length > 0
        ? Task.find({ campaignId: { $in: campaignIds } })
            .select('taskCode campaignId title description category rewardPoints status totalCap completionsCount createdAt')
            .sort({ createdAt: -1 })
            .limit(50)
            .lean()
        : [],
      AdvertiserBudgetLedger.find({ advertiserId: adv._id }).sort({ createdAt: -1 }).limit(30).lean(),
    ]);

    res.status(200).json({
      success: true,
      data: {
        featureEnabled,
        enrolled: true,
        advertiser: {
          id: adv._id.toString(),
          businessName: adv.businessName,
          contactPerson: adv.contactPerson,
          mobile: adv.mobile,
          email: adv.email || '',
          website: adv.website || '',
          businessRegNumber: adv.businessRegNumber || '',
          status: adv.status,
          rejectionReason: adv.rejectionReason || '',
          sponsorId: adv.sponsorId || null,
          budgetBalancePaise: adv.budgetBalancePaise,
          reservedBudgetPaise: adv.reservedBudgetPaise,
          spentBudgetPaise: adv.spentBudgetPaise,
        },
        campaigns: ownedCampaigns.map((c) => ({
          id: c._id.toString(),
          name: c.name,
          description: c.description || '',
          status: c.status,
          advertiserBudgetPaise: c.advertiserBudgetPaise,
          spentBudgetPaise: c.spentBudgetPaise,
          createdAt: c.createdAt,
        })),
        tasks: tasks.map((t) => ({
          id: t._id.toString(),
          taskCode: t.taskCode,
          campaignId: t.campaignId.toString(),
          title: t.title,
          category: t.category,
          rewardPoints: t.rewardPoints,
          status: t.status,
          totalCap: t.totalCap,
          completionsCount: t.completionsCount,
          createdAt: t.createdAt,
        })),
        ledger: ledger.map((l) => ({
          id: l._id.toString(),
          entryType: l.entryType,
          amountPaise: l.amountPaise,
          reason: l.reason,
          createdAt: l.createdAt,
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'BUSINESS_PROMO_FAILED', message: err?.message || 'Failed to load business promotion' },
    });
  }
}

/**
 * POST /api/business-promotion/enroll
 * Enrolls the authenticated customer into the Advertiser infrastructure in PENDING_APPROVAL state.
 */
export async function enrollBusinessPromotion(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const user = req.user!;
    const config = await AppConfig.findOne({ key: 'global' }).select('featureFlags').lean();
    if (config?.featureFlags?.businessPromotionEnabled === false) {
      res.status(403).json({
        success: false,
        error: { code: 'FEATURE_DISABLED', message: 'Business Promotion is currently disabled.' },
      });
      return;
    }

    if (!user.mobile) {
      res.status(400).json({
        success: false,
        error: { code: 'MOBILE_REQUIRED', message: 'Verified mobile number is required to enroll.' },
      });
      return;
    }

    const parsed = enrollSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid enrollment data.' },
      });
      return;
    }

    const existing = await findCustomerAdvertiser({ _id: user._id, mobile: user.mobile });
    if (existing) {
      res.status(200).json({
        success: true,
        data: {
          advertiser: {
            id: existing._id.toString(),
            businessName: existing.businessName,
            status: existing.status,
            sponsorId: existing.sponsorId || null,
          },
        },
        message: 'Business profile already linked.',
      });
      return;
    }

    const passwordHash = await hashPassword(crypto.randomBytes(24).toString('hex'));
    const account = await AdvertiserAccount.create({
      userId: user._id,
      businessName: parsed.data.businessName,
      contactPerson: parsed.data.contactPerson,
      mobile: user.mobile,
      email: user.email || undefined,
      passwordHash,
      website: parsed.data.website || undefined,
      businessRegNumber: parsed.data.businessRegNumber || undefined,
      status: 'PENDING_APPROVAL',
      budgetBalancePaise: 0,
      reservedBudgetPaise: 0,
      spentBudgetPaise: 0,
    });

    res.status(201).json({
      success: true,
      data: {
        advertiser: {
          id: account._id.toString(),
          businessName: account.businessName,
          status: account.status,
          sponsorId: null,
        },
      },
      message: 'Business profile submitted for admin approval.',
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'ENROLL_FAILED', message: err?.message || 'Failed to enroll business profile' },
    });
  }
}

/**
 * POST /api/business-promotion/campaigns
 */
export async function createBusinessCampaign(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const user = req.user!;
    const adv = await findCustomerAdvertiser({ _id: user._id, mobile: user.mobile });
    if (!adv || adv.status !== 'ACTIVE' || !adv.sponsorRef) {
      res.status(403).json({
        success: false,
        error: {
          code: 'ADVERTISER_NOT_ACTIVE',
          message: 'Admin approval and an active Sponsor ID are required before creating campaigns.',
        },
      });
      return;
    }

    const parsed = campaignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid campaign payload' },
      });
      return;
    }

    if (parsed.data.reserveBudgetNow && adv.budgetBalancePaise < parsed.data.advertiserBudgetPaise) {
      res.status(409).json({
        success: false,
        error: {
          code: 'INSUFFICIENT_ADVERTISER_BUDGET',
          message: 'Insufficient available advertiser budget. Request admin budget credit first.',
        },
      });
      return;
    }

    const campaign = await Campaign.create({
      sponsorRef: adv.sponsorRef,
      sponsorId: adv.sponsorId,
      name: parsed.data.name,
      advertiserName: adv.businessName,
      description: parsed.data.description,
      status: 'DRAFT',
      isSandbox: false,
      advertiserBudgetPaise: parsed.data.advertiserBudgetPaise,
      spentBudgetPaise: 0,
      authorizedAgreementRef: `BIZ-${adv.sponsorId}`,
      webhookSecret: crypto.randomBytes(24).toString('hex'),
      createdBy: adv._id,
    });

    if (parsed.data.reserveBudgetNow) {
      await reserveCampaignBudget({
        advertiserId: adv._id,
        campaignId: campaign._id,
        amountPaise: parsed.data.advertiserBudgetPaise,
        idempotencyKey: `BIZ_RESERVE_${campaign._id.toString()}_${Date.now()}`,
        reason: `Campaign budget reserved by customer advertiser (${campaign.name})`,
        actorId: adv._id,
        actorRole: 'ADVERTISER',
      });
    }

    res.status(201).json({
      success: true,
      data: {
        campaign: {
          id: campaign._id.toString(),
          name: campaign.name,
          status: campaign.status,
          advertiserBudgetPaise: campaign.advertiserBudgetPaise,
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'CAMPAIGN_CREATE_FAILED', message: err?.message || 'Failed to create campaign' },
    });
  }
}

/**
 * POST /api/business-promotion/tasks
 */
export async function createBusinessTask(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const user = req.user!;
    const adv = await findCustomerAdvertiser({ _id: user._id, mobile: user.mobile });
    if (!adv || adv.status !== 'ACTIVE' || !adv.sponsorRef) {
      res.status(403).json({
        success: false,
        error: { code: 'ADVERTISER_NOT_ACTIVE', message: 'Active approved advertiser account required.' },
      });
      return;
    }

    const parsed = taskSchema.safeParse(req.body);
    if (!parsed.success || !Types.ObjectId.isValid(parsed.data.campaignId)) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Invalid business promotion task payload.' },
      });
      return;
    }

    const campaign = await Campaign.findOne({
      _id: parsed.data.campaignId,
      sponsorRef: adv.sponsorRef,
    }).lean();
    if (!campaign) {
      res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN_CAMPAIGN', message: 'Campaign not found or not owned by your business.' },
      });
      return;
    }

    const { result: task } = await createWithPublicIdRetry(async () =>
      Task.create({
        taskCode: generateTaskId(),
        campaignId: campaign._id,
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        verificationMethod: 'MANUAL_REVIEW',
        rewardPoints: parsed.data.rewardPoints,
        status: 'DRAFT', // Strictly requires Admin review & publish
        totalCap: parsed.data.totalCap,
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
          title: task.title,
          status: task.status,
          rewardPoints: task.rewardPoints,
        },
      },
      message: 'Promotion task drafted and awaiting admin review.',
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'TASK_CREATE_FAILED', message: err?.message || 'Failed to create promotion task' },
    });
  }
}

/**
 * POST /api/business-promotion/campaigns/:id/budget
 * Reserves or releases campaign budget using the existing atomic budgetService ledger.
 */
export async function manageBusinessCampaignBudget(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const user = req.user!;
    const campaignId = String(req.params.id || '');
    const action = String(req.body?.action || '').toUpperCase();
    const amountPaise = Number(req.body?.amountPaise || 0);
    const idempotencyKey = String(req.body?.idempotencyKey || `BIZ_${action}_${campaignId}_${Date.now()}`);

    if (!Types.ObjectId.isValid(campaignId) || !['RESERVE', 'RELEASE'].includes(action) || !Number.isInteger(amountPaise) || amountPaise <= 0) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Valid campaign ID, RESERVE/RELEASE action, and positive integer amountPaise required.' },
      });
      return;
    }

    const adv = await findCustomerAdvertiser({ _id: user._id, mobile: user.mobile });
    if (!adv || adv.status !== 'ACTIVE' || !adv.sponsorRef) {
      res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Active business account required.' } });
      return;
    }

    const campaign = await Campaign.findOne({ _id: campaignId, sponsorRef: adv.sponsorRef }).lean();
    if (!campaign) {
      res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Campaign not found.' } });
      return;
    }

    if (action === 'RESERVE') {
      const result = await reserveCampaignBudget({
        advertiserId: adv._id,
        campaignId: campaign._id,
        amountPaise,
        idempotencyKey,
        reason: `Customer campaign budget reserve (${campaign.name})`,
        actorId: adv._id,
        actorRole: 'ADVERTISER',
      });
      res.status(200).json({ success: true, data: result });
      return;
    }

    const result = await releaseCampaignBudget({
      advertiserId: adv._id,
      campaignId: campaign._id,
      amountPaise,
      idempotencyKey,
      reason: `Customer campaign budget release (${campaign.name})`,
      actorId: adv._id,
      actorRole: 'ADVERTISER',
    });
    res.status(200).json({ success: true, data: result });
  } catch (err: any) {
    res.status(409).json({
      success: false,
      error: { code: 'BUDGET_ACTION_FAILED', message: err?.message || 'Budget update failed' },
    });
  }
}
