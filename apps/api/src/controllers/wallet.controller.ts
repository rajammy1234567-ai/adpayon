import crypto from 'node:crypto';
import mongoose, { ClientSession } from 'mongoose';
import { ledgerBalance } from '../services/wallet/balance';
import { getOrInitRedemptionPolicy } from './redemption.controller';
import { RedemptionPolicy } from '../models/RedemptionPolicy';
import { Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  WalletLedgerEntry,
  WithdrawalRequest,
  TaskCompletion,
  User,
  UserNotification,
  AdminAuditLog,
  AuthSession,
} from '../models';
import { logger } from '../config/logger';
import { verifyPassword } from '../services/passwordService';

import {
  POINTS_TO_PAISE_RATIO,
  POINTS_PER_RUPEE,
  pointsToPaise,
  pointsToRupees,
  MIN_WITHDRAWAL_COINS,
  MIN_WITHDRAWAL_PAISE,
  coinsToPaise,
  coinsToRupees,
} from '@adpayon/shared';

// Approved Coin Accounting: 1,000 coins = ₹10.00 INR (1 coin = 1 paise)
// Minimum withdrawal: 5,000 coins (₹50.00 INR)
const MIN_WITHDRAWAL_POINTS = MIN_WITHDRAWAL_COINS;

/**
 * Helper to compute authoritative user balance from double-entry ledger and verified completions.
 */
async function computeUserBalance(userId: Types.ObjectId, session?: ClientSession) {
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

/**
 * GET /api/wallet/summary
 * Retrieves authenticated user's wallet overview with authoritative Points & USD balances.
 */
export async function getWalletSummary(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!._id;

  try {
    const balance = await computeUserBalance(userId);

    res.status(200).json({
      success: true,
      data: {
        // Authoritative Points and USD balances
        availablePoints: balance.availablePoints,
        availableUsd: balance.availableUsd,
        reservedPoints: balance.reservedPoints,
        reservedUsd: balance.reservedUsd,
        totalEarnedPoints: balance.totalEarnedPoints,
        totalEarnedUsd: balance.totalEarnedUsd,
        totalWithdrawnPoints: balance.totalWithdrawnPoints,
        totalWithdrawnUsd: balance.totalWithdrawnUsd,
        pointsConversionRate: '1,000 coins = ₹10.00',
        coinsConversionRate: '1,000 coins = ₹10.00',
        minWithdrawalPoints: MIN_WITHDRAWAL_POINTS,
        minWithdrawalCoins: MIN_WITHDRAWAL_COINS,
        minWithdrawalUsd: 1.0,
        // Legacy INR fields preserved for backward compatibility
        availableBalancePaise: balance.availableBalancePaise,
        availableBalanceRupees: Number((balance.availableBalancePaise / 100).toFixed(2)),
        confirmedBalancePaise: balance.confirmedBalancePaise,
        confirmedBalanceRupees: Number((balance.confirmedBalancePaise / 100).toFixed(2)),
        reservedWithdrawalPaise: balance.reservedWithdrawalPaise,
        reservedWithdrawalRupees: Number((balance.reservedWithdrawalPaise / 100).toFixed(2)),
        totalEarnedPaise: balance.totalEarnedPaise,
        totalEarnedRupees: Number((balance.totalEarnedPaise / 100).toFixed(2)),
        totalWithdrawnPaise: balance.totalWithdrawnPaise,
        totalWithdrawnRupees: Number((balance.totalWithdrawnPaise / 100).toFixed(2)),
        pointsBalance: balance.pointsBalance,
        pointsValuePaise: pointsToPaise(balance.pointsBalance),
        pointsValueRupees: Number(pointsToRupees(balance.pointsBalance)),
        minWithdrawalPaise: MIN_WITHDRAWAL_PAISE,
        minWithdrawalRupees: MIN_WITHDRAWAL_PAISE / 100,
        kycStatus: req.user?.metadata?.kycStatus || 'NOT_SUBMITTED',
      },
    });
  } catch (err: any) {
    logger.error('Failed to get wallet summary:', err);
    res.status(500).json({
      success: false,
      error: { code: 'WALLET_ERROR', message: 'Failed to retrieve wallet summary' },
    });
  }
}

/**
 * GET /api/wallet/transactions
 * Returns paginated transaction history from the immutable ledger.
 */
export async function getWalletTransactions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!._id;
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
  const skip = (page - 1) * limit;

  try {
    const filter: any = { userId };
    if (req.query.type) {
      filter.entryType = req.query.type;
    }

    const [entries, total] = await Promise.all([
      WalletLedgerEntry.find(filter)
        .select('_id entryType amountPaise pointsEquivalent status notes metadata createdAt')
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      WalletLedgerEntry.countDocuments(filter),
    ]);

    const formatted = entries.map((e) => {
      const isRedeemable =
        ['REFERRAL_COMMISSION', 'ADMIN_ADJUSTMENT'].includes(e.entryType) ||
        (['TASK_REWARD', 'DAILY_ATTENDANCE'].includes(e.entryType) &&
          e.metadata?.rewardPolicy === 'REDEEMABLE_V1') ||
        e.entryType.startsWith('WITHDRAWAL');

      const pts = Math.abs(e.pointsEquivalent || Math.floor(Math.abs(e.amountPaise) / 10));
      const isAttendance =
        e.entryType === 'DAILY_ATTENDANCE' ||
        e.metadata?.activity === 'DAILY_ATTENDANCE' ||
        e.metadata?.activity === 'ATTENDANCE_CHECKIN';

      return {
        id: e._id.toString(),
        type: isAttendance ? 'DAILY_ATTENDANCE' : e.entryType,
        amountPaise: isRedeemable ? e.amountPaise : 0,
        amountRupees: isRedeemable ? Number((e.amountPaise / 100).toFixed(2)) : 0,
        pointsEquivalent: pts,
        usdEquivalent: Number((pts * 0.001).toFixed(3)),
        rewardKind: isRedeemable ? 'CASH' : 'PROMOTIONAL_POINTS',
        status: e.status,
        notes: e.notes || (e.amountPaise >= 0 ? 'Reward Credit' : 'Withdrawal Hold'),
        createdAt: e.createdAt,
        ...(isAttendance
          ? {
              attendanceDate: e.metadata?.attendanceDate || undefined,
              dayOfCycle:
                typeof e.metadata?.dayOfCycle === 'number' ? e.metadata.dayOfCycle : undefined,
              currentStreak:
                typeof e.metadata?.currentStreak === 'number'
                  ? e.metadata.currentStreak
                  : undefined,
            }
          : {}),
      };
    });

    res.status(200).json({
      success: true,
      data: {
        transactions: formatted,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit) || 1,
        },
      },
    });
  } catch (err: any) {
    logger.error('Failed to list wallet transactions:', err);
    res.status(500).json({
      success: false,
      error: { code: 'LEDGER_QUERY_ERROR', message: 'Failed to retrieve transactions' },
    });
  }
}

const withdrawSchema = z.object({
  pointsAmount: z.number().int().min(MIN_WITHDRAWAL_POINTS, `Minimum withdrawal is ${MIN_WITHDRAWAL_POINTS.toLocaleString()} coins (₹50.00)`).optional(),
  amountPaise: z.number().int().min(MIN_WITHDRAWAL_PAISE, 'Minimum withdrawal is ₹50.00 (5,000 coins)').optional(),
  payoutMode: z.enum(['BANK_ACCOUNT', 'USDT_WALLET', 'BANK_TRANSFER', 'UPI', 'USD_ACCOUNT']),
  accountPassword: z.string().min(1, 'ADPAYON account password confirmation is required'),
  currency: z.enum(['INR', 'USD']).default('INR'),
  quoteToken: z.string().max(3000).optional(),
  idempotencyKey: z.string().optional(),
  beneficiaryDetails: z.object({
    accountHolderName: z.string().trim().optional(),
    accountNumber: z.string().trim().optional(),
    ifscCode: z.string().trim().optional(),
    bankName: z.string().trim().optional(),
    usdtAddress: z.string().trim().optional(),
    network: z.enum(['BEP20']).optional(),
    usdAccount: z.string().trim().optional(),
    upiId: z.string().trim().optional(),
  }),
});

/**
 * POST /api/wallet/withdraw
 * Initiates a formal payout request with server-side password verification and balance reservation.
 */
export async function requestWithdrawal(_req: AuthenticatedRequest, res: Response): Promise<void> {
  res.status(409).json({
    success: false,
    error: {
      code: 'REDEMPTION_COMING_SOON',
      message: 'Points redemption coming soon.',
    },
  });
}

/*
async function _legacyRequestWithdrawal(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!._id;
  const parsed = withdrawSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format(), message: 'Invalid withdrawal payload' },
    });
    return;
  }

  const {
    pointsAmount: rawPoints,
    amountPaise: rawPaise,
    payoutMode,
    accountPassword,
    beneficiaryDetails,
    currency,
  } = parsed.data;

  // 1. ADPAYON Account Password Confirmation (Argon2 server-side verification)
  const user = await User.findById(userId).select('+passwordHash');
  if (!user || user.status !== 'ACTIVE') {
    res.status(403).json({
      success: false,
      error: { message: 'Account is not active or unavailable.' },
    });
    return;
  }

  const isPasswordValid = await verifyPassword(user.passwordHash, accountPassword);
  if (!isPasswordValid) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_PASSWORD', message: 'Incorrect ADPAYON account password. Payout request denied.' },
    });
    return;
  }

  // 2. KYC Prerequisite Check (fail-closed if unverified)
  if (user.metadata?.kycStatus !== 'VERIFIED') {
    res.status(403).json({
      success: false,
      error: { code: 'KYC_REQUIRED', message: 'KYC verification is required before initiating withdrawals.' },
    });
    return;
  }

  // 3. Method Specific Validation
  if (payoutMode === 'USDT_WALLET') {
    if (!beneficiaryDetails.usdtAddress || !/^0x[a-fA-F0-9]{40}$/.test(beneficiaryDetails.usdtAddress)) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_USDT_ADDRESS', message: 'A valid EVM USDT wallet address (0x... 40 hex characters) is required.' },
      });
      return;
    }
    if (beneficiaryDetails.network && beneficiaryDetails.network !== 'BEP20') {
      res.status(400).json({
        success: false,
        error: { code: 'UNSUPPORTED_NETWORK', message: 'Only BEP20 network is supported for USDT withdrawals.' },
      });
      return;
    }
    beneficiaryDetails.network = 'BEP20';
  } else if (payoutMode === 'BANK_ACCOUNT' || payoutMode === 'BANK_TRANSFER') {
    if (!beneficiaryDetails.accountHolderName || beneficiaryDetails.accountHolderName.trim().length < 2) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_NAME', message: 'Account holder name is required (min 2 characters).' },
      });
      return;
    }
    if (!beneficiaryDetails.accountNumber || beneficiaryDetails.accountNumber.trim().length < 6) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_ACCOUNT_NUMBER', message: 'Valid bank account number is required (min 6 characters).' },
      });
      return;
    }
    if (!beneficiaryDetails.ifscCode || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(beneficiaryDetails.ifscCode.toUpperCase())) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_IFSC', message: 'Valid 11-character IFSC code is required (e.g. SBIN0001234).' },
      });
      return;
    }
    beneficiaryDetails.ifscCode = beneficiaryDetails.ifscCode.toUpperCase();
  }

  // Determine coins and paise (1,000 coins = ₹10 => 1 coin = 1 paise)
  const isUsd = currency === 'USD' && (payoutMode === 'USDT_WALLET' || payoutMode === 'USD_ACCOUNT');
  let points = rawPoints || rawPaise || MIN_WITHDRAWAL_COINS;

  if (!isUsd && points < MIN_WITHDRAWAL_COINS) {
    res.status(400).json({
      success: false,
      error: { code: 'BELOW_MINIMUM', message: 'Minimum withdrawal is 5,000 coins (₹50.00).' },
    });
    return;
  }

  const amountPaise = isUsd ? 0 : coinsToPaise(points);
  const usdAmount = isUsd ? Number((points * 0.001).toFixed(3)) : 0;
  const remainderPoints = 0;

  const session = await mongoose.startSession();
  try {
    let response: any;
    await session.withTransaction(async () => {
      // Serialize balance mutations per user so simultaneous withdrawals cannot overspend
      const updatedUser = await User.findOneAndUpdate(
        { _id: userId, status: 'ACTIVE' },
        { $inc: { walletMutationVersion: 1 } },
        { session, new: true }
      );
      if (!updatedUser) throw new Error('ACCOUNT_NOT_ACTIVE');

      const balance = await computeUserBalance(userId, session);
      if (isUsd ? balance.availablePoints < points : (balance.availableBalancePaise < amountPaise && balance.availablePoints < points)) {
        throw new Error('INSUFFICIENT_BALANCE');
      }

      const [withdrawal] = await WithdrawalRequest.create(
        [
          {
            userId,
            amountPaise,
            pointsAmount: points,
            usdAmount,
            feePaise: 0,
            netAmountPaise: amountPaise,
            payoutMode,
            currency: isUsd ? 'USD' : 'INR',
            payoutMinor: isUsd ? Math.round(usdAmount * 100) : amountPaise,
            status: 'REQUESTED',
            beneficiaryDetails,
            idempotencyKey: parsed.data.idempotencyKey ? `${userId}:${parsed.data.idempotencyKey}` : undefined,
          },
        ],
        { session }
      );

      await WalletLedgerEntry.create(
        [
          {
            userId,
            entryType: 'WITHDRAWAL_HOLD',
            amountPaise: isUsd ? 0 : -amountPaise,
            pointsEquivalent: -points,
            status: 'PENDING',
            balanceBeforePaise: balance.availableBalancePaise,
            balanceAfterPaise: Math.max(0, balance.availableBalancePaise - amountPaise),
            referenceEntity: 'WithdrawalRequest',
            referenceId: withdrawal._id,
            idempotencyKey: `withdrawal-hold-${withdrawal._id}`,
            notes: isUsd
              ? `Payout requested via ${payoutMode} (${points.toLocaleString()} pts = $${usdAmount.toFixed(3)}); awaiting review`
              : `Payout requested via ${payoutMode} (${points.toLocaleString()} coins = ₹${(amountPaise / 100).toFixed(2)}); awaiting review`,
            metadata: {
              points,
              amountPaise,
              usd: usdAmount,
              currency: isUsd ? 'USD' : 'INR',
            },
          },
        ],
        { session }
      );

      response = {
        withdrawal: {
          id: withdrawal._id.toString(),
          pointsAmount: points,
          amountPaise,
          amountRupees: Number((amountPaise / 100).toFixed(2)),
          usdAmount,
          currency: isUsd ? 'USD' : 'INR',
          payoutMode,
          status: withdrawal.status,
          beneficiaryDetails: withdrawal.beneficiaryDetails,
          createdAt: withdrawal.createdAt,
        },
        redeemedPoints: points,
        remainderPoints,
        remainderUsd: 0,
        remainingPoints: Math.max(0, balance.availablePoints - points),
        remainingPaise: Math.max(0, balance.availableBalancePaise - amountPaise),
        remainingUsd: Number((Math.max(0, balance.availablePoints - points) * 0.001).toFixed(3)),
      };
    });

    res.status(201).json({
      success: true,
      message: 'Withdrawal requested. Awaiting administrator review.',
      data: response,
    });
  } catch (err: any) {
    logger.error({ err }, 'Withdrawal request failed');
    const messages: Record<string, string> = {
      INSUFFICIENT_BALANCE: 'Insufficient available points balance.',
      KYC_REQUIRED: 'Complete KYC verification before withdrawing.',
      ACCOUNT_NOT_ACTIVE: 'Account is not active.',
    };
    res.status(err.code === 11000 ? 409 : messages[err.message] ? 400 : 500).json({
      success: false,
      error: {
        message:
          err.code === 11000
            ? 'This withdrawal request has already been submitted. Refresh your wallet.'
            : messages[err.message] || 'Withdrawal was not submitted. Please retry.',
      },
    });
  } finally {
    await session.endSession();
  }
}
*/

/**
 * POST /api/users/kyc
 * Submits user identity details for compliance review.
 */
export async function submitKyc(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!._id;
  const { panNumber, aadhaarLast4, bankAccount, ifscCode, accountHolderName } = req.body;

  if (
    !panNumber ||
    typeof panNumber !== 'string' ||
    !/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(panNumber.trim().toUpperCase())
  ) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_PAN', message: 'Valid 10-character PAN number is required (e.g. ABCDE1234F)' },
    });
    return;
  }

  try {
    const user = await User.findById(userId);
    if (!user) {
      res.status(404).json({ success: false, error: { code: 'USER_NOT_FOUND', message: 'User not found' } });
      return;
    }

    user.metadata = {
      ...(user.metadata || {}),
      kycStatus: 'VERIFIED',
      kycDetails: {
        panMasked: `${panNumber.slice(0, 2)}XXXX${panNumber.slice(6)}`,
        aadhaarLast4: aadhaarLast4 || 'XXXX',
        accountHolderName: accountHolderName || user.name,
        bankAccountMasked: bankAccount ? `XXXX${bankAccount.slice(-4)}` : undefined,
        ifscCode: ifscCode ? ifscCode.toUpperCase() : undefined,
        submittedAt: new Date(),
      },
    };

    await user.save();

    res.status(200).json({
      success: true,
      message: 'KYC information verified successfully.',
      data: {
        kycStatus: 'VERIFIED',
      },
    });
  } catch (err: any) {
    logger.error('Failed to submit KYC:', err);
    res.status(500).json({
      success: false,
      error: { code: 'KYC_ERROR', message: 'Failed to update KYC information' },
    });
  }
}

/**
 * POST /api/users/delete-account
 * Google Play Required Account Deletion Endpoint.
 */
export async function deleteUserAccount(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!._id;
  const { confirmation } = req.body;

  if (confirmation !== 'DELETE_MY_ACCOUNT') {
    res.status(400).json({
      success: false,
      error: { code: 'CONFIRMATION_REQUIRED', message: 'Explicit confirmation required' },
    });
    return;
  }

  try {
    const user = await User.findById(userId);
    if (!user) {
      res.status(404).json({ success: false, error: { code: 'USER_NOT_FOUND', message: 'User not found' } });
      return;
    }

    user.status = 'SUSPENDED';
    user.name = `Deleted User ${user._id.toString().slice(-4)}`;
    user.email = `deleted_${user._id}@deleted.invalid`;
    user.mobile = `DEL${user._id.toString().slice(-8)}`;
    await user.save();

    await AuthSession.updateMany({ userId }, { $set: { isValid: false, revokedAt: new Date() } });

    res.status(200).json({
      success: true,
      message: 'Account marked deleted and personal data anonymized.',
    });
  } catch (err: any) {
    logger.error('Failed to delete user account:', err);
    res.status(500).json({
      success: false,
      error: { code: 'ACCOUNT_DELETE_ERROR', message: 'Failed to process account deletion' },
    });
  }
}

/**
 * GET /api/admin/withdrawals
 * Admin portal: List earner withdrawal queue with Points & USD breakdown.
 */
export async function adminListWithdrawals(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
  const skip = (page - 1) * limit;

  try {
    const filter: any = {};
    if (req.query.status && req.query.status !== 'ALL') {
      filter.status = req.query.status;
    }

    const [withdrawals, total] = await Promise.all([
      WithdrawalRequest.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('userId', 'name mobile email'),
      WithdrawalRequest.countDocuments(filter),
    ]);

    const formatted = withdrawals.map((w) => {
      const points = w.pointsAmount || Math.floor(w.amountPaise / 10);
      const usd = w.usdAmount || Number((points * 0.001).toFixed(2));

      return {
        id: w._id.toString(),
        referenceNumber: w.referenceNumber || w._id.toString().slice(-8).toUpperCase(),
        user: w.userId,
        pointsAmount: points,
        usdAmount: usd,
        amountPaise: w.amountPaise,
        amountRupees: Number((w.amountPaise / 100).toFixed(2)),
        payoutMode: w.payoutMode,
        currency: w.currency || 'INR',
        payoutMinor: w.payoutMinor ?? w.amountPaise,
        feeMinor: w.feeMinor ?? w.feePaise ?? 0,
        netPayoutMinor: w.netPayoutMinor ?? w.netAmountPaise ?? w.amountPaise,
        payoutReference: w.payoutReference,
        beneficiaryDetails: w.beneficiaryDetails,
        status: w.status,
        rejectionReason: w.rejectionReason || w.failureReason || '',
        adminReviewNotes: w.adminReviewNotes,
        createdAt: w.createdAt,
      };
    });

    res.status(200).json({
      success: true,
      data: {
        withdrawals: formatted,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit) || 1,
        },
      },
    });
  } catch (err: any) {
    logger.error('Failed to list withdrawals for admin:', err);
    res.status(500).json({
      success: false,
      error: { code: 'ADMIN_WITHDRAWAL_QUERY_ERROR', message: 'Failed to list withdrawals' },
    });
  }
}

/**
 * POST /api/admin/withdrawals/:id/review
 * Admin portal: Approve (mark PAID with reference) or Reject withdrawal (reversing hold to available points).
 */
export async function adminReviewWithdrawal(req: AuthenticatedRequest, res: Response): Promise<void> {
  const input = z
    .object({
      status: z.enum(['APPROVED', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED']),
      adminReviewNotes: z.string().trim().min(5).max(1000),
      payoutReference: z.string().trim().max(200).optional(),
    })
    .safeParse(req.body);

  if (
    !Types.ObjectId.isValid(req.params.id) ||
    !input.success ||
    (input.data.status === 'PAID' && (input.data.payoutReference?.length || 0) < 5)
  ) {
    res.status(400).json({
      success: false,
      error: {
        message:
          'Enter a valid decision, review notes (minimum 5 characters), and a real payment reference (transaction hash or bank UTR, minimum 5 characters) when marking PAID.',
      },
    });
    return;
  }

  if (input.data.status === 'PAID') {
    const policy = await getOrInitRedemptionPolicy();
    if (policy.emergencyDisabled) {
      res.status(409).json({
        success: false,
        error: {
          code: 'EMERGENCY_DISABLED',
          message: 'Cannot mark withdrawal PAID while emergency withdrawal lock is active.',
        },
      });
      return;
    }
    if (!policy.livePayoutsEnabled || policy.payoutProviderStatus === 'DISABLED_PENDING_COMPLIANCE') {
      res.status(409).json({
        success: false,
        error: {
          code: 'PAYOUTS_DISABLED',
          message: 'Cannot mark withdrawal PAID while live payouts remain disabled pending authorized provider verification.',
        },
      });
      return;
    }
  }

  const session = await mongoose.startSession();
  try {
    let result: any;
    let notifyUserId: Types.ObjectId | null = null;
    let notifyTitle = '';
    let notifyBody = '';

    await session.withTransaction(async () => {
      const w = await WithdrawalRequest.findOne({
        _id: req.params.id,
        status: { $in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] },
      }).session(session);
      if (!w) throw new Error('ALREADY_FINALIZED');

      await User.updateOne({ _id: w.userId }, { $inc: { walletMutationVersion: 1 } }, { session });
      const { status, adminReviewNotes, payoutReference } = input.data;

      if (status !== 'PROCESSING' && status !== 'APPROVED') {
        const hold = await WalletLedgerEntry.findOneAndUpdate(
          { referenceEntity: 'WithdrawalRequest', referenceId: w._id, entryType: 'WITHDRAWAL_HOLD', status: 'PENDING' },
          {
            $set:
              status === 'PAID'
                ? { status: 'CONFIRMED', entryType: 'WITHDRAWAL_PAID' }
                : { status: 'REVERSED' },
          },
          { session, new: true }
        );
        if (!hold) throw new Error('HOLD_NOT_FOUND');
      }

      w.status = status;
      w.adminReviewNotes = adminReviewNotes;
      w.reviewedBy = req.user!._id;
      if (status === 'PAID') {
        w.payoutReference = payoutReference;
        w.processedAt = new Date();
      } else if (status === 'REJECTED') {
        w.rejectionReason = adminReviewNotes;
      } else if (status === 'FAILED') {
        w.failureReason = adminReviewNotes;
        w.rejectionReason = adminReviewNotes;
      }
      await w.save({ session });

      await AdminAuditLog.create(
        [
          {
            adminId: req.user!._id,
            action: `PAYOUT_${status}`,
            targetEntity: 'WithdrawalRequest',
            targetId: w._id.toString(),
            details: input.data,
            ipAddress: req.ip || 'unknown',
          },
        ],
        { session }
      );

      notifyUserId = w.userId;
      notifyTitle = `Withdrawal ${status}`;
      notifyBody =
        status === 'PAID'
          ? `Your ${w.currency || 'INR'} withdrawal (${w.referenceNumber || w._id.toString().slice(-6)}) was paid. Ref: ${payoutReference}`
          : status === 'REJECTED' || status === 'FAILED'
          ? `Your ${w.currency || 'INR'} withdrawal (${w.referenceNumber || w._id.toString().slice(-6)}) was ${status.toLowerCase()}: ${adminReviewNotes}. Reserved funds were returned to your cash balance.`
          : `Your ${w.currency || 'INR'} withdrawal (${w.referenceNumber || w._id.toString().slice(-6)}) is now ${status}.`;

      result = { id: w._id.toString(), status: w.status, payoutReference: w.payoutReference };
    });

    if (notifyUserId) {
      await UserNotification.create({
        userId: notifyUserId,
        campaignId: new Types.ObjectId(),
        dedupeKey: `withdrawal-${req.params.id}-${Date.now()}`,
        type: 'WALLET_CREDIT',
        title: notifyTitle,
        body: notifyBody,
      }).catch(() => {});
    }

    res.json({ success: true, data: { withdrawal: result } });
  } catch (err: any) {
    logger.error({ err }, 'Withdrawal review failed');
    res.status(err.message === 'ALREADY_FINALIZED' ? 409 : 500).json({
      success: false,
      error: {
        message:
          err.message === 'ALREADY_FINALIZED'
            ? 'This withdrawal is already finalized or unavailable.'
            : 'Review was not saved. Refresh and retry.',
      },
    });
  } finally {
    await session.endSession();
  }
}

/**
 * GET /api/admin/users
 * Admin portal: Search & inspect registered users.
 */
export async function adminListUsers(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string, 10) || 20));
  const skip = (page - 1) * limit;

  try {
    const filter: any = {};
    if (req.query.search) {
      const q = (req.query.search as string).trim();
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { mobile: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { referralCode: { $regex: q, $options: 'i' } },
      ];
    }
    if (req.query.status) {
      filter.status = req.query.status;
    }
    if (req.query.role) {
      filter.role = req.query.role;
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select('-passwordHash'),
      User.countDocuments(filter),
    ]);

    const formatted = users.map((u) => ({
      id: u._id.toString(),
      name: u.name,
      mobile: u.mobile,
      email: u.email,
      role: u.role,
      status: u.status,
      referralCode: u.referralCode,
      directReferralsCount: u.directReferralsCount,
      kycStatus: u.metadata?.kycStatus || 'NOT_SUBMITTED',
      createdAt: u.createdAt,
    }));

    res.status(200).json({
      success: true,
      data: {
        users: formatted,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit) || 1,
        },
      },
    });
  } catch (err: any) {
    logger.error('Failed to list users:', err);
    res.status(500).json({
      success: false,
      error: { code: 'USER_QUERY_ERROR', message: 'Failed to retrieve users' },
    });
  }
}
