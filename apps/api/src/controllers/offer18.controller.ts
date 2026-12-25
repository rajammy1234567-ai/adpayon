import crypto from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AdminAuditLog, Offer, Offer18ProviderConfig, WalletLedgerEntry } from '../models';
import { Offer18Click, Offer18ClickStatus } from '../models/Offer18Click';
import { KeyedMutex } from '../utils/keyedMutex';
import {
  fetchNormalizedOffer18Catalog,
  getEffectiveOffer18Settings,
  maskSecretValue,
} from '../services/offer18/offer18Adapter';

const offer18Mutex = new KeyedMutex();

/**
 * GET /api/admin/offer18/settings
 */
export async function getOffer18Settings(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const cfg = await getEffectiveOffer18Settings();
  const baseOrigin = env.PUBLIC_OFFER_ORIGIN || 'https://adpayon-client-api.onrender.com';

  res.status(200).json({
    success: true,
    data: {
      enabled: cfg.enabled,
      accountType: cfg.accountType,
      apiUrl: cfg.apiUrl,
      mid: cfg.mid,
      affiliateId: cfg.affiliateId,
      apiKeyMasked: maskSecretValue(cfg.apiKey),
      secretKeyMasked: maskSecretValue(cfg.secretKey),
      postbackSecretMasked: maskSecretValue(cfg.postbackSecret),
      hasApiCredentials: cfg.hasApiCredentials,
      hasPostbackSecret: cfg.hasPostbackSecret,
      onlyIncentivizedAuthorized: cfg.onlyIncentivizedAuthorized,
      allowedCountries: cfg.allowedCountries,
      allowedDevices: cfg.allowedDevices,
      dailyConversionCap: cfg.dailyConversionCap,
      lastSyncAt: cfg.lastSyncAt,
      lastSyncStatus: cfg.lastSyncStatus,
      lastSyncMessage: cfg.lastSyncMessage,
      lastSyncCount: cfg.lastSyncCount,
      postbackUrlTemplate: `${baseOrigin}/api/webhooks/offer18/postback?aff_click_id={aff_click_id}&status={status}&conversion_id={tid}&payout={payout}&event={event}`,
    },
  });
}

/**
 * PUT /api/admin/offer18/settings
 */
export async function updateOffer18Settings(req: AuthenticatedRequest, res: Response): Promise<void> {
  const schema = z.object({
    enabled: z.boolean().optional(),
    accountType: z.enum(['AFFILIATE', 'NETWORK']).optional(),
    apiUrl: z.string().trim().url().optional(),
    mid: z.string().trim().max(80).optional(),
    affiliateId: z.string().trim().max(80).optional(),
    apiKey: z.string().trim().max(256).optional(),
    secretKey: z.string().trim().max(256).optional(),
    postbackSecret: z.string().trim().max(256).optional(),
    onlyIncentivizedAuthorized: z.boolean().optional(),
    allowedCountries: z.array(z.string().trim().toUpperCase().max(8)).optional(),
    allowedDevices: z.array(z.string().trim().toUpperCase().max(20)).optional(),
    dailyConversionCap: z.number().int().min(0).max(100000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid settings payload' },
    });
    return;
  }

  const d = parsed.data;
  const setFields: Record<string, unknown> = { updatedBy: req.user!._id };
  if (d.enabled !== undefined) setFields.enabled = d.enabled;
  if (d.accountType !== undefined) setFields.accountType = d.accountType;
  if (d.apiUrl !== undefined) setFields.apiUrl = d.apiUrl;
  if (d.mid !== undefined) setFields.mid = d.mid;
  if (d.affiliateId !== undefined) setFields.affiliateId = d.affiliateId;
  if (d.apiKey) setFields.apiKey = d.apiKey;
  if (d.secretKey) setFields.secretKey = d.secretKey;
  if (d.postbackSecret) setFields.postbackSecret = d.postbackSecret;
  if (d.onlyIncentivizedAuthorized !== undefined) {
    setFields.onlyIncentivizedAuthorized = d.onlyIncentivizedAuthorized;
  }
  if (d.allowedCountries !== undefined) setFields.allowedCountries = d.allowedCountries;
  if (d.allowedDevices !== undefined) setFields.allowedDevices = d.allowedDevices;
  if (d.dailyConversionCap !== undefined) setFields.dailyConversionCap = d.dailyConversionCap;

  const cfgBefore = await Offer18ProviderConfig.findOne({ key: 'offer18' })
    .select('+apiKey +secretKey +postbackSecret')
    .lean();

  const effectiveEnabled = d.enabled !== undefined ? d.enabled : Boolean(cfgBefore?.enabled);
  if (effectiveEnabled) {
    const nextMid = d.mid !== undefined ? d.mid : cfgBefore?.mid || env.OFFER18_MID || '';
    const nextAid =
      d.affiliateId !== undefined ? d.affiliateId : cfgBefore?.affiliateId || env.OFFER18_AFFILIATE_ID || '';
    const nextKey = d.apiKey || cfgBefore?.apiKey || env.OFFER18_API_KEY || '';
    const nextType = d.accountType || cfgBefore?.accountType || 'AFFILIATE';
    const nextSec = d.secretKey || cfgBefore?.secretKey || env.OFFER18_SECRET_KEY || '';

    const hasCreds =
      nextType === 'NETWORK'
        ? Boolean(nextMid && nextKey && nextSec)
        : Boolean(nextMid && nextAid && nextKey);

    if (!hasCreds) {
      res.status(409).json({
        success: false,
        error: {
          code: 'OFFER18_CREDENTIALS_REQUIRED',
          message: 'Cannot enable Offer18 until valid MID, Affiliate/Secret ID, and API Key are configured.',
        },
      });
      return;
    }
  }

  await Offer18ProviderConfig.findOneAndUpdate(
    { key: 'offer18' },
    { $set: setFields },
    { upsert: true, returnDocument: 'after' }
  );

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'OFFER18_SETTINGS_UPDATED',
    targetEntity: 'Offer18ProviderConfig',
    targetId: 'offer18',
    details: {
      enabled: d.enabled,
      accountType: d.accountType,
      onlyIncentivizedAuthorized: d.onlyIncentivizedAuthorized,
      dailyConversionCap: d.dailyConversionCap,
      updatedCredentials: Boolean(d.apiKey || d.secretKey || d.postbackSecret),
    },
    ipAddress: req.ip || '127.0.0.1',
  });

  await getOffer18Settings(req, res);
}

/**
 * GET /api/admin/offer18/status
 */
export async function getOffer18ConnectionStatus(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const cfg = await getEffectiveOffer18Settings();
  res.status(200).json({
    success: true,
    data: {
      enabled: cfg.enabled,
      configured: cfg.hasApiCredentials,
      hasPostbackSecret: cfg.hasPostbackSecret,
      accountType: cfg.accountType,
      status: !cfg.enabled
        ? 'DISABLED'
        : !cfg.hasApiCredentials
        ? 'CREDENTIALS_MISSING'
        : 'READY',
      lastSyncAt: cfg.lastSyncAt,
      lastSyncStatus: cfg.lastSyncStatus,
      lastSyncCount: cfg.lastSyncCount,
    },
  });
}

/**
 * GET /api/admin/offer18/offers
 * Fetches live authorized offers from Offer18 API (never generates fake offers).
 */
export async function fetchOffer18Offers(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const country = req.query.country ? String(req.query.country).trim() : undefined;
    const category = req.query.category ? String(req.query.category).trim() : undefined;
    const page = req.query.page ? Number(req.query.page) : undefined;

    const { offers, httpStatus } = await fetchNormalizedOffer18Catalog({ country, category, page });

    await Offer18ProviderConfig.findOneAndUpdate(
      { key: 'offer18' },
      {
        $set: {
          lastSyncAt: new Date(),
          lastSyncStatus: 'OK',
          lastSyncMessage: `Fetched ${offers.length} authorized offers`,
          lastSyncCount: offers.length,
        },
      },
      { upsert: true }
    );

    res.json({ success: true, data: offers, meta: { httpStatus, count: offers.length } });
  } catch (err: any) {
    const status = err?.httpStatus || 502;
    logger.warn({ message: err?.message, code: err?.code }, 'Offer18 catalog fetch blocked/failed');
    res.status(status).json({
      success: false,
      error: {
        code: err?.code || 'OFFER18_API_ERROR',
        message: err?.message || 'Unable to fetch offers from Offer18.',
      },
    });
  }
}

const importOffer18Schema = z.object({
  offer18OfferId: z.string().trim().min(1),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(5).max(2000),
  categoryId: z.string().refine((v) => Types.ObjectId.isValid(v), 'Valid categoryId is required'),
  rewardPoints: z.number().int().min(0).max(100000),
  status: z.enum(['DRAFT', 'PUBLISHED', 'PAUSED']).default('DRAFT'),
  trackingUrlTemplate: z.string().trim().url(),
  clickParamName: z.string().trim().min(1).max(50).default('aff_click_id'),
  expectedEvent: z.string().trim().max(80).optional(),
  advertiserPayout: z.number().optional(),
  advertiserCurrency: z.string().trim().max(10).default('INR'),
  isIncentivizedAuthorized: z.boolean().default(false),
  allowedCountries: z.array(z.string().trim().toUpperCase()).optional().default(['IN']),
  allowedDevices: z.array(z.string().trim().toUpperCase()).optional().default(['ANDROID', 'IOS', 'WEB']),
  dailyCap: z.number().int().min(0).optional().default(0),
  totalCap: z.number().int().min(0).optional().default(0),
  bannerUrl: z.string().trim().optional(),
  logoUrl: z.string().trim().optional(),
  instructions: z.array(z.string().trim()).optional(),
});

/**
 * POST /api/admin/offer18/import
 * Imports an Offer18 offer into the Adpayon Offer catalog with OFFER18_TRACKED mode.
 * Importing NEVER credits any user reward. Only incentivized-authorized offers can be published.
 */
export async function importOffer18Offer(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = importOffer18Schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { message: parsed.error.issues[0]?.message || 'Invalid Offer18 import payload' },
    });
    return;
  }

  const d = parsed.data;
  if (d.status === 'PUBLISHED' && !d.isIncentivizedAuthorized) {
    res.status(403).json({
      success: false,
      error: {
        code: 'INCENTIVIZED_NOT_AUTHORIZED',
        message: 'Only offers explicitly authorized for incentivized traffic may be published.',
      },
    });
    return;
  }

  try {
    const baseSlug = d.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 120);
    const slug = `${baseSlug}-o18-${d.offer18OfferId}-${Date.now().toString(36)}`;

    const offer = await Offer.create({
      title: d.title,
      slug,
      categoryId: new Types.ObjectId(d.categoryId),
      description: d.description,
      rewardPoints: d.rewardPoints,
      status: d.status,
      bannerUrl: d.bannerUrl,
      content: d.logoUrl ? { logoUrl: d.logoUrl } : {},
      instructions: d.instructions?.length
        ? d.instructions
        : [
            'Open the official partner link.',
            'Complete the verified action using accurate details.',
            'Rewards are credited only after authenticated Offer18 S2S conversion confirmation.',
          ],
      verificationMode: 'OFFER18_TRACKED',
      offer18: {
        offerId: d.offer18OfferId,
        trackingUrlTemplate: d.trackingUrlTemplate,
        clickParamName: d.clickParamName,
        expectedEvent: d.expectedEvent?.toLowerCase(),
        advertiserPayout: d.advertiserPayout,
        advertiserCurrency: d.advertiserCurrency,
        isIncentivizedAuthorized: d.isIncentivizedAuthorized,
        allowedCountries: d.allowedCountries,
        allowedDevices: d.allowedDevices,
        dailyCap: d.dailyCap,
        totalCap: d.totalCap,
        status: 'ACTIVE',
        importedAt: new Date().toISOString(),
      },
      completionConditions: {
        actionType: 'LINK_VISIT',
        targetUrl: d.trackingUrlTemplate,
        conditionDescription: 'Tracked automatically via Offer18 S2S postback.',
        requiresProof: false,
        completionCodeRequired: false,
      },
      createdBy: req.user!._id,
    });

    await AdminAuditLog.create({
      adminId: req.user!._id,
      action: 'OFFER18_IMPORTED',
      targetEntity: 'Offer',
      targetId: (offer as any)._id.toString(),
      details: {
        offer18OfferId: d.offer18OfferId,
        rewardPoints: d.rewardPoints,
        isIncentivizedAuthorized: d.isIncentivizedAuthorized,
      },
      ipAddress: req.ip || 'unknown',
    });

    res.status(201).json({ success: true, data: offer });
  } catch (err: any) {
    logger.error({ err }, 'Failed to import Offer18 offer');
    res.status(500).json({ success: false, error: { message: err.message || 'Failed to import Offer18 offer' } });
  }
}

/**
 * GET /api/admin/offer18/imported
 */
export async function listImportedOffer18Offers(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const offers = await Offer.find({ verificationMode: 'OFFER18_TRACKED' })
    .populate('categoryId', 'name slug')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.status(200).json({
    success: true,
    data: {
      offers: offers.map((o: any) => ({
        ...o,
        id: o._id.toString(),
      })),
    },
  });
}

/**
 * PUT /api/admin/offer18/offers/:id
 */
export async function updateImportedOffer18Offer(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { message: 'Invalid Offer ID' } });
    return;
  }

  const schema = z.object({
    status: z.enum(['DRAFT', 'PUBLISHED', 'PAUSED']).optional(),
    rewardPoints: z.number().int().min(0).max(100000).optional(),
    categoryId: z.string().refine((v) => Types.ObjectId.isValid(v), 'Invalid categoryId').optional(),
    isIncentivizedAuthorized: z.boolean().optional(),
    allowedCountries: z.array(z.string().trim().toUpperCase()).optional(),
    allowedDevices: z.array(z.string().trim().toUpperCase()).optional(),
    dailyCap: z.number().int().min(0).optional(),
    totalCap: z.number().int().min(0).optional(),
    expectedEvent: z.string().trim().max(80).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: { message: parsed.error.issues[0]?.message || 'Invalid payload' } });
    return;
  }

  const existing = await Offer.findOne({ _id: req.params.id, verificationMode: 'OFFER18_TRACKED' });
  if (!existing) {
    res.status(404).json({ success: false, error: { message: 'Offer18 offer not found' } });
    return;
  }

  const nextIncent =
    parsed.data.isIncentivizedAuthorized !== undefined
      ? parsed.data.isIncentivizedAuthorized
      : Boolean((existing.offer18 as any)?.isIncentivizedAuthorized);
  const nextStatus = parsed.data.status || existing.status;

  if (nextStatus === 'PUBLISHED' && !nextIncent) {
    res.status(403).json({
      success: false,
      error: {
        code: 'INCENTIVIZED_NOT_AUTHORIZED',
        message: 'Only incentivized-authorized offers may be published to customers.',
      },
    });
    return;
  }

  if (parsed.data.status) existing.status = parsed.data.status;
  if (parsed.data.rewardPoints !== undefined) existing.rewardPoints = parsed.data.rewardPoints;
  if (parsed.data.categoryId) existing.categoryId = new Types.ObjectId(parsed.data.categoryId);
  existing.offer18 = {
    ...(existing.offer18 || {}),
    ...(parsed.data.isIncentivizedAuthorized !== undefined
      ? { isIncentivizedAuthorized: parsed.data.isIncentivizedAuthorized }
      : {}),
    ...(parsed.data.allowedCountries ? { allowedCountries: parsed.data.allowedCountries } : {}),
    ...(parsed.data.allowedDevices ? { allowedDevices: parsed.data.allowedDevices } : {}),
    ...(parsed.data.dailyCap !== undefined ? { dailyCap: parsed.data.dailyCap } : {}),
    ...(parsed.data.totalCap !== undefined ? { totalCap: parsed.data.totalCap } : {}),
    ...(parsed.data.expectedEvent !== undefined ? { expectedEvent: parsed.data.expectedEvent.toLowerCase() } : {}),
  } as any;
  await existing.save();

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'OFFER18_OFFER_UPDATED',
    targetEntity: 'Offer',
    targetId: existing._id.toString(),
    details: parsed.data,
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({ success: true, data: { offer: existing } });
}

/**
 * GET /api/admin/offer18/conversions & GET /api/admin/offer18/reconciliation
 */
export async function getOffer18ConversionsAndReport(req: AuthenticatedRequest, res: Response): Promise<void> {
  const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : '';
  const filter: Record<string, unknown> = {};
  if (['CLICKED', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(statusFilter)) {
    filter.status = statusFilter;
  }

  const [clicks, agg] = await Promise.all([
    Offer18Click.find(filter)
      .populate('userId', 'name mobile referralCode')
      .populate('offerId', 'title rewardPoints')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
    Offer18Click.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalPayout: { $sum: { $ifNull: ['$advertiserPayout', 0] } },
          totalRewardCoins: { $sum: '$rewardCoins' },
        },
      },
    ]),
  ]);

  const byStatus: Record<string, { count: number; totalPayout: number; totalRewardCoins: number }> = {
    CLICKED: { count: 0, totalPayout: 0, totalRewardCoins: 0 },
    PENDING: { count: 0, totalPayout: 0, totalRewardCoins: 0 },
    APPROVED: { count: 0, totalPayout: 0, totalRewardCoins: 0 },
    REJECTED: { count: 0, totalPayout: 0, totalRewardCoins: 0 },
    CANCELLED: { count: 0, totalPayout: 0, totalRewardCoins: 0 },
  };
  for (const row of agg) {
    if (byStatus[row._id]) {
      byStatus[row._id] = {
        count: row.count,
        totalPayout: row.totalPayout,
        totalRewardCoins: row.totalRewardCoins,
      };
    }
  }

  res.status(200).json({
    success: true,
    data: {
      reconciliation: byStatus,
      conversions: clicks.map((c: any) => ({
        id: c._id.toString(),
        clickId: c.clickId,
        offer18OfferId: c.offer18OfferId,
        conversionId: c.conversionId || null,
        status: c.status,
        advertiserPayout: c.advertiserPayout ?? null,
        rewardCoins: c.rewardCoins,
        approvedAt: c.approvedAt || null,
        cancelledAt: c.cancelledAt || null,
        createdAt: c.createdAt,
        user: c.userId ? { id: c.userId._id?.toString(), name: c.userId.name, mobile: c.userId.mobile } : null,
        offer: c.offerId ? { id: c.offerId._id?.toString(), title: c.offerId.title } : null,
      })),
    },
  });
}

function buildOffer18TrackingUrl(template: string, paramName: string, clickId: string): string {
  let out = template
    .replace(/\{click_id\}/g, encodeURIComponent(clickId))
    .replace(/\{aff_click_id\}/g, encodeURIComponent(clickId))
    .replace(/\{tid\}/g, encodeURIComponent(clickId));
  if (out !== template) return out;
  const url = new URL(template);
  url.searchParams.set(paramName || 'aff_click_id', clickId);
  return url.toString();
}

/**
 * POST /api/offers/:id/offer18/click
 * Generates unique opaque clickId; enforces Offer18 enabled & incentivized-authorized rules.
 */
export async function createOffer18Click(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { message: 'Invalid offer ID.' } });
    return;
  }

  try {
    const cfg = await getEffectiveOffer18Settings();
    if (!cfg.enabled) {
      res.status(503).json({
        success: false,
        error: {
          code: 'OFFER18_DISABLED',
          message: 'Offer18 external affiliate integration is currently disabled.',
        },
      });
      return;
    }

    const offer = await Offer.findOne({
      _id: req.params.id,
      status: 'PUBLISHED',
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    });

    if (!offer) {
      res.status(404).json({ success: false, error: { message: 'This offer is no longer available.' } });
      return;
    }

    if (offer.verificationMode !== 'OFFER18_TRACKED') {
      res.status(409).json({
        success: false,
        error: { code: 'MODE_MISMATCH', message: 'This offer uses manual proof verification, not Offer18 tracking.' },
      });
      return;
    }

    if ((offer.offer18 as any)?.isIncentivizedAuthorized !== true) {
      res.status(403).json({
        success: false,
        error: {
          code: 'INCENTIVIZED_NOT_AUTHORIZED',
          message: 'Offer is not explicitly authorized for incentivized traffic.',
        },
      });
      return;
    }

    const totalCap = Number((offer.offer18 as any)?.totalCap || 0);
    if (totalCap > 0 && (offer.completionsCount || 0) >= totalCap) {
      res.status(409).json({
        success: false,
        error: { code: 'CAP_REACHED', message: 'Offer campaign completion cap has been reached.' },
      });
      return;
    }

    const dailyCap = Number((offer.offer18 as any)?.dailyCap || 0);
    if (dailyCap > 0) {
      const startOfDay = new Date();
      startOfDay.setUTCHours(0, 0, 0, 0);
      const todayApproved = await Offer18Click.countDocuments({
        offerId: offer._id,
        status: 'APPROVED',
        approvedAt: { $gte: startOfDay },
      });
      if (todayApproved >= dailyCap) {
        res.status(409).json({
          success: false,
          error: { code: 'DAILY_CAP_REACHED', message: 'Daily conversion limit reached for this offer.' },
        });
        return;
      }
    }

    const template = offer.offer18?.trackingUrlTemplate || offer.completionConditions?.targetUrl;
    if (!template || !/^https?:\/\//i.test(template)) {
      res.status(409).json({
        success: false,
        error: { code: 'TRACKING_URL_MISSING', message: 'Offer18 tracking URL is not configured on this offer.' },
      });
      return;
    }

    const existingApproved = await Offer18Click.findOne({
      offerId: offer._id,
      userId: req.user!._id,
      status: 'APPROVED',
    });
    if (existingApproved) {
      res.status(409).json({
        success: false,
        error: { code: 'ALREADY_COMPLETED', message: 'You have already earned the reward for this offer.' },
      });
      return;
    }

    const clickId = crypto.randomBytes(16).toString('hex');
    const clickParam = offer.offer18?.clickParamName || 'aff_click_id';
    const trackingUrl = buildOffer18TrackingUrl(template, clickParam, clickId);

    const click = await Offer18Click.create({
      clickId,
      userId: req.user!._id,
      offerId: offer._id,
      offer18OfferId: offer.offer18?.offerId || offer._id.toString(),
      trackingUrl,
      status: 'CLICKED',
      rewardCoins: offer.rewardPoints,
      ipAddress: req.ip,
      userAgent: req.get('user-agent') || '',
    });

    res.status(201).json({
      success: true,
      data: {
        clickId: click.clickId,
        trackingUrl: click.trackingUrl,
        status: click.status,
      },
    });
  } catch (err: any) {
    logger.error({ err }, 'Failed to create Offer18 click');
    res.status(500).json({ success: false, error: { message: 'Could not initialize tracking link.' } });
  }
}

/**
 * GET /api/offers/:id/offer18/status
 */
export async function getOffer18Status(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { message: 'Invalid offer ID.' } });
    return;
  }

  try {
    const latestClick = await Offer18Click.findOne({
      offerId: req.params.id,
      userId: req.user!._id,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      data: latestClick
        ? {
            clickId: latestClick.clickId,
            status: latestClick.status,
            rewardCoins: latestClick.rewardCoins,
            approvedAt: latestClick.approvedAt,
            cancelledAt: latestClick.cancelledAt,
            updatedAt: latestClick.updatedAt,
          }
        : null,
    });
  } catch {
    res.status(500).json({ success: false, error: { message: 'Failed to load Offer18 status.' } });
  }
}

function mapOffer18PostbackStatus(raw: string): Offer18ClickStatus {
  const s = raw.trim().toLowerCase();
  if (['1', 'approved', 'approve', 'converted', 'confirmed', 'success', 'completed'].includes(s)) {
    return 'APPROVED';
  }
  if (['0', 'pending', 'hold', 'in_review', 'queued'].includes(s)) {
    return 'PENDING';
  }
  if (['2', 'rejected', 'reject', 'declined', 'failed', 'fraud'].includes(s)) {
    return 'REJECTED';
  }
  if (['3', 'cancelled', 'canceled', 'reversed', 'reversal', 'chargeback', 'refunded'].includes(s)) {
    return 'CANCELLED';
  }
  return 'PENDING';
}

function verifySecretToken(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * GET & POST /api/webhooks/offer18/postback
 * Server-to-server postback verification & idempotent wallet ledger reconciliation.
 */
export async function handleOffer18Postback(req: Request, res: Response): Promise<void> {
  const cfg = await getEffectiveOffer18Settings();
  if (!cfg.enabled) {
    res.status(503).json({
      success: false,
      error: {
        code: 'OFFER18_DISABLED',
        message: 'Offer18 integration is disabled; conversions are not accepted.',
      },
    });
    return;
  }

  if (!cfg.postbackSecret) {
    res.status(503).json({
      success: false,
      error: {
        code: 'POSTBACK_SECRET_NOT_CONFIGURED',
        message: 'Offer18 postback secret is not configured on the server.',
      },
    });
    return;
  }

  const providedSecret = String(
    req.query.secret || req.query.token || req.headers['x-offer18-secret'] || req.body?.secret || ''
  );

  if (!providedSecret || !verifySecretToken(providedSecret, cfg.postbackSecret)) {
    res.status(403).json({
      success: false,
      error: { code: 'INVALID_POSTBACK_SECRET', message: 'Invalid or missing Offer18 postback secret.' },
    });
    return;
  }

  const clickId = String(
    req.query.aff_click_id ||
      req.query.click_id ||
      req.query.clickid ||
      req.query.tid ||
      req.query.sub1 ||
      req.body?.aff_click_id ||
      req.body?.click_id ||
      ''
  ).trim();

  if (!clickId) {
    res.status(400).json({
      success: false,
      error: { code: 'MISSING_CLICK_ID', message: 'click_id / aff_click_id is required.' },
    });
    return;
  }

  const rawStatus = String(
    req.query.status || req.query.conversion_status || req.body?.status || 'approved'
  );
  const mappedStatus = mapOffer18PostbackStatus(rawStatus);
  const conversionId = String(
    req.query.conversion_id || req.query.conv_id || req.body?.conversion_id || ''
  ).trim();
  const rawEvent = String(
    req.query.event || req.query.goal || req.query.action || req.body?.event || req.body?.goal || ''
  )
    .trim()
    .toLowerCase();
  const payoutRaw = Number(req.query.payout || req.body?.payout || 0);
  const currency = String(req.query.currency || req.body?.currency || 'INR');

  try {
    const result = await offer18Mutex.run(`offer18:${clickId}`, async () => {
      const session = await mongoose.startSession();
      try {
        let outcome: Record<string, any> = {};

        await session.withTransaction(async () => {
          const click = await Offer18Click.findOne({ clickId }).session(session);
          if (!click) {
            throw new Error('CLICK_NOT_FOUND');
          }

          click.postbackHistory.push({
            receivedAt: new Date(),
            rawStatus,
            mappedStatus,
            conversionId: conversionId || undefined,
            payout: Number.isFinite(payoutRaw) ? payoutRaw : undefined,
            currency,
            ipAddress: req.ip,
            payload: { ...req.query, ...(typeof req.body === 'object' ? req.body : {}) },
          });

          if (conversionId && !click.conversionId) {
            click.conversionId = conversionId;
          }
          if (Number.isFinite(payoutRaw) && payoutRaw > 0) {
            click.advertiserPayout = payoutRaw;
          }

          if (mappedStatus === 'APPROVED') {
            if (conversionId) {
              const dupConv = await Offer18Click.findOne({
                conversionId,
                status: 'APPROVED',
                _id: { $ne: click._id },
              }).session(session);
              if (dupConv) {
                await click.save({ session });
                outcome = {
                  status: click.status,
                  alreadyProcessed: true,
                  reason: 'DUPLICATE_CONVERSION_ID',
                  creditedCoins: 0,
                };
                return;
              }
            }

            const offerDoc = await Offer.findById(click.offerId).select('offer18 rewardPoints').lean();
            const isIncent = Boolean((offerDoc as any)?.offer18?.isIncentivizedAuthorized);
            if (!isIncent) {
              await click.save({ session });
              outcome = {
                status: click.status,
                ignored: true,
                reason: 'INCENTIVIZED_NOT_AUTHORIZED',
                creditedCoins: 0,
              };
              return;
            }

            const expectedEvent = (offerDoc as any)?.offer18?.expectedEvent?.trim()?.toLowerCase();
            if (expectedEvent && rawEvent !== expectedEvent) {
              await click.save({ session });
              outcome = {
                status: click.status,
                ignored: true,
                reason: 'EVENT_MISMATCH',
                expectedEvent,
                receivedEvent: rawEvent || null,
                creditedCoins: 0,
              };
              return;
            }

            const rewardKey = `offer18-reward-${click.offerId}-${click.userId}`;
            const alreadyCredited =
              click.status === 'APPROVED' ||
              Boolean(await WalletLedgerEntry.exists({ idempotencyKey: rewardKey }).session(session));

            if (alreadyCredited) {
              await click.save({ session });
              outcome = { status: click.status, alreadyProcessed: true, creditedCoins: 0 };
              return;
            }

            if (click.status === 'CANCELLED') {
              await click.save({ session });
              outcome = { status: 'CANCELLED', alreadyProcessed: true, creditedCoins: 0 };
              return;
            }

            const coins = click.rewardCoins;
            let ledgerEntryId: Types.ObjectId | undefined;
            if (coins > 0) {
              const [ledgerEntry] = await WalletLedgerEntry.create(
                [
                  {
                    userId: click.userId,
                    entryType: 'TASK_REWARD',
                    amountPaise: 0,
                    pointsEquivalent: coins,
                    status: 'CONFIRMED',
                    balanceBeforePaise: 0,
                    balanceAfterPaise: 0,
                    referenceEntity: 'Offer18Click',
                    referenceId: click._id,
                    idempotencyKey: rewardKey,
                    notes: `Offer18 approved conversion (+${coins} Points)`,
                    metadata: {
                      rewardPolicy: 'REDEEMABLE_V1',
                      unit: 'POINTS',
                      source: 'OFFER18',
                      clickId: click.clickId,
                      conversionId: conversionId || undefined,
                      points: coins,
                    },
                  },
                ],
                { session }
              );
              ledgerEntryId = ledgerEntry._id;
            }

            click.status = 'APPROVED';
            click.ledgerEntryId = ledgerEntryId;
            click.approvedAt = new Date();
            await click.save({ session });

            await Offer.updateOne({ _id: click.offerId }, { $inc: { completionsCount: 1 } }, { session });

            outcome = { status: 'APPROVED', alreadyProcessed: false, creditedCoins: coins };
            return;
          }

          if (mappedStatus === 'CANCELLED') {
            if (click.conversionId && conversionId && click.conversionId !== conversionId) {
              await click.save({ session });
              outcome = { status: click.status, ignored: true, reason: 'CONVERSION_ID_MISMATCH' };
              return;
            }
            if (click.status === 'APPROVED' && !click.reversalLedgerEntryId && click.rewardCoins > 0) {
              const reversalKey = `offer18-reversal-${click.clickId}-${click.conversionId || conversionId || 'default'}`;
              const alreadyReversed = Boolean(
                await WalletLedgerEntry.exists({ idempotencyKey: reversalKey }).session(session)
              );

              if (!alreadyReversed) {
                const coins = click.rewardCoins;
                const [revEntry] = await WalletLedgerEntry.create(
                  [
                    {
                      userId: click.userId,
                      entryType: 'ADMIN_ADJUSTMENT',
                      amountPaise: 0,
                      pointsEquivalent: -coins,
                      status: 'CONFIRMED',
                      balanceBeforePaise: 0,
                      balanceAfterPaise: 0,
                      referenceEntity: 'Offer18Click',
                      referenceId: click._id,
                      idempotencyKey: reversalKey,
                      notes: `Offer18 conversion reversed/cancelled (-${coins} Points)`,
                      metadata: {
                        rewardPolicy: 'REDEEMABLE_V1',
                        unit: 'POINTS',
                        source: 'OFFER18_REVERSAL',
                        clickId: click.clickId,
                        points: -coins,
                      },
                    },
                  ],
                  { session }
                );
                click.reversalLedgerEntryId = revEntry._id;
              }
            }

            click.status = 'CANCELLED';
            click.cancelledAt = new Date();
            await click.save({ session });
            outcome = { status: 'CANCELLED', reversed: Boolean(click.reversalLedgerEntryId) };
            return;
          }

          if (click.status !== 'APPROVED' && click.status !== 'CANCELLED') {
            click.status = mappedStatus;
          }
          await click.save({ session });
          outcome = { status: click.status, creditedCoins: 0 };
        });

        return outcome;
      } finally {
        await session.endSession();
      }
    });

    res.status(200).json({ success: true, data: result });
  } catch (err: any) {
    if (err.message === 'CLICK_NOT_FOUND') {
      res.status(404).json({ success: false, error: { code: 'CLICK_NOT_FOUND', message: 'Unknown click_id' } });
      return;
    }
    logger.error({ err, clickId }, 'Offer18 postback error');
    res.status(500).json({ success: false, error: { message: 'Failed to process Offer18 postback.' } });
  }
}
