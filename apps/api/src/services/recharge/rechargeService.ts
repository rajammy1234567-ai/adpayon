import mongoose, { Types } from 'mongoose';
import {
  ALLOWED_RECHARGE_TRANSITIONS,
  IRechargeTransaction,
  RechargeStatus,
  RechargeTransaction,
  WalletLedgerEntry,
} from '../../models';
import { RedemptionPolicy } from '../../models/RedemptionPolicy';
import { ledgerBalance } from '../wallet/balance';
import { getRechargeProvider } from './rechargeProvider';
import { notifyRechargeOutcome } from '../notifications/notificationEvents';

// Per-user keyed mutex to serialize concurrent balance reservations on a single node,
// backed by MongoDB multi-document transactions, unique idempotency keys & authoritative ledger checks.
const rechargeUserLocks = new Map<string, Promise<unknown>>();
async function withUserLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = rechargeUserLocks.get(userId) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((res) => {
    release = res;
  });
  rechargeUserLocks.set(userId, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (rechargeUserLocks.get(userId) === next) {
      rechargeUserLocks.delete(userId);
    }
  }
}

export class RechargeError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string
  ) {
    super(message);
    this.name = 'RechargeError';
  }
}

export function assertTransition(from: RechargeStatus, to: RechargeStatus): void {
  const allowed = ALLOWED_RECHARGE_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    throw new RechargeError(
      409,
      'INVALID_RECHARGE_TRANSITION',
      `Illegal recharge state transition from ${from} to ${to}.`
    );
  }
}

export async function getActiveRechargeConversionPolicy(): Promise<{
  policyKey: string;
  policyVersion: number;
  pointsPerRupee: number;
}> {
  const doc: any = await RedemptionPolicy.findOne({ key: 'wallet' }).lean();
  // Approved ADPAYON coin accounting: 1,000 coins = ₹10.00 INR -> 100 coins per ₹1.00 INR
  return {
    policyKey: 'wallet',
    policyVersion: doc?.version ?? 1,
    pointsPerRupee: 100,
  };
}

export function computePointsRequired(amountPaise: number, pointsPerRupee: number): number {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new RechargeError(400, 'INVALID_AMOUNT', 'Recharge amount must be a positive integer (paise).');
  }
  // Exact integer arithmetic: (amountPaise * pointsPerRupee) / 100 rounded up to avoid undercharging
  return Math.ceil((amountPaise * pointsPerRupee) / 100);
}

export async function getAvailableRedeemablePoints(
  userId: Types.ObjectId,
  session?: mongoose.ClientSession
): Promise<number> {
  const q = WalletLedgerEntry.find({ userId })
    .select('status entryType amountPaise pointsEquivalent metadata');
  if (session) q.session(session);
  const entries = await q.lean();
  return ledgerBalance(entries).availablePoints;
}

export function maskRechargeMobile(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  if (local.length !== 10) return '**********';
  return `+91 ${local.slice(0, 2)}****${local.slice(6)}`;
}

async function settleSuccess(tx: IRechargeTransaction, providerRef?: string): Promise<IRechargeTransaction> {
  if (tx.status === 'SUCCESS') return tx;
  assertTransition(tx.status, 'SUCCESS');

  const settleKey = `rch-settle:${tx.rechargeCode}`;
  const session = await mongoose.startSession();
  try {
    let updatedTx!: IRechargeTransaction;
    await session.withTransaction(async () => {
      const current = await RechargeTransaction.findById(tx._id).session(session);
      if (!current) {
        throw new RechargeError(404, 'NOT_FOUND', 'Recharge transaction not found.');
      }
      if (current.status === 'SUCCESS') {
        updatedTx = current;
        return;
      }
      assertTransition(current.status, 'SUCCESS');

      let ledger = await WalletLedgerEntry.findOne({ idempotencyKey: settleKey }).session(session);
      if (!ledger) {
        const [createdLedger] = await WalletLedgerEntry.create(
          [
            {
              userId: current.userId,
              entryType: 'WITHDRAWAL_PAID',
              amountPaise: -current.amountPaise,
              pointsEquivalent: -current.pointsRequired,
              status: 'CONFIRMED',
              balanceBeforePaise: 0,
              balanceAfterPaise: 0,
              referenceEntity: 'RechargeTransaction',
              referenceId: current._id,
              idempotencyKey: settleKey,
              notes: `Mobile recharge ${current.rechargeCode} (${current.operatorCode}) settled`,
              metadata: { rechargeCode: current.rechargeCode, isSynthetic: current.isSynthetic, points: current.pointsRequired },
            },
          ],
          { session }
        );
        ledger = createdLedger;
      }

      if (current.reserveLedgerId) {
        await WalletLedgerEntry.updateOne(
          { _id: current.reserveLedgerId, status: 'PENDING' },
          { $set: { status: 'REVERSED' } },
          { session }
        );
      }

      current.status = 'SUCCESS';
      current.providerRef = providerRef || current.providerRef;
      current.settlementLedgerId = ledger._id;
      current.settledAt = new Date();
      await current.save({ session });
      updatedTx = current;
    });
    await notifyRechargeOutcome({
      rechargeCode: updatedTx.rechargeCode,
      userId: updatedTx.userId,
      status: 'SUCCESS',
      operatorCode: updatedTx.operatorCode,
      pointsRequired: updatedTx.pointsRequired,
    });
    return updatedTx;
  } finally {
    await session.endSession();
  }
}

async function settleRefund(tx: IRechargeTransaction, reason: string): Promise<IRechargeTransaction> {
  if (tx.status === 'SUCCESS') {
    throw new RechargeError(409, 'CANNOT_REFUND_SUCCESS', 'Cannot refund a confirmed successful recharge.');
  }
  if (tx.status === 'REFUNDED') return tx;
  if (
    tx.status !== 'FAILED' &&
    tx.status !== 'REFUND_PENDING' &&
    tx.status !== 'RECONCILIATION_REQUIRED' &&
    tx.status !== 'POINTS_RESERVED'
  ) {
    assertTransition(tx.status, 'REFUNDED');
  }

  const refundKey = `rch-refund:${tx.rechargeCode}`;
  const session = await mongoose.startSession();
  try {
    let updatedTx!: IRechargeTransaction;
    await session.withTransaction(async () => {
      const current = await RechargeTransaction.findById(tx._id).session(session);
      if (!current) {
        throw new RechargeError(404, 'NOT_FOUND', 'Recharge transaction not found.');
      }
      if (current.status === 'SUCCESS') {
        throw new RechargeError(409, 'CANNOT_REFUND_SUCCESS', 'Cannot refund a confirmed successful recharge.');
      }
      if (current.status === 'REFUNDED') {
        updatedTx = current;
        return;
      }
      if (
        current.status !== 'FAILED' &&
        current.status !== 'REFUND_PENDING' &&
        current.status !== 'RECONCILIATION_REQUIRED' &&
        current.status !== 'POINTS_RESERVED'
      ) {
        assertTransition(current.status, 'REFUNDED');
      }

      let ledger = await WalletLedgerEntry.findOne({ idempotencyKey: refundKey }).session(session);
      if (!ledger) {
        const [createdLedger] = await WalletLedgerEntry.create(
          [
            {
              userId: current.userId,
              entryType: 'WITHDRAWAL_REVERSED',
              amountPaise: 0,
              pointsEquivalent: current.pointsRequired,
              status: 'CONFIRMED',
              balanceBeforePaise: 0,
              balanceAfterPaise: 0,
              referenceEntity: 'RechargeTransaction',
              referenceId: current._id,
              idempotencyKey: refundKey,
              notes: `Refund for recharge ${current.rechargeCode}: ${reason}`,
              metadata: { rechargeCode: current.rechargeCode, isSynthetic: current.isSynthetic, points: current.pointsRequired },
            },
          ],
          { session }
        );
        ledger = createdLedger;
      }

      if (current.reserveLedgerId) {
        await WalletLedgerEntry.updateOne(
          { _id: current.reserveLedgerId, status: 'PENDING' },
          { $set: { status: 'REVERSED' } },
          { session }
        );
      }

      current.status = 'REFUNDED';
      current.refundLedgerId = ledger._id;
      current.failureReason = reason;
      current.refundedAt = new Date();
      await current.save({ session });
      updatedTx = current;
    });
    await notifyRechargeOutcome({
      rechargeCode: updatedTx.rechargeCode,
      userId: updatedTx.userId,
      status: 'REFUNDED',
      operatorCode: updatedTx.operatorCode,
      pointsRequired: updatedTx.pointsRequired,
    });
    return updatedTx;
  } finally {
    await session.endSession();
  }
}

export async function initiateRecharge(params: {
  userId: Types.ObjectId;
  mobile: string;
  operatorCode: string;
  planId: string;
  idempotencyKey: string;
}): Promise<{ transaction: IRechargeTransaction; duplicate: boolean }> {
  const provider = getRechargeProvider();
  if (!provider.isEnabled) {
    throw new RechargeError(
      503,
      'RECHARGE_PROVIDER_DISABLED',
      'Mobile recharge is currently unavailable until a live provider is activated.'
    );
  }

  // Idempotent duplicate submission guard
  const existing = await RechargeTransaction.findOne({ idempotencyKey: params.idempotencyKey });
  if (existing) {
    if (existing.userId.toString() !== params.userId.toString()) {
      throw new RechargeError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key already used.');
    }
    return { transaction: existing, duplicate: true };
  }

  const plans = await provider.getPlans(params.operatorCode);
  const plan = plans.find((p) => p.planId === params.planId);
  if (!plan) {
    throw new RechargeError(400, 'INVALID_PLAN', 'Selected recharge plan is unavailable for this operator.');
  }

  const policy = await getActiveRechargeConversionPolicy();
  const pointsRequired = computePointsRequired(plan.amountPaise, policy.pointsPerRupee);

  // Atomically check balance, create RechargeTransaction, create WITHDRAWAL_HOLD ledger row,
  // and mark status=POINTS_RESERVED in a SINGLE MongoDB multi-document transaction.
  const tx = await withUserLock(params.userId.toString(), async () => {
    const session = await mongoose.startSession();
    try {
      let result!: { doc: IRechargeTransaction; created: boolean };
      await session.withTransaction(async () => {
        const again = await RechargeTransaction.findOne({ idempotencyKey: params.idempotencyKey }).session(session);
        if (again) {
          result = { doc: again, created: false };
          return;
        }

        const available = await getAvailableRedeemablePoints(params.userId, session);
        if (available < pointsRequired) {
          throw new RechargeError(
            409,
            'INSUFFICIENT_POINTS',
            `Insufficient redeemable points. Required: ${pointsRequired}, Available: ${available}.`
          );
        }

        const [created] = await RechargeTransaction.create(
          [
            {
              userId: params.userId,
              mobile: params.mobile,
              operatorCode: params.operatorCode.toUpperCase(),
              planId: plan.planId,
              planTitle: plan.title,
              amountPaise: plan.amountPaise,
              pointsRequired,
              policySnapshot: policy,
              idempotencyKey: params.idempotencyKey,
              providerName: provider.name,
              status: 'CREATED',
              isSynthetic: provider.isSynthetic,
              attempts: 0,
            },
          ],
          { session }
        );

        const [reserveLedger] = await WalletLedgerEntry.create(
          [
            {
              userId: params.userId,
              entryType: 'WITHDRAWAL_HOLD',
              amountPaise: -plan.amountPaise,
              pointsEquivalent: -pointsRequired,
              status: 'PENDING',
              balanceBeforePaise: 0,
              balanceAfterPaise: 0,
              referenceEntity: 'RechargeTransaction',
              referenceId: created._id,
              idempotencyKey: `rch-reserve:${created.rechargeCode}`,
              notes: `Points reserved for recharge ${created.rechargeCode}`,
              metadata: { rechargeCode: created.rechargeCode, isSynthetic: provider.isSynthetic, points: pointsRequired },
            },
          ],
          { session }
        );

        created.reserveLedgerId = reserveLedger._id;
        created.status = 'POINTS_RESERVED';
        await created.save({ session });
        result = { doc: created, created: true };
      });
      return result;
    } finally {
      await session.endSession();
    }
  });

  if (!tx.created) {
    return { transaction: tx.doc, duplicate: true };
  }

  // Persist dispatch intent (SUBMITTING) before external provider call so crashes NEVER lose state
  tx.doc.status = 'SUBMITTING';
  tx.doc.attempts += 1;
  tx.doc.submittedAt = new Date();
  await tx.doc.save();

  const result = await provider.submitRecharge({
    clientRef: tx.doc.rechargeCode,
    mobile: tx.doc.mobile,
    operatorCode: tx.doc.operatorCode,
    planId: tx.doc.planId,
    amountPaise: tx.doc.amountPaise,
  });

  if (result.outcome === 'SUCCESS') {
    const settled = await settleSuccess(tx.doc, result.providerRef);
    return { transaction: settled, duplicate: false };
  } else if (result.outcome === 'FAILED') {
    tx.doc.status = 'FAILED';
    tx.doc.providerRef = result.providerRef;
    tx.doc.failureReason = result.errorMessage || result.errorCode || 'Provider rejected recharge';
    await tx.doc.save();
    const refunded = await settleRefund(tx.doc, tx.doc.failureReason);
    return { transaction: refunded, duplicate: false };
  } else if (result.outcome === 'PENDING') {
    tx.doc.status = 'PENDING';
    tx.doc.providerRef = result.providerRef;
    await tx.doc.save();
    return { transaction: tx.doc, duplicate: false };
  } else {
    // AMBIGUOUS / TIMEOUT: NEVER blindly retry or auto-refund — require status enquiry / reconciliation!
    tx.doc.status = 'RECONCILIATION_REQUIRED';
    tx.doc.providerRef = result.providerRef;
    tx.doc.failureReason = result.errorMessage || 'Ambiguous provider response; reconciliation required.';
    await tx.doc.save();
    return { transaction: tx.doc, duplicate: false };
  }
}

export async function refreshOrReconcileRecharge(params: {
  transactionId: Types.ObjectId;
  adminOverride?: { action: 'MARK_SUCCESS' | 'REFUND'; notes: string; adminId: Types.ObjectId };
}): Promise<IRechargeTransaction> {
  const tx = await RechargeTransaction.findById(params.transactionId);
  if (!tx) {
    throw new RechargeError(404, 'NOT_FOUND', 'Recharge transaction not found.');
  }

  if (tx.status === 'SUCCESS') {
    if (params.adminOverride?.action === 'REFUND') {
      throw new RechargeError(409, 'CANNOT_REFUND_SUCCESS', 'Cannot refund a confirmed successful recharge.');
    }
    return tx;
  }
  if (tx.status === 'REFUNDED') {
    return tx;
  }

  if (params.adminOverride) {
    tx.reconciledBy = params.adminOverride.adminId;
    tx.reconciliationNotes = params.adminOverride.notes;
    if (params.adminOverride.action === 'MARK_SUCCESS') {
      return settleSuccess(tx, tx.providerRef);
    }
    return settleRefund(tx, params.adminOverride.notes);
  }

  const provider = getRechargeProvider();
  const statusRes = await provider.checkStatus(tx.rechargeCode, tx.providerRef);
  if (statusRes.outcome === 'SUCCESS') {
    return settleSuccess(tx, statusRes.providerRef);
  }
  if (statusRes.outcome === 'FAILED') {
    tx.status = 'FAILED';
    await tx.save();
    return settleRefund(tx, statusRes.errorMessage || 'Confirmed failed by provider status check');
  }
  // If previously stuck in SUBMITTING and provider status is still uncertain, escalate to reconciliation
  if (tx.status === 'SUBMITTING') {
    tx.status = 'RECONCILIATION_REQUIRED';
    tx.failureReason = statusRes.errorMessage || 'Interrupted during provider submission; reconciliation required.';
    await tx.save();
  }
  return tx;
}

/**
 * Durable restart-recovery sweep for incomplete recharge operations left in
 * POINTS_RESERVED or SUBMITTING beyond staleAfterMs.
 * NEVER blindly resubmits to the external provider — checks status or escalates to RECONCILIATION_REQUIRED.
 */
export async function recoverIncompleteRecharges(options?: {
  staleAfterMs?: number;
}): Promise<{ scanned: number; settled: number; refunded: number; escalated: number }> {
  const staleAfterMs = options?.staleAfterMs ?? 60_000;
  const cutoff = new Date(Date.now() - staleAfterMs);
  const stale = await RechargeTransaction.find({
    status: { $in: ['POINTS_RESERVED', 'SUBMITTING'] },
    updatedAt: { $lte: cutoff },
  }).sort({ updatedAt: 1 });

  let settled = 0;
  let refunded = 0;
  let escalated = 0;

  for (const tx of stale) {
    if (tx.status === 'POINTS_RESERVED') {
      // Never dispatched to provider — safe to refund reserved points atomically
      await settleRefund(tx, 'Recovered stale pre-dispatch reservation after restart');
      refunded += 1;
      continue;
    }

    const updated = await refreshOrReconcileRecharge({ transactionId: tx._id });
    if (updated.status === 'SUCCESS') settled += 1;
    else if (updated.status === 'REFUNDED') refunded += 1;
    else escalated += 1;
  }

  return { scanned: stale.length, settled, refunded, escalated };
}
