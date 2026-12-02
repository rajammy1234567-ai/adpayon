import { Request, Response } from 'express';
import { z } from 'zod';
import { AdConfig, IAdConfig, AdminAuditLog, OFFICIAL_GOOGLE_TEST_AD_UNITS } from '../models';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { isDemoAdminUser } from '../services/stagingDemoAdmin';

const adMobAppIdRegex = /^ca-app-pub-\d{16}~\d{10}$/;
const adMobUnitIdRegex = /^ca-app-pub-\d{16}\/\d{10}$/;

const adConfigUpdateSchema = z.object({
  adsEnabled: z.boolean().optional(),
  testPreviewMode: z.boolean().optional(),
  formats: z
    .object({
      banner: z.boolean().optional(),
      native: z.boolean().optional(),
      interstitial: z.boolean().optional(),
      // Hard safety lock: appOpen and rewarded cannot be enabled here
      appOpen: z.literal(false).optional(),
      rewarded: z.literal(false).optional(),
    })
    .optional(),
  placements: z
    .object({
      homeBanner: z.boolean().optional(),
      homeNative: z.boolean().optional(),
      newsFeedNative: z.boolean().optional(),
      newsDetailsBanner: z.boolean().optional(),
      videoWallNative: z.boolean().optional(),
      referralBanner: z.boolean().optional(),
    })
    .optional(),
  nativeInterval: z.number().int().min(6).max(30).optional(),
  interstitialCooldownSeconds: z.number().int().min(300).max(3600).optional(),
  interstitialMaxPerSession: z.number().int().min(0).max(3).optional(),
  interstitialInitialGraceSeconds: z.number().int().min(180).max(1800).optional(),
  units: z
    .object({
      android: z
        .object({
          appId: z.string().trim().regex(adMobAppIdRegex, 'Invalid Android AdMob App ID'),
          banner: z.string().trim().regex(adMobUnitIdRegex, 'Invalid Android Banner Unit ID'),
          native: z.string().trim().regex(adMobUnitIdRegex, 'Invalid Android Native Unit ID'),
          interstitial: z.string().trim().regex(adMobUnitIdRegex, 'Invalid Android Interstitial Unit ID'),
        })
        .optional(),
      ios: z
        .object({
          appId: z.string().trim().regex(adMobAppIdRegex, 'Invalid iOS AdMob App ID'),
          banner: z.string().trim().regex(adMobUnitIdRegex, 'Invalid iOS Banner Unit ID'),
          native: z.string().trim().regex(adMobUnitIdRegex, 'Invalid iOS Native Unit ID'),
          interstitial: z.string().trim().regex(adMobUnitIdRegex, 'Invalid iOS Interstitial Unit ID'),
        })
        .optional(),
    })
    .optional(),
});

export async function getOrCreateAdConfig(): Promise<IAdConfig> {
  let doc = await AdConfig.findOne({ key: 'global' });
  if (!doc) {
    doc = await AdConfig.create({ key: 'global' });
  }
  return doc;
}

/**
 * GET /api/ads/config
 * Safe public endpoint exposing only non-sensitive runtime placement & unit configuration.
 */
export async function getPublicAdConfig(_req: Request, res: Response): Promise<void> {
  const cfg = await getOrCreateAdConfig();
  res.status(200).json({
    success: true,
    data: {
      adsEnabled: Boolean(cfg.adsEnabled),
      testPreviewMode: Boolean(cfg.testPreviewMode),
      formats: {
        banner: Boolean(cfg.formats?.banner),
        native: Boolean(cfg.formats?.native),
        interstitial: Boolean(cfg.formats?.interstitial),
        appOpen: false,
        rewarded: false,
      },
      placements: {
        homeBanner: Boolean(cfg.placements?.homeBanner),
        homeNative: Boolean(cfg.placements?.homeNative),
        newsFeedNative: Boolean(cfg.placements?.newsFeedNative),
        newsDetailsBanner: Boolean(cfg.placements?.newsDetailsBanner),
        videoWallNative: Boolean(cfg.placements?.videoWallNative),
        referralBanner: Boolean(cfg.placements?.referralBanner),
      },
      nativeInterval: Math.max(6, cfg.nativeInterval || 6),
      interstitialCooldownSeconds: Math.max(300, cfg.interstitialCooldownSeconds || 300),
      interstitialMaxPerSession: Math.min(3, Math.max(0, cfg.interstitialMaxPerSession ?? 3)),
      interstitialInitialGraceSeconds: Math.max(180, cfg.interstitialInitialGraceSeconds || 180),
      maxVisibleBanners: 1,
      units: {
        android: {
          banner: cfg.units?.android?.banner || OFFICIAL_GOOGLE_TEST_AD_UNITS.android.banner,
          native: cfg.units?.android?.native || OFFICIAL_GOOGLE_TEST_AD_UNITS.android.native,
          interstitial: cfg.units?.android?.interstitial || OFFICIAL_GOOGLE_TEST_AD_UNITS.android.interstitial,
        },
        ios: {
          banner: cfg.units?.ios?.banner || OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.banner,
          native: cfg.units?.ios?.native || OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.native,
          interstitial: cfg.units?.ios?.interstitial || OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.interstitial,
        },
      },
      updatedAt: cfg.updatedAt,
    },
  });
}

/**
 * GET /api/admin/ads/config
 */
export async function getAdminAdConfig(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const cfg = await getOrCreateAdConfig();
  res.status(200).json({
    success: true,
    data: {
      config: cfg,
      diagnostics: {
        officialTestUnits: OFFICIAL_GOOGLE_TEST_AD_UNITS,
        prohibitedScreens: [
          'Splash', 'Intro', 'OTPLogin', 'OTPVerify', 'Signup', 'ForgotPassword',
          'Wallet', 'Withdraw', 'MobileRecharge', 'KycUpload', 'OfferDetails',
          'AppInstallTask', 'TaskCompletion', 'VideoWatchTask', 'YouTubeLearningTask',
        ],
        hardSafetyLimits: {
          maxVisibleBanners: 1,
          minNativeInterval: 6,
          minInterstitialCooldownSeconds: 300,
          maxInterstitialsPerSession: 3,
          minInterstitialGraceSeconds: 180,
          appOpenLockedOff: true,
          rewardedLockedOff: true,
        },
      },
    },
  });
}

/**
 * PUT /api/admin/ads/config
 */
export async function updateAdminAdConfig(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = adConfigUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const cfg = await getOrCreateAdConfig();
  const data = parsed.data;

  if (isDemoAdminUser(req.user)) {
    if (data.adsEnabled === true) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN_DEMO_RESTRICTED',
          message: 'Activating actual Google Ads is restricted to full administrators.',
        },
      });
      return;
    }
    if (data.units) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN_DEMO_RESTRICTED',
          message: 'Modifying AdMob App or Unit IDs is restricted to full administrators.',
        },
      });
      return;
    }
  }

  if (typeof data.adsEnabled === 'boolean') cfg.adsEnabled = data.adsEnabled;
  if (typeof data.testPreviewMode === 'boolean') cfg.testPreviewMode = data.testPreviewMode;
  if (data.formats) {
    if (typeof data.formats.banner === 'boolean') cfg.formats.banner = data.formats.banner;
    if (typeof data.formats.native === 'boolean') cfg.formats.native = data.formats.native;
    if (typeof data.formats.interstitial === 'boolean') cfg.formats.interstitial = data.formats.interstitial;
    cfg.formats.appOpen = false;
    cfg.formats.rewarded = false;
  }
  if (data.placements) {
    for (const key of [
      'homeBanner',
      'homeNative',
      'newsFeedNative',
      'newsDetailsBanner',
      'videoWallNative',
      'referralBanner',
    ] as const) {
      if (typeof data.placements[key] === 'boolean') {
        cfg.placements[key] = data.placements[key]!;
      }
    }
  }
  if (typeof data.nativeInterval === 'number') {
    cfg.nativeInterval = Math.max(6, data.nativeInterval);
  }
  if (typeof data.interstitialCooldownSeconds === 'number') {
    cfg.interstitialCooldownSeconds = Math.max(300, data.interstitialCooldownSeconds);
  }
  if (typeof data.interstitialMaxPerSession === 'number') {
    cfg.interstitialMaxPerSession = Math.min(3, Math.max(0, data.interstitialMaxPerSession));
  }
  if (typeof data.interstitialInitialGraceSeconds === 'number') {
    cfg.interstitialInitialGraceSeconds = Math.max(180, data.interstitialInitialGraceSeconds);
  }
  if (data.units?.android) {
    cfg.units.android = { ...cfg.units.android, ...data.units.android };
  }
  if (data.units?.ios) {
    cfg.units.ios = { ...cfg.units.ios, ...data.units.ios };
  }

  cfg.updatedBy = req.user!._id;
  cfg.version = (cfg.version || 1) + 1;
  await cfg.save();

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'AD_CONFIG_UPDATED',
    targetEntity: 'AdConfig',
    targetId: cfg._id.toString(),
    details: {
      adsEnabled: cfg.adsEnabled,
      testPreviewMode: cfg.testPreviewMode,
      version: cfg.version,
    },
    ipAddress: req.ip || 'unknown',
  });

  res.status(200).json({ success: true, data: cfg });
}
