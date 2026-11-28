import { Response } from 'express';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { Offer, WalletLedgerEntry, User, AdminAuditLog } from '../models';
import { OfferSubmission } from '../models/OfferSubmission';
import { pointsToPaise, coinsToPaise, DEFAULT_COMMISSION_CONFIG } from '@adpayon/shared';
import { getProofFromGridFS, deleteProofFromGridFS } from '../services/storage/proofStorage';
import { logger } from '../config/logger';

export const submissionSchema = z.object({
  notes: z.string().trim().max(2000).optional().default(''),
  proofFileId: z.string().optional(),
  proofUrl: z.string().trim().max(500).optional(),
  proofFiles: z
    .array(
      z.object({
        fileId: z.string().trim().min(1),
        url: z.string().trim().max(500).optional(),
      })
    )
    .max(3)
    .optional(),
  completionCode: z.string().trim().max(200).optional(),
});

export async function submitOffer(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = submissionSchema.safeParse(req.body);
  if (!Types.ObjectId.isValid(req.params.id) || !parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Enter valid completion details.' },
    });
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

    if (offer.verificationMode === 'OFFER18_TRACKED') {
      res.status(409).json({
        success: false,
        error: {
          code: 'OFFER18_MODE_ONLY',
          message: 'This offer is verified automatically via Offer18 tracking. Manual screenshot submission is not allowed.',
        },
      });
      return;
    }

    // Collect 1-3 proof file IDs (supports proofFiles[] and legacy proofFileId/proofUrl)
    const rawFileIds: string[] = [];
    if (Array.isArray(parsed.data.proofFiles)) {
      for (const f of parsed.data.proofFiles) {
        if (f.fileId && !rawFileIds.includes(f.fileId)) rawFileIds.push(f.fileId);
      }
    }
    if (parsed.data.proofFileId && !rawFileIds.includes(parsed.data.proofFileId)) {
      rawFileIds.push(parsed.data.proofFileId);
    } else if (
      rawFileIds.length === 0 &&
      parsed.data.proofUrl &&
      parsed.data.proofUrl.startsWith('/api/uploads/proof/')
    ) {
      const extractedId = parsed.data.proofUrl.replace('/api/uploads/proof/', '').trim();
      if (extractedId) rawFileIds.push(extractedId);
    }

    if (rawFileIds.length === 0 || rawFileIds.length > 3) {
      res.status(400).json({
        success: false,
        error: { code: 'PROOF_REQUIRED', message: 'Please attach 1 to 3 valid screenshot proofs.' },
      });
      return;
    }

    const validatedProofFiles: Array<{ fileId: string; url: string }> = [];
    for (const fid of rawFileIds) {
      const proof = await getProofFromGridFS(fid);
      if (!proof || proof.metadata?.userId !== req.user!._id.toString()) {
        res.status(400).json({
          success: false,
          error: { code: 'INVALID_PROOF', message: 'Uploaded screenshot proof not found or unauthorized.' },
        });
        return;
      }
      validatedProofFiles.push({ fileId: fid, url: `/api/uploads/proof/${fid}` });
    }

    const proofFileId = validatedProofFiles[0].fileId;
    const proofUrl = validatedProofFiles[0].url;

    if (offer.completionConditions.completionCodeRequired && !parsed.data.completionCode) {
      res.status(400).json({
        success: false,
        error: { code: 'CODE_REQUIRED', message: 'A partner reference code is required.' },
      });
      return;
    }

    const legacyCredit = await WalletLedgerEntry.exists({
      idempotencyKey: `offer-reward-${offer._id}-${req.user!._id}`,
    });
    if (legacyCredit) {
      res.status(409).json({
        success: false,
        error: { message: 'This account has already received this offer reward.' },
      });
      return;
    }

    const submissionData = {
      notes: parsed.data.notes || '',
      proofFileId,
      proofUrl,
      proofFiles: validatedProofFiles,
      proofCleanupStatus: 'NONE' as const,
      completionCode: parsed.data.completionCode,
    };

    const prevRejected = await OfferSubmission.findOne({
      offerId: offer._id,
      userId: req.user!._id,
      status: 'REJECTED',
    })
      .select('proofFileId proofFiles')
      .lean();

    // Rejected submissions can be corrected and resubmitted; pending/approved cannot be overwritten.
    let submission = await OfferSubmission.findOneAndUpdate(
      { offerId: offer._id, userId: req.user!._id, status: 'REJECTED' },
      {
        $set: {
          ...submissionData,
          status: 'PENDING',
          reviewNotes: '',
          rewardPoints: offer.rewardPoints,
        },
        $unset: { reviewedAt: 1, reviewedBy: 1, proofDeletedAt: 1, proofCleanupError: 1 },
      },
      { returnDocument: 'after' }
    );

    if (submission && prevRejected) {
      const newSet = new Set(validatedProofFiles.map((f) => f.fileId));
      const oldIds = new Set<string>();
      if (prevRejected.proofFileId) oldIds.add(prevRejected.proofFileId);
      if (Array.isArray((prevRejected as any).proofFiles)) {
        for (const f of (prevRejected as any).proofFiles) {
          if (f?.fileId) oldIds.add(f.fileId);
        }
      }
      for (const oldId of oldIds) {
        if (!newSet.has(oldId)) {
          await deleteProofFromGridFS(oldId).catch(() => {});
        }
      }
    }

    if (!submission) {
      submission = await OfferSubmission.create({
        ...submissionData,
        offerId: offer._id,
        userId: req.user!._id,
        rewardPoints: offer.rewardPoints,
      });
    }

    res.status(201).json({
      success: true,
      data: { id: submission._id, status: submission.status },
      message: 'Submitted for review. No points have been credited yet.',
    });
  } catch (err: any) {
    if (err.code === 11000) {
      res.status(409).json({
        success: false,
        error: { message: 'This offer already has a pending or approved submission.' },
      });
      return;
    }
    logger.error({ err }, 'Offer submission failed');
    res.status(500).json({
      success: false,
      error: { message: 'Submission could not be saved. Please retry.' },
    });
  }
}

export async function listOfferSubmissions(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
    const filter: { status?: 'PENDING' | 'APPROVED' | 'REJECTED' } = ['PENDING', 'APPROVED', 'REJECTED'].includes(
      String(req.query.status)
    )
      ? { status: String(req.query.status) as 'PENDING' | 'APPROVED' | 'REJECTED' }
      : {};

    const [items, total] = await Promise.all([
      OfferSubmission.find(filter)
        .populate('offerId', 'title description')
        .populate('userId', 'name referralCode mobile')
        .sort({ createdAt: -1 })
        .skip((page - 1) * 30)
        .limit(30)
        .lean(),
      OfferSubmission.countDocuments(filter),
    ]);

    const formatted = items.map((s) => ({
      _id: s._id.toString(),
      offerId: s.offerId,
      userId: s.userId,
      status: s.status,
      rewardPoints: s.rewardPoints,
      usdValue: Number((s.rewardPoints * 0.001).toFixed(3)),
      notes: s.notes,
      proofFileId: s.proofFileId,
      proofUrl: s.proofUrl,
      proofFiles: (s as any).proofFiles || [],
      proofCleanupStatus: (s as any).proofCleanupStatus || 'NONE',
      proofDeletedAt: (s as any).proofDeletedAt,
      completionCode: s.completionCode,
      reviewNotes: s.reviewNotes,
      createdAt: (s as any).createdAt,
    }));

    res.json({
      success: true,
      data: {
        items: formatted,
        pagination: { page, total, totalPages: Math.max(1, Math.ceil(total / 30)) },
      },
    });
  } catch {
    res.status(500).json({ success: false, error: { message: 'Unable to load submissions.' } });
  }
}

export async function reviewOfferSubmission(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = z
    .object({
      status: z.enum(['APPROVED', 'REJECTED']),
      reviewNotes: z.string().trim().min(5).max(2000),
    })
    .safeParse(req.body);

  if (!parsed.success || !Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({
      success: false,
      error: { message: 'A valid decision and verification notes (min 5 characters) are required.' },
    });
    return;
  }

  const session = await mongoose.startSession();
  let fileIdsToCleanup: string[] = [];
  let reviewedSubId: string | null = null;
  try {
    await session.withTransaction(async () => {
      const sub = await OfferSubmission.findOne({ _id: req.params.id, status: 'PENDING' }).session(session);
      if (!sub) throw new Error('ALREADY_REVIEWED');
      reviewedSubId = sub._id.toString();

      if (parsed.data.status === 'APPROVED') {
        const collected = new Set<string>();
        if (sub.proofFileId) collected.add(sub.proofFileId);
        if (Array.isArray((sub as any).proofFiles)) {
          for (const f of (sub as any).proofFiles) {
            if (f?.fileId) collected.add(f.fileId);
          }
        }
        fileIdsToCleanup = Array.from(collected);
      }

      const user = await User.findOneAndUpdate(
        { _id: sub.userId, status: 'ACTIVE' },
        { $inc: { walletMutationVersion: 1 } },
        { session, new: true }
      );
      if (!user) throw new Error('ACCOUNT_UNAVAILABLE');

      if (parsed.data.status === 'APPROVED') {
        const offer = await Offer.findById(sub.offerId).session(session);
        if (!offer) throw new Error('OFFER_UNAVAILABLE');

        const idempotencyKey = `offer-reward-${offer._id}-${user._id}`;

        await WalletLedgerEntry.create(
          [
            {
              userId: user._id,
              entryType: 'TASK_REWARD',
              amountPaise: 0,
              pointsEquivalent: sub.rewardPoints,
              status: 'CONFIRMED',
              referenceEntity: 'Offer',
              referenceId: offer._id,
              idempotencyKey,
              notes: `Verified offer reward: ${offer.title} (+${sub.rewardPoints} Points)`,
              metadata: {
                rewardPolicy: 'REDEEMABLE_V1',
                unit: 'POINTS',
                points: sub.rewardPoints,
                submissionId: sub._id.toString(),
                reviewedBy: req.user!._id.toString(),
              },
            },
          ],
          { session }
        );

        // Preserve referral commission rules: only verified conversions generate commissions.
        const ancestors = [...(user.ancestors || [])].reverse();
        for (let level = 1; level <= Math.min(8, ancestors.length); level++) {
          const slab = DEFAULT_COMMISSION_CONFIG.levelIncome.slabs.find((s) => s.level === level);
          if (!slab) continue;
          const commissionPoints = Math.floor((sub.rewardPoints * slab.percentage) / 100);
          if (commissionPoints <= 0) continue;

          await WalletLedgerEntry.create(
            [
              {
                userId: ancestors[level - 1],
                entryType: 'REFERRAL_COMMISSION',
                amountPaise: 0,
                pointsEquivalent: commissionPoints,
                status: 'CONFIRMED',
                referenceEntity: 'Offer',
                referenceId: offer._id,
                idempotencyKey: `ref-comm-Offer-${offer._id}-src-${user._id}-anc-${ancestors[level - 1]}-lvl-${level}`,
                notes: `Level ${level} verified offer commission (+${commissionPoints} Points)`,
                metadata: {
                  sourceUserId: user._id.toString(),
                  level,
                  percentage: slab.percentage,
                  rewardPolicy: 'REDEEMABLE_V1',
                  unit: 'POINTS',
                  points: commissionPoints,
                },
              },
            ],
            { session }
          );
        }

        await Offer.updateOne({ _id: offer._id }, { $inc: { completionsCount: 1 } }, { session });
      }

      sub.status = parsed.data.status;
      sub.reviewNotes = parsed.data.reviewNotes;
      sub.reviewedBy = req.user!._id;
      sub.reviewedAt = new Date();
      if (parsed.data.status === 'APPROVED' && fileIdsToCleanup.length > 0) {
        (sub as any).proofCleanupStatus = 'PENDING';
      }
      await sub.save({ session });

      await AdminAuditLog.create(
        [
          {
            adminId: req.user!._id,
            action: 'OFFER_SUBMISSION_REVIEW',
            targetEntity: 'OfferSubmission',
            targetId: sub._id.toString(),
            details: parsed.data,
            ipAddress: req.ip || 'unknown',
          },
        ],
        { session }
      );
    });

    // ONLY AFTER approval + ledger credit commit: delete proof images from GridFS
    if (parsed.data.status === 'APPROVED' && reviewedSubId && fileIdsToCleanup.length > 0) {
      await executeProofCleanup(reviewedSubId, fileIdsToCleanup);
    }

    res.json({
      success: true,
      message:
        parsed.data.status === 'APPROVED'
          ? 'Verified reward credited once.'
          : 'Submission rejected; no reward credited.',
    });
  } catch (err: any) {
    logger.error({ err }, 'Offer review failed');
    res.status(err.message === 'ALREADY_REVIEWED' || err.code === 11000 ? 409 : 500).json({
      success: false,
      error: {
        message:
          err.message === 'ALREADY_REVIEWED'
            ? 'This submission is no longer pending.'
            : 'Review was not committed. Refresh and retry.',
      },
    });
  } finally {
    await session.endSession();
  }
}

export async function getOfferActivity(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { message: 'Invalid offer ID.' } });
    return;
  }
  try {
    const userId = req.user!._id;
    const [submission, credits] = await Promise.all([
      OfferSubmission.findOne({ offerId: req.params.id, userId }).lean(),
      WalletLedgerEntry.find({
        userId,
        referenceEntity: 'Offer',
        referenceId: req.params.id,
        entryType: 'TASK_REWARD',
        status: 'CONFIRMED',
      }).lean(),
    ]);

    const totalEarnedPoints = credits
      .filter((e) => e.metadata?.rewardPolicy === 'REDEEMABLE_V1')
      .reduce((sum, e) => sum + (e.pointsEquivalent || 0), 0);

    res.json({
      success: true,
      data: {
        personalStats: {
          earningsPaise: credits
            .filter((e) => e.metadata?.rewardPolicy === 'REDEEMABLE_V1')
            .reduce((sum, e) => sum + e.amountPaise, 0),
          earningsPoints: totalEarnedPoints,
          earningsUsd: Number((totalEarnedPoints * 0.001).toFixed(3)),
          totalLeads: submission ? 1 : 0,
          totalSales: submission?.status === 'APPROVED' ? 1 : 0,
        },
        submission: submission
          ? {
              id: submission._id.toString(),
              status: submission.status,
              reviewNotes: submission.reviewNotes,
              proofUrl: submission.proofUrl,
              notes: submission.notes,
              completionCode: submission.completionCode,
            }
          : credits.length
          ? { id: '', status: 'LEGACY_CREDITED' }
          : null,
      },
    });
  } catch {
    res.status(500).json({ success: false, error: { message: 'Unable to load your offer activity.' } });
  }
}

export async function executeProofCleanup(submissionId: string, fileIds: string[]): Promise<{ ok: boolean; error?: string }> {
  try {
    for (const fid of fileIds) {
      await deleteProofFromGridFS(fid);
    }
    await OfferSubmission.updateOne(
      { _id: submissionId, status: 'APPROVED' },
      {
        $set: {
          proofCleanupStatus: 'DONE',
          proofDeletedAt: new Date(),
          proofCleanupError: '',
        },
        $unset: { proofFileId: 1, proofUrl: 1, proofFiles: 1 },
      }
    );
    return { ok: true };
  } catch (err: any) {
    const msg = String(err?.message || 'GridFS delete failed').slice(0, 450);
    await OfferSubmission.updateOne(
      { _id: submissionId, status: 'APPROVED' },
      {
        $set: {
          proofCleanupStatus: 'FAILED',
          proofCleanupError: msg,
        },
      }
    ).catch(() => {});
    logger.warn({ submissionId, err: msg }, 'Post-approval proof cleanup failed; marked retryable');
    return { ok: false, error: msg };
  }
}

export async function retryOfferProofCleanup(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { message: 'Invalid submission ID.' } });
    return;
  }
  const sub = await OfferSubmission.findOne({ _id: req.params.id, status: 'APPROVED' }).lean();
  if (!sub) {
    res.status(404).json({ success: false, error: { message: 'Approved submission not found.' } });
    return;
  }
  const collected = new Set<string>();
  if (sub.proofFileId) collected.add(sub.proofFileId);
  if (Array.isArray((sub as any).proofFiles)) {
    for (const f of (sub as any).proofFiles) {
      if (f?.fileId) collected.add(f.fileId);
    }
  }
  const result = await executeProofCleanup(sub._id.toString(), Array.from(collected));
  res.status(result.ok ? 200 : 500).json({ success: result.ok, data: result });
}
