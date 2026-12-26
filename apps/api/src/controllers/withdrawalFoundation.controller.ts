import crypto from 'node:crypto';
import mongoose, { ClientSession, Types } from 'mongoose';
import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  AdminAuditLog,
  PayoutBeneficiary,
  TaskCompletion,
  User,
  UserNotification,
  WalletLedgerEntry,
  WithdrawalRequest,
} from '../models';
import { ledgerBalance } from '../services/wallet/balance';
import { computeChargeMinor, getOrInitRedemptionPolicy } from './redemption.controller';
import { logger } from '../config/logger';

async function computeAuthoritativeCashAndPoints(userId: Types.ObjectId, session?: ClientSession) {
  const [ledgerEntries, completions] = await Promise.all([
    WalletLedgerEntry.find({ userId })
      .select('status entryType amountPaise pointsEquivalent metadata referenceEntity referenceId')
      .session(session || null)
      .lean(),
    TaskCompletion.find({ userId, status: 'VERIFIED' })
      .select('_id rewardPoints')
      .session(session || null)
      .lean(),
  ]);
  const balance = ledgerBalance(ledgerEntries);
  const recorded = new Set(
    ledgerEntries
      .filter((e) => e.referenceEntity === 'TaskCompletion' && e.referenceId)
      .map((e) => e.referenceId!.toString())
  );
  for (const c of completions) {
    if (!recorded.has(c._id.toString())) {
      balance.pointsBalance += c.rewardPoints;
    }
  }
  return balance;
}

function maskAccountNumber(raw: string): { masked: string; last4: string } {
  const clean = raw.replace(/\s+/g, '');
  const last4 = clean.slice(-4);
  return { masked: `••••${last4}`, last4 };
}

/**
 * GET /api/wallet/beneficiaries
 */
export async function listMyBeneficiaries(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const items = await PayoutBeneficiary.find({ userId: req.user!._id })
      .sort({ isDefault: -1, createdAt: -1 })
      .lean();
    res.status(200).json({
      success: true,
      data: {
        beneficiaries: items.map((b) => ({
          id: b._id.toString(),
          currency: b.currency,
          method: b.method,
          label: b.label,
          countryCode: b.countryCode,
          details: b.details,
          verificationStatus: b.verificationStatus,
          rejectionReason: b.rejectionReason || '',
          isDefault: b.isDefault,
          createdAt: b.createdAt,
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err?.message || 'Failed to load beneficiaries' } });
  }
}

const createBeneficiarySchema = z.object({
  currency: z.enum(['INR', 'USD']),
  method: z.enum(['UPI', 'INR_BANK', 'USD_INTERNATIONAL_BANK']),
  label: z.string().trim().min(2).max(100),
  countryCode: z.string().trim().toUpperCase().min(2).max(3).default('IN'),
  accountHolderName: z.string().trim().min(2).max(140),
  upiId: z.string().trim().max(120).optional(),
  accountNumber: z.string().trim().max(40).optional(),
  ifscCode: z.string().trim().toUpperCase().max(20).optional(),
  bankName: z.string().trim().max(140).optional(),
  swiftBic: z.string().trim().toUpperCase().max(20).optional(),
  ibanOrRouting: z.string().trim().max(60).optional(),
  bankCountry: z.string().trim().toUpperCase().max(3).optional(),
});

/**
 * POST /api/wallet/beneficiaries
 */
export async function createBeneficiary(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createBeneficiarySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid beneficiary details' },
    });
    return;
  }

  const d = parsed.data;
  if (d.currency === 'INR' && d.method === 'USD_INTERNATIONAL_BANK') {
    res.status(400).json({ success: false, error: { message: 'INR beneficiaries require UPI or INR_BANK method.' } });
    return;
  }
  if (d.currency === 'USD' && d.method !== 'USD_INTERNATIONAL_BANK') {
    res.status(400).json({ success: false, error: { message: 'USD beneficiaries require USD_INTERNATIONAL_BANK.' } });
    return;
  }
  if (d.method === 'UPI' && (!d.upiId || !/^[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}$/.test(d.upiId))) {
    res.status(400).json({ success: false, error: { message: 'Enter a valid UPI ID (example@bank).' } });
    return;
  }
  if (d.method === 'INR_BANK') {
    if (!d.accountNumber || d.accountNumber.replace(/\D/g, '').length < 8) {
      res.status(400).json({ success: false, error: { message: 'Valid bank account number is required.' } });
      return;
    }
    if (!d.ifscCode || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(d.ifscCode)) {
      res.status(400).json({ success: false, error: { message: 'Valid 11-character IFSC code is required.' } });
      return;
    }
  }
  if (d.method === 'USD_INTERNATIONAL_BANK') {
    if (!d.swiftBic || d.swiftBic.length < 8 || !d.ibanOrRouting || d.ibanOrRouting.length < 6) {
      res.status(400).json({
        success: false,
        error: { message: 'Valid SWIFT/BIC and IBAN or Routing Number are required for USD bank payout.' },
      });
      return;
    }
  }

  try {
    const policy = await getOrInitRedemptionPolicy();
    const allowedCountries = policy.supportedCountries || ['IN', 'US'];
    if (!allowedCountries.includes(d.countryCode)) {
      res.status(400).json({
        success: false,
        error: { code: 'UNSUPPORTED_COUNTRY', message: `Country ${d.countryCode} is not enabled for payouts.` },
      });
      return;
    }

    const acctMask = d.accountNumber ? maskAccountNumber(d.accountNumber) : { masked: '', last4: '' };
    const created = await PayoutBeneficiary.create({
      userId: req.user!._id,
      currency: d.currency,
      method: d.method,
      label: d.label,
      countryCode: d.countryCode,
      details: {
        accountHolderName: d.accountHolderName,
        upiId: d.upiId || undefined,
        accountNumberMasked: acctMask.masked || undefined,
        accountNumberLast4: acctMask.last4 || undefined,
        ifscCode: d.ifscCode || undefined,
        bankName: d.bankName || undefined,
        swiftBic: d.swiftBic || undefined,
        ibanOrRouting: d.ibanOrRouting ? `••••${d.ibanOrRouting.slice(-4)}` : undefined,
        bankCountry: d.bankCountry || d.countryCode,
      },
      verificationStatus: policy.beneficiaryVerificationRequired ? 'PENDING' : 'VERIFIED',
    });

    res.status(201).json({
      success: true,
      data: {
        beneficiary: {
          id: created._id.toString(),
          currency: created.currency,
          method: created.method,
          label: created.label,
          countryCode: created.countryCode,
          details: created.details,
          verificationStatus: created.verificationStatus,
          createdAt: created.createdAt,
        },
      },
      message: 'Beneficiary saved.',
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err?.message || 'Failed to save beneficiary' } });
  }
}

/**
 * DELETE /api/wallet/beneficiaries/:id
 */
export async function deleteBeneficiary(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { message: 'Invalid beneficiary ID' } });
    return;
  }
  const deleted = await PayoutBeneficiary.findOneAndDelete({
    _id: req.params.id,
    userId: req.user!._id,
  });
  if (!deleted) {
    res.status(404).json({ success: false, error: { message: 'Beneficiary not found' } });
    return;
  }
  res.status(200).json({ success: true, message: 'Beneficiary removed.' });
}

const withdrawRequestSchema = z.object({
  currency: z.enum(['INR', 'USD']),
  payoutMode: z.enum(['UPI', 'INR_BANK', 'USD_INTERNATIONAL_BANK']),
  amountMinor: z.number().int().min(1).max(1000000000),
  beneficiaryId: z.string().trim(),
  idempotencyKey: z.string().trim().min(8).max(120),
});

/**
 * POST /api/wallet/withdraw
 * Atomic, idempotent INR/USD withdrawal request foundation.
 * Fails closed when payouts are disabled or emergency switch is active.
 */
export async function submitWithdrawalFoundation(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = withdrawRequestSchema.safeParse(req.body);
  if (!parsed.success || !Types.ObjectId.isValid(parsed.data.beneficiaryId)) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: !parsed.success ? parsed.error.issues[0]?.message : 'Valid beneficiaryId required.',
      },
    });
    return;
  }

  const { currency, payoutMode, amountMinor, beneficiaryId, idempotencyKey } = parsed.data;
  const userId = req.user!._id;

  const policy = await getOrInitRedemptionPolicy();
  if (policy.emergencyDisabled) {
    res.status(409).json({
      success: false,
      error: { code: 'EMERGENCY_DISABLED', message: 'Withdrawals are paused under emergency admin lock.' },
    });
    return;
  }
  if (!policy.livePayoutsEnabled) {
    res.status(409).json({
      success: false,
      error: {
        code: 'REDEMPTION_COMING_SOON',
        message: 'Withdrawals remain disabled until authorized payout providers and compliance checks are completed.',
      },
    });
    return;
  }

  if (currency === 'INR' && !policy.inrEnabled) {
    res.status(409).json({ success: false, error: { code: 'INR_DISABLED', message: 'INR withdrawals are disabled.' } });
    return;
  }
  if (currency === 'USD' && (!policy.usdEnabled || !policy.paisePerUsd)) {
    res.status(409).json({ success: false, error: { code: 'USD_DISABLED', message: 'USD withdrawals are disabled or unconfigured.' } });
    return;
  }
  if (payoutMode === 'UPI' && (!policy.methods?.upi || currency !== 'INR')) {
    res.status(409).json({ success: false, error: { code: 'METHOD_DISABLED', message: 'UPI payout method is currently disabled.' } });
    return;
  }
  if (payoutMode === 'INR_BANK' && (!policy.methods?.inrBank || currency !== 'INR')) {
    res.status(409).json({ success: false, error: { code: 'METHOD_DISABLED', message: 'INR Bank payout method is currently disabled.' } });
    return;
  }
  if (payoutMode === 'USD_INTERNATIONAL_BANK' && (!policy.methods?.usdInternationalBank || currency !== 'USD')) {
    res.status(409).json({ success: false, error: { code: 'METHOD_DISABLED', message: 'USD international bank method is currently disabled.' } });
    return;
  }

  const limits = currency === 'INR' ? policy.inrLimits : policy.usdLimits;
  if (limits && (amountMinor < limits.minMinor || amountMinor > limits.maxMinor)) {
    res.status(400).json({
      success: false,
      error: {
        code: 'LIMIT_OUT_OF_RANGE',
        message: `Amount must be between ${limits.minMinor} and ${limits.maxMinor} minor units.`,
      },
    });
    return;
  }

  // Convert to authoritative integer paise for cash ledger reservation
  const amountPaise =
    currency === 'INR'
      ? amountMinor
      : Math.round((Number(BigInt(amountMinor) * BigInt(policy.paisePerUsd!)) / 100));

  if (!Number.isSafeInteger(amountPaise) || amountPaise < 1) {
    res.status(400).json({ success: false, error: { code: 'INVALID_AMOUNT', message: 'Invalid withdrawal conversion amount.' } });
    return;
  }

  const charges = computeChargeMinor(amountMinor, limits?.feePercentBps || 0, limits?.fixedFeeMinor || 0);
  const feePaise =
    currency === 'INR'
      ? charges.feeMinor
      : Math.round((Number(BigInt(charges.feeMinor) * BigInt(policy.paisePerUsd!)) / 100));
  const netAmountPaise = Math.max(0, amountPaise - feePaise);

  const session = await mongoose.startSession();
  try {
    let outcome: any = null;

    await session.withTransaction(async () => {
      // Idempotency check
      const existing = await WithdrawalRequest.findOne({ idempotencyKey }).session(session);
      if (existing) {
        outcome = { duplicate: true, withdrawal: existing };
        return;
      }

      const user = await User.findByIdAndUpdate(
        userId,
        { $inc: { walletMutationVersion: 1 } },
        { new: true, session }
      );
      if (!user || user.status !== 'ACTIVE') {
        throw new Error('ACCOUNT_NOT_ACTIVE');
      }

      if (policy.kycRequired !== false && user.metadata?.kycStatus !== 'VERIFIED') {
        throw new Error('KYC_REQUIRED');
      }

      const beneficiary = await PayoutBeneficiary.findOne({ _id: beneficiaryId, userId }).session(session);
      if (!beneficiary || beneficiary.currency !== currency || beneficiary.method !== payoutMode) {
        throw new Error('BENEFICIARY_MISMATCH');
      }
      if (policy.beneficiaryVerificationRequired !== false && beneficiary.verificationStatus !== 'VERIFIED') {
        throw new Error('BENEFICIARY_NOT_VERIFIED');
      }
      const allowedCountries = policy.supportedCountries || ['IN', 'US'];
      if (!allowedCountries.includes(beneficiary.countryCode)) {
        throw new Error('UNSUPPORTED_COUNTRY');
      }

      // Enforce daily & monthly limits per user & currency
      const now = Date.now();
      const dayAgo = new Date(now - 24 * 60 * 60 * 1000);
      const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);
      const recentRequests = await WithdrawalRequest.find({
        userId,
        currency,
        status: { $nin: ['REJECTED', 'FAILED', 'REVERSED'] },
        createdAt: { $gte: monthAgo },
      })
        .select('payoutMinor amountPaise createdAt')
        .session(session)
        .lean();

      const monthlyUsed = recentRequests.reduce((s, r) => s + (r.payoutMinor || r.amountPaise || 0), 0);
      const dailyUsed = recentRequests
        .filter((r) => new Date(r.createdAt).getTime() >= dayAgo.getTime())
        .reduce((s, r) => s + (r.payoutMinor || r.amountPaise || 0), 0);

      if (limits?.dailyLimitMinor && dailyUsed + amountMinor > limits.dailyLimitMinor) {
        throw new Error('DAILY_LIMIT_EXCEEDED');
      }
      if (limits?.monthlyLimitMinor && monthlyUsed + amountMinor > limits.monthlyLimitMinor) {
        throw new Error('MONTHLY_LIMIT_EXCEEDED');
      }

      // Authoritative balance check — NEVER converts promotional pointsBalance into cash
      const balance = await computeAuthoritativeCashAndPoints(userId, session);
      if (balance.availableBalancePaise < amountPaise) {
        throw new Error('INSUFFICIENT_CASH_BALANCE');
      }

      const refNumber = `WD-${currency}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      const [created] = await WithdrawalRequest.create(
        [
          {
            userId,
            referenceNumber: refNumber,
            beneficiaryId: beneficiary._id,
            countryCode: beneficiary.countryCode,
            amountPaise,
            feePaise,
            netAmountPaise,
            payoutMode,
            currency,
            payoutMinor: amountMinor,
            feeMinor: charges.feeMinor,
            netPayoutMinor: charges.netMinor,
            paisePerUsd: policy.paisePerUsd || undefined,
            policyVersion: policy.version || 1,
            beneficiaryDetails: beneficiary.details,
            status: 'REQUESTED',
            idempotencyKey,
          },
        ],
        { session }
      );

      await WalletLedgerEntry.create(
        [
          {
            userId,
            entryType: 'WITHDRAWAL_HOLD',
            amountPaise: -amountPaise,
            pointsEquivalent: 0,
            status: 'PENDING',
            balanceBeforePaise: balance.availableBalancePaise,
            balanceAfterPaise: balance.availableBalancePaise - amountPaise,
            referenceEntity: 'WithdrawalRequest',
            referenceId: created._id,
            idempotencyKey: `hold:${idempotencyKey}`,
            notes: `Reserved ${currency} withdrawal (${refNumber})`,
            metadata: { currency, payoutMode, payoutMinor: amountMinor, feeMinor: charges.feeMinor },
          },
        ],
        { session }
      );

      outcome = { duplicate: false, withdrawal: created };
    });

    const w = outcome.withdrawal;
    res.status(outcome.duplicate ? 200 : 201).json({
      success: true,
      data: {
        duplicate: outcome.duplicate,
        withdrawal: {
          id: w._id.toString(),
          referenceNumber: w.referenceNumber,
          currency: w.currency,
          payoutMode: w.payoutMode,
          payoutMinor: w.payoutMinor,
          feeMinor: w.feeMinor || 0,
          netPayoutMinor: w.netPayoutMinor ?? w.payoutMinor,
          status: w.status,
          createdAt: w.createdAt,
        },
      },
      message: outcome.duplicate ? 'Withdrawal already recorded.' : 'Withdrawal request submitted and reserved.',
    });
  } catch (err: any) {
    const code = err?.message || 'WITHDRAWAL_FAILED';
    const statusMap: Record<string, { http: number; msg: string }> = {
      KYC_REQUIRED: { http: 403, msg: 'KYC verification is required before initiating withdrawals.' },
      BENEFICIARY_MISMATCH: { http: 400, msg: 'Selected beneficiary does not match currency or payout method.' },
      BENEFICIARY_NOT_VERIFIED: { http: 403, msg: 'Selected beneficiary is awaiting Admin verification.' },
      UNSUPPORTED_COUNTRY: { http: 400, msg: 'Beneficiary country is not supported for payouts.' },
      DAILY_LIMIT_EXCEEDED: { http: 409, msg: 'Daily withdrawal limit reached for this currency.' },
      MONTHLY_LIMIT_EXCEEDED: { http: 409, msg: 'Monthly withdrawal limit reached for this currency.' },
      INSUFFICIENT_CASH_BALANCE: {
        http: 409,
        msg: 'Insufficient withdrawable cash balance. Promotional points are non-cash and cannot be withdrawn.',
      },
      ACCOUNT_NOT_ACTIVE: { http: 403, msg: 'Active account required.' },
    };
    const mapped = statusMap[code];
    if (mapped) {
      res.status(mapped.http).json({ success: false, error: { code, message: mapped.msg } });
      return;
    }
    logger.error({ err }, 'Withdrawal foundation request failed');
    res.status(500).json({ success: false, error: { code: 'WITHDRAWAL_FAILED', message: 'Withdrawal could not be processed.' } });
  } finally {
    await session.endSession();
  }
}

/**
 * GET /api/wallet/withdrawals
 */
export async function listMyWithdrawals(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const items = await WithdrawalRequest.find({ userId: req.user!._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.status(200).json({
      success: true,
      data: {
        withdrawals: items.map((w) => ({
          id: w._id.toString(),
          referenceNumber: w.referenceNumber || w._id.toString().slice(-8).toUpperCase(),
          currency: w.currency || 'INR',
          payoutMode: w.payoutMode,
          payoutMinor: w.payoutMinor ?? w.amountPaise,
          feeMinor: w.feeMinor ?? w.feePaise ?? 0,
          netPayoutMinor: w.netPayoutMinor ?? w.netAmountPaise ?? w.amountPaise,
          amountPaise: w.amountPaise,
          status: w.status,
          payoutReference: w.payoutReference || '',
          rejectionReason: w.rejectionReason || w.failureReason || w.adminReviewNotes || '',
          beneficiaryDetails: w.beneficiaryDetails,
          createdAt: w.createdAt,
          processedAt: w.processedAt || null,
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err?.message || 'Failed to load withdrawal history' } });
  }
}

/**
 * GET /api/admin/beneficiaries
 */
export async function adminListBeneficiaries(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const filter: any = {};
    if (req.query.status && req.query.status !== 'ALL') {
      filter.verificationStatus = req.query.status;
    }
    const items = await PayoutBeneficiary.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('userId', 'name mobile email')
      .lean();
    res.status(200).json({
      success: true,
      data: {
        beneficiaries: items.map((b) => ({
          id: b._id.toString(),
          user: b.userId,
          currency: b.currency,
          method: b.method,
          label: b.label,
          countryCode: b.countryCode,
          details: b.details,
          verificationStatus: b.verificationStatus,
          rejectionReason: b.rejectionReason || '',
          createdAt: b.createdAt,
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err?.message || 'Failed to list beneficiaries' } });
  }
}

/**
 * POST /api/admin/beneficiaries/:id/review
 */
export async function adminReviewBeneficiary(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = z
    .object({
      verificationStatus: z.enum(['VERIFIED', 'REJECTED']),
      rejectionReason: z.string().trim().max(400).optional(),
    })
    .safeParse(req.body);
  if (!Types.ObjectId.isValid(req.params.id) || !parsed.success) {
    res.status(400).json({ success: false, error: { message: 'Valid beneficiary ID and status required.' } });
    return;
  }

  const beneficiary = await PayoutBeneficiary.findByIdAndUpdate(
    req.params.id,
    {
      $set: {
        verificationStatus: parsed.data.verificationStatus,
        rejectionReason:
          parsed.data.verificationStatus === 'REJECTED' ? parsed.data.rejectionReason || 'Verification rejected' : '',
        verifiedBy: req.user!._id,
        verifiedAt: new Date(),
      },
    },
    { new: true }
  );
  if (!beneficiary) {
    res.status(404).json({ success: false, error: { message: 'Beneficiary not found.' } });
    return;
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: `BENEFICIARY_${parsed.data.verificationStatus}`,
    targetEntity: 'PayoutBeneficiary',
    targetId: beneficiary._id.toString(),
    details: parsed.data,
    ipAddress: req.ip || 'unknown',
  });

  await UserNotification.create({
    userId: beneficiary.userId,
    campaignId: new Types.ObjectId(),
    dedupeKey: `beneficiary-${beneficiary._id.toString()}-${Date.now()}`,
    type: 'WALLET_CREDIT',
    title: `Beneficiary ${parsed.data.verificationStatus === 'VERIFIED' ? 'Verified' : 'Rejected'}`,
    body:
      parsed.data.verificationStatus === 'VERIFIED'
        ? `Your ${beneficiary.currency} payout beneficiary "${beneficiary.label}" has been verified.`
        : `Beneficiary "${beneficiary.label}" was rejected: ${beneficiary.rejectionReason}`,
  }).catch(() => {});

  res.status(200).json({ success: true, data: { beneficiary } });
}

/**
 * GET /api/admin/withdrawals/reconciliation
 */
export async function adminGetWithdrawalReconciliation(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const [grouped, recentAuditLogs] = await Promise.all([
      WithdrawalRequest.aggregate([
        {
          $group: {
            _id: { currency: { $ifNull: ['$currency', 'INR'] }, status: '$status' },
            count: { $sum: 1 },
            grossMinor: { $sum: { $ifNull: ['$payoutMinor', '$amountPaise'] } },
            feeMinor: { $sum: { $ifNull: ['$feeMinor', '$feePaise'] } },
            netMinor: { $sum: { $ifNull: ['$netPayoutMinor', '$netAmountPaise'] } },
            amountPaise: { $sum: '$amountPaise' },
          },
        },
      ]),
      AdminAuditLog.find({
        action: {
          $in: [
            'REDEMPTION_POLICY_UPDATED',
            'WITHDRAWAL_EMERGENCY_DISABLE',
            'PAYOUT_APPROVED',
            'PAYOUT_PROCESSING',
            'PAYOUT_PAID',
            'PAYOUT_REJECTED',
            'PAYOUT_FAILED',
            'BENEFICIARY_VERIFIED',
            'BENEFICIARY_REJECTED',
          ],
        },
      })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
    ]);

    res.status(200).json({
      success: true,
      data: {
        summaryByCurrencyAndStatus: grouped,
        auditLogs: recentAuditLogs,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err?.message || 'Reconciliation query failed' } });
  }
}
