import { Response } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { RedemptionPolicy } from '../models/RedemptionPolicy';
import { AdminAuditLog } from '../models';
import { convertRedemption, signQuote, Quote } from '../services/wallet/redemptionQuote';

export function computeChargeMinor(
  grossMinor: number,
  feePercentBps: number = 0,
  fixedFeeMinor: number = 0
): { feeMinor: number; netMinor: number } {
  const safeGross = Math.max(0, Math.trunc(grossMinor));
  const pctFee = Math.round((safeGross * Math.max(0, feePercentBps)) / 10000);
  const feeMinor = Math.min(safeGross, pctFee + Math.max(0, Math.trunc(fixedFeeMinor)));
  return { feeMinor, netMinor: Math.max(0, safeGross - feeMinor) };
}

export async function getOrInitRedemptionPolicy() {
  let p = await RedemptionPolicy.findOne({ key: 'wallet' });
  if (!p) {
    p = await RedemptionPolicy.create({ key: 'wallet' });
  }
  return p;
}

export async function getRedemptionOptions(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const p = await getOrInitRedemptionPolicy();
    const kycStatus = req.user?.metadata?.kycStatus || 'NOT_SUBMITTED';
    const inrLimits = p.inrLimits || {
      minMinor: 10000,
      maxMinor: 1000000,
      dailyLimitMinor: 2500000,
      monthlyLimitMinor: 20000000,
      feePercentBps: 0,
      fixedFeeMinor: 0,
    };
    const usdLimits = p.usdLimits || {
      minMinor: 1000,
      maxMinor: 50000,
      dailyLimitMinor: 100000,
      monthlyLimitMinor: 500000,
      feePercentBps: 0,
      fixedFeeMinor: 0,
    };

    res.json({
      success: true,
      data: {
        livePayoutsEnabled: Boolean(p.livePayoutsEnabled),
        emergencyDisabled: Boolean(p.emergencyDisabled),
        inrEnabled: Boolean(p.inrEnabled),
        usdEnabled: Boolean(p.usdEnabled),
        methods: {
          upi: Boolean(p.methods?.upi),
          inrBank: Boolean(p.methods?.inrBank),
          usdInternationalBank: Boolean(p.methods?.usdInternationalBank),
        },
        supportedCountries: Array.isArray(p.supportedCountries) && p.supportedCountries.length > 0 ? p.supportedCountries : ['IN', 'US'],
        kycRequired: p.kycRequired !== false,
        beneficiaryVerificationRequired: p.beneficiaryVerificationRequired !== false,
        kycStatus,
        inrLimits,
        usdLimits,
        pointsPerRupee: 100,
        coinsPerRupee: 100,
        minWithdrawalCoins: inrLimits.minMinor,
        minWithdrawalPaise: inrLimits.minMinor,
        paisePerUsd: p.paisePerUsd || null,
        usdInstructions: p.usdInstructions || '',
        payoutProviderStatus: p.payoutProviderStatus || 'DISABLED_PENDING_COMPLIANCE',
        version: p.version || 1,
        settlement: p.livePayoutsEnabled ? 'MANUAL_REVIEW' : 'DISABLED_PENDING_COMPLIANCE',
      },
    });
  } catch {
    res.status(500).json({ success: false, error: { message: 'Unable to load redemption settings.' } });
  }
}

export async function createRedemptionQuote(req: AuthenticatedRequest, res: Response): Promise<void> {
  const input = z
    .object({
      amountPaise: z.number().int().min(100).max(1000000000),
      currency: z.enum(['INR', 'USD']),
    })
    .safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ success: false, error: { message: 'Enter a valid integer withdrawal amount.' } });
    return;
  }
  try {
    const p = await getOrInitRedemptionPolicy();
    if (p.emergencyDisabled) {
      res.status(409).json({
        success: false,
        error: { code: 'EMERGENCY_DISABLED', message: 'Withdrawals are temporarily paused by administrator.' },
      });
      return;
    }
    if (!p.livePayoutsEnabled) {
      res.status(409).json({
        success: false,
        error: {
          code: 'PAYOUTS_DISABLED',
          message: 'Live payouts are disabled pending authorized provider and compliance verification.',
        },
      });
      return;
    }
    if (input.data.currency === 'INR' && !p.inrEnabled) {
      res.status(409).json({
        success: false,
        error: { code: 'INR_DISABLED', message: 'INR withdrawals are currently disabled by administrator.' },
      });
      return;
    }
    if (input.data.currency === 'USD' && (!p.usdEnabled || !p.paisePerUsd)) {
      res.status(409).json({
        success: false,
        error: { code: 'USD_NOT_CONFIGURED', message: 'USD redemption has not been enabled or configured by administrator.' },
      });
      return;
    }

    const payoutMinor = convertRedemption(input.data.amountPaise, input.data.currency, p.paisePerUsd);
    const limits = input.data.currency === 'INR' ? p.inrLimits : p.usdLimits;
    if (limits && (payoutMinor < limits.minMinor || payoutMinor > limits.maxMinor)) {
      res.status(400).json({
        success: false,
        error: {
          code: 'LIMIT_OUT_OF_RANGE',
          message: `Amount must be between ${limits.minMinor} and ${limits.maxMinor} minor units for ${input.data.currency}.`,
        },
      });
      return;
    }

    const charges = computeChargeMinor(payoutMinor, limits?.feePercentBps || 0, limits?.fixedFeeMinor || 0);
    const quote: Quote = {
      ...input.data,
      userId: req.user!._id.toString(),
      purpose: 'REDEMPTION',
      payoutMinor,
      paisePerUsd: p.paisePerUsd || null,
      policyVersion: p.version || 1,
    };

    res.json({
      success: true,
      data: {
        ...quote,
        feeMinor: charges.feeMinor,
        netMinor: charges.netMinor,
        feePaise: input.data.currency === 'INR' ? charges.feeMinor : 0,
        token: signQuote(quote),
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      },
    });
  } catch {
    res.status(500).json({ success: false, error: { message: 'Unable to prepare payout quote.' } });
  }
}

const currencyLimitsSchema = z.object({
  minMinor: z.number().int().min(100).max(100000000),
  maxMinor: z.number().int().min(100).max(1000000000),
  dailyLimitMinor: z.number().int().min(100).max(1000000000),
  monthlyLimitMinor: z.number().int().min(100).max(1000000000),
  feePercentBps: z.number().int().min(0).max(2500),
  fixedFeeMinor: z.number().int().min(0).max(1000000),
});

export async function updateRedemptionPolicy(req: AuthenticatedRequest, res: Response): Promise<void> {
  const input = z
    .object({
      livePayoutsEnabled: z.boolean().optional(),
      emergencyDisabled: z.boolean().optional(),
      inrEnabled: z.boolean().optional(),
      usdEnabled: z.boolean(),
      methods: z
        .object({
          upi: z.boolean(),
          inrBank: z.boolean(),
          usdInternationalBank: z.boolean(),
        })
        .optional(),
      supportedCountries: z.array(z.string().trim().toUpperCase().min(2).max(3)).min(1).max(50).optional(),
      kycRequired: z.boolean().optional(),
      beneficiaryVerificationRequired: z.boolean().optional(),
      inrLimits: currencyLimitsSchema.optional(),
      usdLimits: currencyLimitsSchema.optional(),
      paisePerUsd: z.number().int().min(1).max(100000000).optional().nullable(),
      usdInstructions: z.string().trim().max(1000).optional().default(''),
      payoutProviderStatus: z.enum(['DISABLED_PENDING_COMPLIANCE', 'MANUAL_REVIEW']).optional(),
    })
    .refine(
      (p) =>
        !p.usdEnabled ||
        (Boolean(p.paisePerUsd) &&
          (p.usdInstructions || '').length >= 10 &&
          p.payoutProviderStatus === 'MANUAL_REVIEW'),
      'Set explicit INR/USD rate, USD instructions, and authorized MANUAL_REVIEW provider status before enabling USD.'
    )
    .safeParse(req.body);

  if (!input.success) {
    res.status(400).json({ success: false, error: { message: input.error.issues[0].message } });
    return;
  }

  const session = await RedemptionPolicy.startSession();
  try {
    await session.withTransaction(async () => {
      await RedemptionPolicy.findOneAndUpdate(
        { key: 'wallet' },
        { $set: input.data, $inc: { version: 1 } },
        { upsert: true, runValidators: true, session }
      );
      await AdminAuditLog.create(
        [
          {
            adminId: req.user!._id,
            action: input.data.emergencyDisabled
              ? 'WITHDRAWAL_EMERGENCY_DISABLE'
              : 'REDEMPTION_POLICY_UPDATED',
            targetEntity: 'RedemptionPolicy',
            details: input.data,
            ipAddress: req.ip || 'unknown',
          },
        ],
        { session }
      );
    });
    await getRedemptionOptions(req, res);
  } catch {
    res.status(500).json({ success: false, error: { message: 'Redemption settings were not saved.' } });
  } finally {
    await session.endSession();
  }
}
