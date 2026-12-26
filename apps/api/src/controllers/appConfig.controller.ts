import { Request, Response } from 'express';
import { z } from 'zod';
import { AppConfig, DEFAULT_ABOUT_US_CONTENT, IAboutUsContent } from '../models/AppConfig';
import { AdminAuditLog, ReferralPolicy } from '../models';
import { AuthenticatedRequest } from '../middleware/auth.middleware';

function hydrateAboutUs(raw?: Partial<IAboutUsContent> | null): IAboutUsContent {
  return {
    en: {
      tagline: raw?.en?.tagline || DEFAULT_ABOUT_US_CONTENT.en.tagline,
      overview: raw?.en?.overview || DEFAULT_ABOUT_US_CONTENT.en.overview,
      mission: raw?.en?.mission || DEFAULT_ABOUT_US_CONTENT.en.mission,
      payoutDisclosure: raw?.en?.payoutDisclosure || DEFAULT_ABOUT_US_CONTENT.en.payoutDisclosure,
      sections:
        Array.isArray(raw?.en?.sections) && raw.en.sections.length > 0
          ? raw.en.sections
          : DEFAULT_ABOUT_US_CONTENT.en.sections,
    },
    hi: {
      tagline: raw?.hi?.tagline || DEFAULT_ABOUT_US_CONTENT.hi.tagline,
      overview: raw?.hi?.overview || DEFAULT_ABOUT_US_CONTENT.hi.overview,
      mission: raw?.hi?.mission || DEFAULT_ABOUT_US_CONTENT.hi.mission,
      payoutDisclosure: raw?.hi?.payoutDisclosure || DEFAULT_ABOUT_US_CONTENT.hi.payoutDisclosure,
      sections:
        Array.isArray(raw?.hi?.sections) && raw.hi.sections.length > 0
          ? raw.hi.sections
          : DEFAULT_ABOUT_US_CONTENT.hi.sections,
    },
  };
}

async function getOrInitAppConfig() {
  let config = await AppConfig.findOne({ key: 'global' });
  if (!config) {
    config = await AppConfig.create({
      key: 'global',
      attendanceRewards: [5, 10, 15, 20, 25, 30, 50],
      coinsPerRupee: 100,
      minWithdrawalCoins: 5000,
      supportDetails: {
        whatsappNumber: '+91 9546252445',
        email: 'support@adpayon.com',
        businessEmail: 'business@adpayon.com',
        timings: '10:00 AM - 7:00 PM (सोमवार - शनिवार)',
        officeAddress: 'Adpayon Digital Private Limited, India',
      },
      aboutUs: DEFAULT_ABOUT_US_CONTENT,
    });
  }
  return config;
}

export async function getPublicAppConfig(_req: Request, res: Response): Promise<void> {
  try {
    const [config, referralPolicy] = await Promise.all([
      getOrInitAppConfig(),
      ReferralPolicy.findOne({ key: 'global' }).lean(),
    ]);

    const maxLevels = referralPolicy?.maxLevels || 8;
    const activeLevelsCount = Array.isArray(referralPolicy?.levels)
      ? referralPolicy.levels.filter((l: any) => l.enabled && l.level <= maxLevels).length
      : 0;

    res.json({
      success: true,
      data: {
        attendanceEnabled: config.attendanceEnabled !== false,
        attendanceRewards: config.attendanceRewards,
        totalCycleReward: (config.attendanceRewards || []).reduce((sum, n) => sum + n, 0),
        coinsPerRupee: config.coinsPerRupee,
        coinsPer10Rupees: config.coinsPerRupee * 10,
        minWithdrawalCoins: config.minWithdrawalCoins,
        minWithdrawalRupees: Number((config.minWithdrawalCoins / config.coinsPerRupee).toFixed(2)),
        supportDetails: config.supportDetails,
        referralConfig: {
          referralSystemEnabled: referralPolicy?.referralSystemEnabled ?? true,
          rewardsEnabled: referralPolicy?.rewardsEnabled ?? false,
          maxLevels,
          activeLevelsCount,
        },
        aboutUs: hydrateAboutUs(config.aboutUs),
        featureFlags: {
          socialMediaEnabled: config.featureFlags?.socialMediaEnabled ?? true,
          businessPromotionEnabled: config.featureFlags?.businessPromotionEnabled ?? true,
          academyEnabled: config.featureFlags?.academyEnabled ?? true,
          marketingMaterialsEnabled: config.featureFlags?.marketingMaterialsEnabled ?? true,
          financialCatalogueEnabled: config.featureFlags?.financialCatalogueEnabled ?? true,
          liveMeetingsDownlineHostEnabled: config.featureFlags?.liveMeetingsDownlineHostEnabled ?? true,
          scanDirectEnabled: false,
        },
        version: config.version,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message || 'Failed to load app config' } });
  }
}

export async function adminGetAppConfig(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const config = await getOrInitAppConfig();
    const obj = config.toObject();
    obj.aboutUs = hydrateAboutUs(obj.aboutUs);
    res.json({ success: true, data: obj });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message || 'Failed to load admin config' } });
  }
}

const aboutUsLocaleInputSchema = z.object({
  tagline: z.string().trim().min(3).max(200),
  overview: z.string().trim().min(10).max(1000),
  mission: z.string().trim().min(10).max(1000),
  payoutDisclosure: z.string().trim().min(10).max(1000),
  sections: z
    .array(
      z.object({
        key: z.string().trim().min(2).max(60),
        title: z.string().trim().min(2).max(140),
        description: z.string().trim().min(5).max(600),
      })
    )
    .min(1)
    .max(20),
});

const updateConfigSchema = z.object({
  attendanceEnabled: z.boolean().optional(),
  attendanceRewards: z.array(z.number().int().min(0).max(100000)).length(7).optional(),
  minWithdrawalCoins: z.number().int().min(100).max(1000000).optional(),
  supportDetails: z
    .object({
      whatsappNumber: z.string().trim().min(5).max(50),
      email: z.string().trim().email().max(100),
      businessEmail: z.string().trim().email().max(100),
      timings: z.string().trim().min(3).max(150),
      officeAddress: z.string().trim().min(5).max(300),
    })
    .optional(),
  aboutUs: z
    .object({
      en: aboutUsLocaleInputSchema,
      hi: aboutUsLocaleInputSchema,
    })
    .optional(),
  featureFlags: z
    .object({
      socialMediaEnabled: z.boolean().optional(),
      businessPromotionEnabled: z.boolean().optional(),
      academyEnabled: z.boolean().optional(),
      marketingMaterialsEnabled: z.boolean().optional(),
      financialCatalogueEnabled: z.boolean().optional(),
      liveMeetingsDownlineHostEnabled: z.boolean().optional(),
    })
    .optional(),
});

export async function adminUpdateAppConfig(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = updateConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { message: parsed.error.issues[0]?.message || 'Invalid configuration payload' },
    });
    return;
  }

  try {
    const updateDoc: any = { $inc: { version: 1 }, $set: {} };
    if (parsed.data.attendanceEnabled !== undefined) updateDoc.$set.attendanceEnabled = parsed.data.attendanceEnabled;
    if (parsed.data.attendanceRewards) updateDoc.$set.attendanceRewards = parsed.data.attendanceRewards;
    if (parsed.data.minWithdrawalCoins !== undefined) updateDoc.$set.minWithdrawalCoins = parsed.data.minWithdrawalCoins;
    if (parsed.data.supportDetails) updateDoc.$set.supportDetails = parsed.data.supportDetails;
    if (parsed.data.aboutUs) updateDoc.$set.aboutUs = parsed.data.aboutUs;
    if (parsed.data.featureFlags) {
      for (const [k, v] of Object.entries(parsed.data.featureFlags)) {
        if (typeof v === 'boolean') {
          updateDoc.$set[`featureFlags.${k}`] = v;
        }
      }
      updateDoc.$set['featureFlags.scanDirectEnabled'] = false;
    }

    const updated = await AppConfig.findOneAndUpdate(
      { key: 'global' },
      updateDoc,
      { new: true, upsert: true, runValidators: true }
    );

    await AdminAuditLog.create({
      adminId: req.user!._id,
      action: 'APP_CONFIG_UPDATED',
      targetEntity: 'AppConfig',
      details: parsed.data,
      ipAddress: req.ip || 'unknown',
    });

    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message || 'Failed to update app config' } });
  }
}
