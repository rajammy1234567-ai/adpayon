import crypto from 'node:crypto';
import { Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  AdminAuditLog,
  AppConfig,
  FinancialLead,
  FinancialProduct,
  SupportTicket,
} from '../models';
import { normalizeIndianMobile } from './auth.controller';

const createTicketSchema = z.object({
  category: z
    .enum([
      'ACCOUNT',
      'WALLET_POINTS',
      'TASKS',
      'MEETINGS',
      'ACADEMY',
      'BUSINESS_PROMOTION',
      'FINANCIAL_PREVIEW',
      'OTHER',
    ])
    .optional()
    .default('OTHER'),
  subject: z.string().trim().min(3).max(140),
  message: z.string().trim().min(10).max(2000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional().default('MEDIUM'),
});

const productSchema = z.object({
  title: z.string().trim().min(3).max(140),
  slug: z.string().trim().min(2).max(120).optional(),
  category: z.enum(['BANK_ACCOUNT', 'DEMAT', 'CREDIT_CARD', 'INSURANCE', 'LOAN', 'MUTUAL_FUND', 'OTHER']),
  partnerName: z.string().trim().min(2).max(120),
  shortDescription: z.string().trim().min(5).max(800),
  eligibilitySummary: z.string().trim().max(500).optional().default(''),
  keyBenefits: z.array(z.string().trim().max(200)).max(10).optional().default([]),
  requiredDocuments: z.array(z.string().trim().max(200)).max(10).optional().default([]),
  indicativeRewardLabel: z.string().trim().max(120).optional().default('Subject to Partner Launch'),
  previewNotice: z.string().trim().max(500).optional(),
  status: z.enum(['DRAFT', 'PREVIEW_ONLY', 'PAUSED', 'ARCHIVED']).optional().default('PREVIEW_ONLY'),
  sortOrder: z.number().int().min(0).max(1000).optional().default(10),
});

function genRef(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

// ======================= HELP & SUPPORT TICKETS =======================

export async function listMySupportTickets(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tickets = await SupportTicket.find({ userId: req.user!._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.status(200).json({
    success: true,
    data: {
      tickets: tickets.map((t) => ({ ...t, id: t._id.toString() })),
    },
  });
}

export async function createSupportTicket(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid support request' },
    });
    return;
  }

  const ticket = await SupportTicket.create({
    ticketNumber: genRef('SUP'),
    userId: req.user!._id,
    ...parsed.data,
    status: 'OPEN',
  });

  res.status(201).json({
    success: true,
    data: { ticket: { ...ticket.toObject(), id: ticket._id.toString() } },
    message: `Support ticket ${ticket.ticketNumber} submitted.`,
  });
}

export async function adminListSupportTickets(req: AuthenticatedRequest, res: Response): Promise<void> {
  const status = req.query.status ? String(req.query.status).toUpperCase() : '';
  const filter: Record<string, unknown> = {};
  if (['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].includes(status)) {
    filter.status = status;
  }

  const tickets = await SupportTicket.find(filter)
    .populate('userId', 'name mobile referralCode')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.status(200).json({
    success: true,
    data: {
      tickets: tickets.map((t: any) => ({
        id: t._id.toString(),
        ticketNumber: t.ticketNumber,
        category: t.category,
        subject: t.subject,
        message: t.message,
        priority: t.priority,
        status: t.status,
        adminReply: t.adminReply || '',
        repliedAt: t.repliedAt || null,
        resolvedAt: t.resolvedAt || null,
        createdAt: t.createdAt,
        user: t.userId ? { id: t.userId._id?.toString(), name: t.userId.name, mobile: t.userId.mobile } : null,
      })),
    },
  });
}

export async function adminReplySupportTicket(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid ticket ID' } });
    return;
  }
  const schema = z.object({
    status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
    adminReply: z.string().trim().max(2000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid support reply payload.' },
    });
    return;
  }

  const ticket = await SupportTicket.findById(req.params.id);
  if (!ticket) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Ticket not found' } });
    return;
  }

  ticket.status = parsed.data.status;
  if (parsed.data.adminReply !== undefined) {
    ticket.adminReply = parsed.data.adminReply;
    ticket.repliedBy = req.user!._id;
    ticket.repliedAt = new Date();
  }
  if (parsed.data.status === 'RESOLVED' || parsed.data.status === 'CLOSED') {
    ticket.resolvedAt = ticket.resolvedAt || new Date();
  }
  await ticket.save();

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'SUPPORT_TICKET_UPDATED',
    targetEntity: 'SupportTicket',
    targetId: ticket._id.toString(),
    details: { ticketNumber: ticket.ticketNumber, status: ticket.status },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    data: { ticket: { ...ticket.toObject(), id: ticket._id.toString() } },
  });
}

// ================ FINANCIAL PRODUCT CATALOGUE & LEAD PREVIEW ================

export async function listFinancialProductsPreview(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!._id;
  const config = await AppConfig.findOne({ key: 'global' }).select('featureFlags').lean();
  const featureEnabled = config?.featureFlags?.financialCatalogueEnabled ?? true;

  const [products, leads] = await Promise.all([
    FinancialProduct.find({ status: 'PREVIEW_ONLY' }).sort({ sortOrder: 1, createdAt: -1 }).limit(50).lean(),
    FinancialLead.find({ userId }).populate('productId', 'title category partnerName').sort({ createdAt: -1 }).limit(50).lean(),
  ]);

  res.status(200).json({
    success: true,
    data: {
      featureEnabled,
      operationsEnabled: false,
      complianceBanner:
        'Preview Mode Only: Financial product applications, payouts, and partner commissions are currently disabled pending partner agreements and regulatory compliance verification.',
      products: products.map((p) => ({
        id: p._id.toString(),
        title: p.title,
        slug: p.slug,
        category: p.category,
        partnerName: p.partnerName,
        shortDescription: p.shortDescription,
        eligibilitySummary: p.eligibilitySummary,
        keyBenefits: p.keyBenefits || [],
        requiredDocuments: p.requiredDocuments || [],
        indicativeRewardLabel: p.indicativeRewardLabel || 'Subject to Partner Launch',
        previewNotice: p.previewNotice,
        operationsEnabled: false,
      })),
      leads: leads.map((l: any) => ({
        id: l._id.toString(),
        leadNumber: l.leadNumber,
        productId: l.productId?._id?.toString() || l.productId?.toString(),
        productTitle: l.productId?.title || 'Financial Product',
        partnerName: l.productId?.partnerName || '',
        applicantName: l.applicantName,
        applicantMobile: l.applicantMobile,
        applicantCity: l.applicantCity || '',
        status: l.status,
        isPreviewMode: true,
        adminNotes: l.adminNotes || '',
        createdAt: l.createdAt,
      })),
    },
  });
}

export async function submitFinancialLeadPreview(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = req.user!;
  const config = await AppConfig.findOne({ key: 'global' }).select('featureFlags').lean();
  if (config?.featureFlags?.financialCatalogueEnabled === false) {
    res.status(403).json({
      success: false,
      error: { code: 'FEATURE_DISABLED', message: 'Financial Product Catalogue preview is currently disabled.' },
    });
    return;
  }

  const schema = z.object({
    productId: z.string().trim(),
    applicantName: z.string().trim().min(2).max(100),
    applicantMobile: z.string().trim().min(10).max(16),
    applicantCity: z.string().trim().max(80).optional().default(''),
    monthlyIncomeBand: z.string().trim().max(60).optional().default(''),
    notes: z.string().trim().max(500).optional().default(''),
    consentAccepted: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !mongoose.Types.ObjectId.isValid(parsed.data.productId)) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Valid productId and applicant details are required.' },
    });
    return;
  }

  if (!parsed.data.consentAccepted) {
    res.status(400).json({
      success: false,
      error: {
        code: 'CONSENT_REQUIRED',
        message: 'Explicit applicant consent is required before recording a preview inquiry.',
      },
    });
    return;
  }

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(parsed.data.applicantMobile);
  } catch {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MOBILE', message: 'Enter a valid 10-digit Indian mobile number.' },
    });
    return;
  }

  const product = await FinancialProduct.findOne({
    _id: parsed.data.productId,
    status: 'PREVIEW_ONLY',
  }).lean();
  if (!product) {
    res.status(404).json({
      success: false,
      error: { code: 'PRODUCT_NOT_FOUND', message: 'Financial preview product not found.' },
    });
    return;
  }

  // Strictly preview lead only: NO ledger points or partner activation
  const lead = await FinancialLead.create({
    leadNumber: genRef('FIN'),
    productId: product._id,
    userId: user._id,
    applicantName: parsed.data.applicantName,
    applicantMobile: normalizedMobile,
    applicantCity: parsed.data.applicantCity,
    monthlyIncomeBand: parsed.data.monthlyIncomeBand,
    notes: parsed.data.notes,
    consentAccepted: true,
    consentTimestamp: new Date(),
    isPreviewMode: true,
    status: 'PREVIEW_SUBMITTED',
  });

  res.status(201).json({
    success: true,
    data: {
      lead: {
        id: lead._id.toString(),
        leadNumber: lead.leadNumber,
        status: lead.status,
        isPreviewMode: true,
      },
    },
    message:
      'Preview lead inquiry recorded. No financial transaction or commission was generated pending partner compliance.',
  });
}

export async function adminListFinancialProducts(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const products = await FinancialProduct.find().sort({ sortOrder: 1, createdAt: -1 }).limit(100).lean();
  res.status(200).json({
    success: true,
    data: {
      products: products.map((p) => ({ ...p, id: p._id.toString() })),
    },
  });
}

export async function adminCreateFinancialProduct(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (req.body?.operationsEnabled === true) {
    res.status(400).json({
      success: false,
      error: {
        code: 'OPERATIONS_DISABLED',
        message: 'Genuine financial product operations remain disabled pending partner compliance.',
      },
    });
    return;
  }

  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid financial product payload' },
    });
    return;
  }

  const slug =
    parsed.data.slug ||
    `${parsed.data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60)}-${crypto.randomBytes(2).toString('hex')}`;

  const product = await FinancialProduct.create({
    ...parsed.data,
    slug,
    operationsEnabled: false,
    createdBy: req.user!._id,
    updatedBy: req.user!._id,
  });

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'FINANCIAL_PRODUCT_CREATED',
    targetEntity: 'FinancialProduct',
    targetId: product._id.toString(),
    details: { title: product.title, status: product.status, operationsEnabled: false },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(201).json({
    success: true,
    data: { product: { ...product.toObject(), id: product._id.toString() } },
  });
}

export async function adminUpdateFinancialProduct(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid product ID' } });
    return;
  }
  if (req.body?.operationsEnabled === true) {
    res.status(400).json({
      success: false,
      error: {
        code: 'OPERATIONS_DISABLED',
        message: 'Genuine financial operations remain disabled pending partner compliance.',
      },
    });
    return;
  }

  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid update payload' },
    });
    return;
  }

  const updated = await FinancialProduct.findByIdAndUpdate(
    req.params.id,
    { $set: { ...parsed.data, operationsEnabled: false, updatedBy: req.user!._id } },
    { new: true, runValidators: true }
  );
  if (!updated) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Product not found' } });
    return;
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'FINANCIAL_PRODUCT_UPDATED',
    targetEntity: 'FinancialProduct',
    targetId: updated._id.toString(),
    details: { title: updated.title, status: updated.status },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    data: { product: { ...updated.toObject(), id: updated._id.toString() } },
  });
}

export async function adminListFinancialLeads(req: AuthenticatedRequest, res: Response): Promise<void> {
  const status = req.query.status ? String(req.query.status).toUpperCase() : '';
  const filter: Record<string, unknown> = {};
  if (['PREVIEW_SUBMITTED', 'UNDER_REVIEW', 'PARTNER_PENDING', 'CLOSED'].includes(status)) {
    filter.status = status;
  }

  const leads = await FinancialLead.find(filter)
    .populate('productId', 'title partnerName category')
    .populate('userId', 'name mobile referralCode')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.status(200).json({
    success: true,
    data: {
      leads: leads.map((l: any) => ({
        id: l._id.toString(),
        leadNumber: l.leadNumber,
        applicantName: l.applicantName,
        applicantMobile: l.applicantMobile,
        applicantCity: l.applicantCity,
        monthlyIncomeBand: l.monthlyIncomeBand,
        notes: l.notes,
        status: l.status,
        adminNotes: l.adminNotes || '',
        isPreviewMode: l.isPreviewMode,
        consentTimestamp: l.consentTimestamp,
        createdAt: l.createdAt,
        product: l.productId
          ? { id: l.productId._id?.toString(), title: l.productId.title, partnerName: l.productId.partnerName }
          : null,
        user: l.userId ? { id: l.userId._id?.toString(), name: l.userId.name, mobile: l.userId.mobile } : null,
      })),
    },
  });
}

export async function adminUpdateFinancialLeadStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid lead ID' } });
    return;
  }
  const schema = z.object({
    status: z.enum(['PREVIEW_SUBMITTED', 'UNDER_REVIEW', 'PARTNER_PENDING', 'CLOSED']),
    adminNotes: z.string().trim().max(500).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid status update payload.' },
    });
    return;
  }

  const lead = await FinancialLead.findByIdAndUpdate(
    req.params.id,
    {
      $set: {
        status: parsed.data.status,
        ...(parsed.data.adminNotes !== undefined ? { adminNotes: parsed.data.adminNotes } : {}),
        reviewedBy: req.user!._id,
        reviewedAt: new Date(),
      },
    },
    { new: true }
  );
  if (!lead) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Lead not found' } });
    return;
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'FINANCIAL_LEAD_UPDATED',
    targetEntity: 'FinancialLead',
    targetId: lead._id.toString(),
    details: { leadNumber: lead.leadNumber, status: lead.status },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    data: { lead: { ...lead.toObject(), id: lead._id.toString() } },
  });
}
