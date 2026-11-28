import crypto from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { Request, Response } from 'express';
import { z } from 'zod';
import { coinsToPaise } from '@adpayon/shared';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { Offer, WalletLedgerEntry, AdminAuditLog } from '../models';
import { Offer18Click, Offer18ClickStatus } from '../models/Offer18Click';
import { KeyedMutex } from '../utils/keyedMutex';

const offer18Mutex = new KeyedMutex();

function isNetworkMode(): boolean {
  return env.OFFER18_ACCOUNT_TYPE === 'NETWORK' || (Boolean(env.OFFER18_SECRET_KEY) && !env.OFFER18_AFFILIATE_ID);
}

function isOffer18Configured(): boolean {
  if (isNetworkMode()) {
    return Boolean(env.OFFER18_API_KEY && env.OFFER18_SECRET_KEY && env.OFFER18_MID);
  }
  return Boolean(env.OFFER18_API_KEY && env.OFFER18_AFFILIATE_ID && env.OFFER18_MID);
}

/**
 * GET /api/admin/offer18/offers
 * Fetches authorized offers from Offer18 Network or Affiliate API using backend credentials.
 */
export async function fetchOffer18Offers(_req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!isOffer18Configured()) {
    res.status(409).json({
      success: false,
      error: {
        code: 'OFFER18_NOT_CONFIGURED',
        message: isNetworkMode()
          ? 'Offer18 Network API credentials (OFFER18_MID, OFFER18_API_KEY, OFFER18_SECRET_KEY) are not configured in backend environment.'
          : 'Offer18 Affiliate API credentials (OFFER18_MID, OFFER18_AFFILIATE_ID, OFFER18_API_KEY) are not configured in backend environment.',
      },
    });
    return;
  }

  try {
    const url = new URL(env.OFFER18_API_URL || 'https://api.offer18.com/api/m/offers');
    url.searchParams.set('mid', env.OFFER18_MID!);
    if (isNetworkMode()) {
      url.searchParams.set('api-key', env.OFFER18_API_KEY!);
      url.searchParams.set('secret-key', env.OFFER18_SECRET_KEY!);
      url.searchParams.set('action', 'list');
    } else {
      url.searchParams.set('aid', env.OFFER18_AFFILIATE_ID!);
      url.searchParams.set('key', env.OFFER18_API_KEY!);
    }

    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    const payload: any = await response.json().catch(() => ({}));
    if (!response.ok) {
      const msg = payload?.message || payload?.error || `Offer18 API responded with status ${response.status}`;
      res.status(502).json({
        success: false,
        error: { code: 'OFFER18_API_ERROR', httpStatus: response.status, message: String(msg) },
      });
      return;
    }

    // Offer18 sometimes returns HTTP 200 with { response: "401", error: "..." }
    if (payload?.response && Number(payload.response) >= 400) {
      res.status(502).json({
        success: false,
        error: {
          code: 'OFFER18_AUTH_OR_API_ERROR',
          httpStatus: Number(payload.response),
          message: String(payload.error || payload.message || 'Offer18 API error'),
        },
      });
      return;
    }

    const rawOffers: any[] = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload?.offers)
        ? payload.offers
        : payload?.data && typeof payload.data === 'object'
          ? Object.values(payload.data)
          : [];

    const normalized = rawOffers.map((item: any) => ({
      offerId: String(item.offerid || item.offer_id || item.id || ''),
      name: String(item.name || item.title || 'Untitled Offer18 Offer'),
      description: String(item.description || item.kpi || ''),
      trackingUrl: String(item.click_url || item.tracking_url || item.url || ''),
      previewUrl: String(item.preview_url || ''),
      logoUrl: String(item.logo || item.icon || ''),
      payout: Number(item.payout || item.price || 0),
      currency: String(item.currency || 'INR'),
      status: String(item.status || 'active'),
    }));

    res.json({ success: true, data: normalized, meta: { httpStatus: response.status, count: normalized.length } });
  } catch (err: any) {
    logger.error({ message: err?.message }, 'Failed to fetch Offer18 offers');
    res.status(502).json({
      success: false,
      error: { code: 'OFFER18_API_ERROR', message: err.message || 'Unable to fetch offers from Offer18.' },
    });
  }
}

const importOffer18Schema = z.object({
  offer18OfferId: z.string().trim().min(1),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(5).max(2000),
  categoryId: z.string().refine((v) => Types.ObjectId.isValid(v), 'Valid categoryId is required'),
  rewardPoints: z.number().int().min(1),
  status: z.enum(['DRAFT', 'PUBLISHED', 'PAUSED']).default('DRAFT'),
  trackingUrlTemplate: z.string().trim().url(),
  clickParamName: z.string().trim().min(1).max(50).default('aff_click_id'),
  advertiserPayout: z.number().optional(),
  advertiserCurrency: z.string().trim().max(10).default('INR'),
  bannerUrl: z.string().trim().optional(),
  logoUrl: z.string().trim().optional(),
  instructions: z.array(z.string().trim()).optional(),
});

/**
 * POST /api/admin/offer18/import
 * Imports an Offer18 offer into the Adpayon Offer catalog with OFFER18_TRACKED mode.
 * Importing NEVER credits any user reward.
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

  try {
    const d = parsed.data;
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
            'Offer शुरू करें पर क्लिक करके पार्टनर पेज खोलें।',
            'निर्धारित प्रक्रिया पूरी करें।',
            'पार्टनर द्वारा कन्वर्जन अप्रूव होने पर Coins ऑटोमैटिक वॉलेट में जुड़ जाएंगे।',
          ],
      verificationMode: 'OFFER18_TRACKED',
      offer18: {
        offerId: d.offer18OfferId,
        trackingUrlTemplate: d.trackingUrlTemplate,
        clickParamName: d.clickParamName,
        advertiserPayout: d.advertiserPayout,
        advertiserCurrency: d.advertiserCurrency,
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
      details: { offer18OfferId: d.offer18OfferId, rewardPoints: d.rewardPoints },
      ipAddress: req.ip || 'unknown',
    });

    res.status(201).json({ success: true, data: offer });
  } catch (err: any) {
    logger.error({ err }, 'Failed to import Offer18 offer');
    res.status(500).json({ success: false, error: { message: err.message || 'Failed to import Offer18 offer' } });
  }
}

function buildOffer18TrackingUrl(template: string, paramName: string, clickId: string): string {
  if (template.includes('{click_id}')) {
    return template.replace(/\{click_id\}/g, encodeURIComponent(clickId));
  }
  if (template.includes('{aff_click_id}')) {
    return template.replace(/\{aff_click_id\}/g, encodeURIComponent(clickId));
  }
  const url = new URL(template);
  url.searchParams.set(paramName || 'aff_click_id', clickId);
  return url.toString();
}

/**
 * POST /api/offers/:id/offer18/click
 * Generates a unique opaque clickId, saves the user+offer attempt mapping,
 * and returns the Offer18 tracking URL. Clicking NEVER grants a reward.
 */
export async function createOffer18Click(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { message: 'Invalid offer ID.' } });
    return;
  }

  try {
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
 * Returns the authenticated user's latest Offer18 attempt status for an offer.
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
  } catch (err: any) {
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
 * Authentic S2S Postback receiver for Offer18 conversions.
 * Enforces secret validation, concurrency lock, idempotent once-only credit,
 * pending/rejected no-credit, and cancellation/reversal ledger compensation.
 */
export async function handleOffer18Postback(req: Request, res: Response): Promise<void> {
  if (!env.OFFER18_POSTBACK_SECRET) {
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
    req.query.secret ||
      req.query.token ||
      req.headers['x-offer18-secret'] ||
      req.body?.secret ||
      ''
  );

  if (!providedSecret || !verifySecretToken(providedSecret, env.OFFER18_POSTBACK_SECRET)) {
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
    req.query.conversion_id || req.query.tid || req.body?.conversion_id || ''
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
            const offerDoc = await Offer.findById(click.offerId).select('offer18.expectedEvent').lean();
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

            click.status = 'APPROVED';
            click.ledgerEntryId = ledgerEntry._id;
            click.approvedAt = new Date();
            await click.save({ session });

            await Offer.updateOne(
              { _id: click.offerId },
              { $inc: { completionsCount: 1 } },
              { session }
            );

            outcome = { status: 'APPROVED', alreadyProcessed: false, creditedCoins: coins };
            return;
          }

          if (mappedStatus === 'CANCELLED') {
            // Bind credit and reversal to the same conversionId/event when both are present
            if (click.conversionId && conversionId && click.conversionId !== conversionId) {
              await click.save({ session });
              outcome = { status: click.status, ignored: true, reason: 'CONVERSION_ID_MISMATCH' };
              return;
            }
            if (click.status === 'APPROVED' && !click.reversalLedgerEntryId) {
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

          // PENDING or REJECTED — never credit reward, do not downgrade an already APPROVED/CANCELLED click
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
