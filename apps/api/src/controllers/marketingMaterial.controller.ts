import { Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AdminAuditLog, AppConfig, MarketingMaterial } from '../models';

const createMaterialSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(800).optional().default(''),
  category: z.enum(['POSTER', 'VIDEO', 'PDF', 'CAPTION_TEMPLATE']),
  topic: z.enum(['REFERRAL', 'BRAND', 'TRAINING', 'PROMOTION', 'PRODUCT']).optional().default('REFERRAL'),
  language: z.enum(['en', 'hi', 'bilingual']).optional().default('en'),
  fileUrl: z.string().trim().max(512).optional().default(''),
  thumbnailUrl: z.string().trim().max(512).optional().default(''),
  mimeType: z.string().trim().max(100).optional().default(''),
  fileSizeBytes: z.number().int().min(0).optional().default(0),
  shareCaptionTemplate: z.string().trim().max(1500).optional(),
  includeReferralQr: z.boolean().optional().default(true),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional().default('PUBLISHED'),
  isFeatured: z.boolean().optional().default(false),
});

function buildPersonalizedCaption(template: string, name: string, referralCode: string, referralLink: string): string {
  return (template || '')
    .replace(/\{\{NAME\}\}/g, name || 'Partner')
    .replace(/\{\{REFERRAL_CODE\}\}/g, referralCode)
    .replace(/\{\{REFERRAL_LINK\}\}/g, referralLink);
}

/**
 * GET /api/marketing-materials
 */
export async function listMarketingMaterials(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const user = req.user!;
    const config = await AppConfig.findOne({ key: 'global' }).select('featureFlags').lean();
    const featureEnabled = config?.featureFlags?.marketingMaterialsEnabled ?? true;

    const category = req.query.category ? String(req.query.category).toUpperCase() : '';
    const filter: Record<string, unknown> = { status: 'PUBLISHED' };
    if (['POSTER', 'VIDEO', 'PDF', 'CAPTION_TEMPLATE'].includes(category)) {
      filter.category = category;
    }

    const materials = await MarketingMaterial.find(filter)
      .sort({ isFeatured: -1, createdAt: -1 })
      .limit(100)
      .lean();

    const referralCode = user.referralCode;
    const referralLink = `https://adpayon.com/r/${encodeURIComponent(referralCode)}`;

    res.status(200).json({
      success: true,
      data: {
        featureEnabled,
        referralCode,
        referralLink,
        materials: materials.map((m) => ({
          id: m._id.toString(),
          title: m.title,
          description: m.description,
          category: m.category,
          topic: m.topic,
          language: m.language,
          fileUrl: m.fileUrl || '',
          thumbnailUrl: m.thumbnailUrl || '',
          mimeType: m.mimeType || '',
          fileSizeBytes: m.fileSizeBytes || 0,
          shareCaptionTemplate: m.shareCaptionTemplate,
          personalizedCaption: buildPersonalizedCaption(
            m.shareCaptionTemplate,
            user.name,
            referralCode,
            referralLink
          ),
          includeReferralQr: m.includeReferralQr,
          downloadCount: m.downloadCount,
          shareCount: m.shareCount,
          isFeatured: m.isFeatured,
          createdAt: m.createdAt,
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'MATERIALS_LIST_FAILED', message: err?.message || 'Failed to load marketing materials' },
    });
  }
}

/**
 * POST /api/marketing-materials/:id/track
 */
export async function trackMarketingMaterialAction(req: AuthenticatedRequest, res: Response): Promise<void> {
  const materialId = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(materialId)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid material ID' } });
    return;
  }
  const action = String(req.body?.action || '').toUpperCase();
  if (action !== 'DOWNLOAD' && action !== 'SHARE') {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'action must be DOWNLOAD or SHARE.' },
    });
    return;
  }

  const incField = action === 'DOWNLOAD' ? { downloadCount: 1 } : { shareCount: 1 };
  const updated = await MarketingMaterial.findOneAndUpdate(
    { _id: materialId, status: 'PUBLISHED' },
    { $inc: incField },
    { new: true }
  );
  if (!updated) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Material not found' } });
    return;
  }

  res.status(200).json({
    success: true,
    data: {
      id: updated._id.toString(),
      downloadCount: updated.downloadCount,
      shareCount: updated.shareCount,
    },
  });
}

/**
 * GET /api/admin/marketing-materials
 */
export async function adminListMarketingMaterials(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const materials = await MarketingMaterial.find().sort({ createdAt: -1 }).limit(100).lean();
  res.status(200).json({
    success: true,
    data: {
      materials: materials.map((m) => ({ ...m, id: m._id.toString() })),
    },
  });
}

/**
 * POST /api/admin/marketing-materials
 */
export async function adminCreateMarketingMaterial(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createMaterialSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid material payload' },
    });
    return;
  }

  const material = await MarketingMaterial.create({
    ...parsed.data,
    createdBy: req.user!._id,
    updatedBy: req.user!._id,
  });

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'MARKETING_MATERIAL_CREATED',
    targetEntity: 'MarketingMaterial',
    targetId: material._id.toString(),
    details: { title: material.title, category: material.category, status: material.status },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(201).json({
    success: true,
    data: { material: { ...material.toObject(), id: material._id.toString() } },
  });
}

/**
 * PUT /api/admin/marketing-materials/:id
 */
export async function adminUpdateMarketingMaterial(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid material ID' } });
    return;
  }
  const parsed = createMaterialSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid update payload' },
    });
    return;
  }

  const updated = await MarketingMaterial.findByIdAndUpdate(
    req.params.id,
    { $set: { ...parsed.data, updatedBy: req.user!._id } },
    { new: true, runValidators: true }
  );
  if (!updated) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Material not found' } });
    return;
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'MARKETING_MATERIAL_UPDATED',
    targetEntity: 'MarketingMaterial',
    targetId: updated._id.toString(),
    details: { title: updated.title, status: updated.status },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    data: { material: { ...updated.toObject(), id: updated._id.toString() } },
  });
}
