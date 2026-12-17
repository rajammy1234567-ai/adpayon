import { Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AdminAuditLog, RechargeTransaction } from '../models';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { normalizeIndianMobile } from './auth.controller';
import {
  getRechargeProvider,
  getRechargeProviderDiagnostics,
} from '../services/recharge/rechargeProvider';
import {
  computePointsRequired,
  getActiveRechargeConversionPolicy,
  getAvailableRedeemablePoints,
  initiateRecharge,
  maskRechargeMobile,
  RechargeError,
  refreshOrReconcileRecharge,
} from '../services/recharge/rechargeService';

const initiateSchema = z.object({
  mobile: z.string().trim().min(10).max(16),
  operatorCode: z.string().trim().min(2).max(32),
  planId: z.string().trim().min(2).max(64),
  idempotencyKey: z.string().trim().min(6).max(180),
});

const reconcileSchema = z.object({
  action: z.enum(['MARK_SUCCESS', 'REFUND', 'CHECK_STATUS']),
  notes: z.string().trim().min(3).max(500).default('Admin reconciliation action'),
});

function serializeCustomerTx(tx: any) {
  return {
    id: tx._id.toString(),
    rechargeCode: tx.rechargeCode,
    mobileMasked: maskRechargeMobile(tx.mobile),
    operatorCode: tx.operatorCode,
    planId: tx.planId,
    planTitle: tx.planTitle,
    amountPaise: tx.amountPaise,
    pointsRequired: tx.pointsRequired,
    status: tx.status,
    providerRef: tx.providerRef || null,
    failureReason: tx.failureReason || null,
    isSynthetic: Boolean(tx.isSynthetic),
    createdAt: tx.createdAt,
    settledAt: tx.settledAt || null,
    refundedAt: tx.refundedAt || null,
  };
}

export async function getRechargeConfig(req: AuthenticatedRequest, res: Response): Promise<void> {
  const provider = getRechargeProvider();
  const policy = await getActiveRechargeConversionPolicy();
  const availablePoints = req.user ? await getAvailableRedeemablePoints(req.user._id) : 0;

  res.status(200).json({
    success: true,
    data: {
      provider: getRechargeProviderDiagnostics(),
      policy,
      availablePoints,
      operators: provider.isEnabled ? await provider.getOperators() : [],
    },
  });
}

export async function getRechargeOperators(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const provider = getRechargeProvider();
  res.status(200).json({
    success: true,
    data: {
      isEnabled: provider.isEnabled,
      isSynthetic: provider.isSynthetic,
      items: provider.isEnabled ? await provider.getOperators() : [],
    },
  });
}

export async function getRechargePlans(req: AuthenticatedRequest, res: Response): Promise<void> {
  const operatorCode = String(req.query.operator || '').trim().toUpperCase();
  if (!operatorCode) {
    res.status(400).json({ success: false, error: { code: 'OPERATOR_REQUIRED', message: 'operator query param is required.' } });
    return;
  }
  const provider = getRechargeProvider();
  const policy = await getActiveRechargeConversionPolicy();
  const plans = provider.isEnabled ? await provider.getPlans(operatorCode) : [];

  res.status(200).json({
    success: true,
    data: {
      isEnabled: provider.isEnabled,
      isSynthetic: provider.isSynthetic,
      policy,
      items: plans.map((p) => ({
        ...p,
        pointsRequired: computePointsRequired(p.amountPaise, policy.pointsPerRupee),
      })),
    },
  });
}

export async function postInitiateRecharge(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = initiateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid recharge request.' } });
    return;
  }

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(parsed.data.mobile);
  } catch {
    res.status(400).json({ success: false, error: { code: 'INVALID_MOBILE', message: 'Please enter a valid 10-digit Indian mobile number.' } });
    return;
  }

  try {
    const { transaction, duplicate } = await initiateRecharge({
      userId: req.user!._id,
      mobile: normalizedMobile,
      operatorCode: parsed.data.operatorCode,
      planId: parsed.data.planId,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    res.status(duplicate ? 200 : 201).json({
      success: true,
      data: { transaction: serializeCustomerTx(transaction), duplicate },
    });
  } catch (err) {
    if (err instanceof RechargeError) {
      res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
      return;
    }
    throw err;
  }
}

export async function listMyRecharges(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
  const [rows, total] = await Promise.all([
    RechargeTransaction.find({ userId: req.user!._id })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    RechargeTransaction.countDocuments({ userId: req.user!._id }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      items: rows.map(serializeCustomerTx),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    },
  });
}

export async function getMyRechargeDetail(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid transaction ID.' } });
    return;
  }
  const tx = await RechargeTransaction.findOne({ _id: id, userId: req.user!._id }).lean();
  if (!tx) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Recharge transaction not found.' } });
    return;
  }
  res.status(200).json({ success: true, data: { transaction: serializeCustomerTx(tx) } });
}

export async function postRefreshMyRecharge(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid transaction ID.' } });
    return;
  }
  const own = await RechargeTransaction.findOne({ _id: id, userId: req.user!._id }).select('_id').lean();
  if (!own) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Recharge transaction not found.' } });
    return;
  }
  const updated = await refreshOrReconcileRecharge({ transactionId: own._id });
  res.status(200).json({ success: true, data: { transaction: serializeCustomerTx(updated) } });
}

// ---------------------------------------------------------------------------
// Admin Recharge Management
// ---------------------------------------------------------------------------

export async function listAdminRecharges(req: AuthenticatedRequest, res: Response): Promise<void> {
  const filter: Record<string, unknown> = {};
  if (typeof req.query.status === 'string' && req.query.status) filter.status = req.query.status;
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const q = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.rechargeCode = { $regex: q, $options: 'i' };
  }

  const [rows, statusCounts] = await Promise.all([
    RechargeTransaction.find(filter).sort({ createdAt: -1, _id: -1 }).limit(100).lean(),
    RechargeTransaction.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
  ]);

  const counts: Record<string, number> = {};
  for (const row of statusCounts) counts[String(row._id)] = Number(row.count);

  res.status(200).json({
    success: true,
    data: {
      provider: getRechargeProviderDiagnostics(),
      counts,
      items: rows.map(serializeCustomerTx),
    },
  });
}

export async function postAdminReconcileRecharge(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid transaction ID.' } });
    return;
  }
  const parsed = reconcileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid reconcile payload.' } });
    return;
  }

  try {
    const updated = await refreshOrReconcileRecharge({
      transactionId: new Types.ObjectId(id),
      adminOverride:
        parsed.data.action === 'CHECK_STATUS'
          ? undefined
          : {
              action: parsed.data.action,
              notes: parsed.data.notes,
              adminId: req.user!._id,
            },
    });

    await AdminAuditLog.create({
      adminId: req.user!._id,
      action: `RECHARGE_${parsed.data.action}`,
      targetEntity: 'RechargeTransaction',
      targetId: id,
      details: { rechargeCode: updated.rechargeCode, status: updated.status, notes: parsed.data.notes },
      ipAddress: req.ip || '127.0.0.1',
    }).catch(() => {});

    res.status(200).json({ success: true, data: { transaction: serializeCustomerTx(updated) } });
  } catch (err) {
    if (err instanceof RechargeError) {
      res.status(err.statusCode).json({ success: false, error: { code: err.code, message: err.message } });
      return;
    }
    throw err;
  }
}
