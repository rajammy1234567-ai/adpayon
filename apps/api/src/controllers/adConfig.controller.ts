import { Request, Response } from 'express';
import { z } from 'zod';
import {
  AdConfig,
  AD_PLACEMENT_KEYS,
  AdPlacementKey,
  IAdConfig,
  AdminAuditLog,
  OFFICIAL_GOOGLE_TEST_AD_UNITS,
} from '../models';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { isDemoAdminUser } from '../services/stagingDemoAdmin';

const adMobAppIdRegex = /^ca-app-pub-\d{16}~\d{10}$/;
const adMobUnitIdRegex = /^ca-app-pub-\d{16}\/\d{10}$/;
const adMobPubIdRegex = /^pub-\d{16}$/;

const placementInputShape = AD_PLACEMENT_KEYS.reduce<Record<string, z.ZodOptional<z.ZodBoolean>>>(
  (acc, key) => {
    acc[key] = z.boolean().optional();
    return acc;
  },
  {}
);

const adConfigUpdateSchema = z.object({
  adsEnabled: z.boolean().optional(),
  emergencyShutdown: z.boolean().optional(),
  testPreviewMode: z.boolean().optional(),
  publisherId: z
    .string()
    .trim()
    .refine((v) => !v || adMobPubIdRegex.test(v), 'Publisher ID must match pub-XXXXXXXXXXXXXXXX')
    .optional(),
  appAdsTxtVerified: z.boolean().optional(),
  umpConsentRequired: z.boolean().optional(),
  targetCountries: z.array(z.string().trim().toUpperCase().min(2).max(3)).max(50).optional(),
  mediationEnabled: z.literal(false).optional(),
  formats: z
    .object({
      banner: z.boolean().optional(),
      native: z.boolean().optional(),
      interstitial: z.boolean().optional(),
      // Hard safety lock: optional formats cannot be enabled until reviewed and approved
      appOpen: z.literal(false).optional(),
      rewarded: z.literal(false).optional(),
      rewardedInterstitial: z.literal(false).optional(),
    })
    .optional(),
  placements: z.object(placementInputShape).optional(),
  unitGroups: z
    .array(
      z.object({
        groupKey: z.string().trim().min(2).max(60),
        label: z.string().trim().min(2).max(100),
        androidBannerUnitId: z.string().trim().refine((v) => !v || adMobUnitIdRegex.test(v), 'Invalid unit ID').optional(),
        androidNativeUnitId: z.string().trim().refine((v) => !v || adMobUnitIdRegex.test(v), 'Invalid unit ID').optional(),
        androidInterstitialUnitId: z.string().trim().refine((v) => !v || adMobUnitIdRegex.test(v), 'Invalid unit ID').optional(),
        iosBannerUnitId: z.string().trim().refine((v) => !v || adMobUnitIdRegex.test(v), 'Invalid unit ID').optional(),
        iosNativeUnitId: z.string().trim().refine((v) => !v || adMobUnitIdRegex.test(v), 'Invalid unit ID').optional(),
        iosInterstitialUnitId: z.string().trim().refine((v) => !v || adMobUnitIdRegex.test(v), 'Invalid unit ID').optional(),
      })
    )
    .max(20)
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
          rewarded: z.string().trim().regex(adMobUnitIdRegex).optional(),
          rewardedInterstitial: z.string().trim().regex(adMobUnitIdRegex).optional(),
          appOpen: z.string().trim().regex(adMobUnitIdRegex).optional(),
        })
        .optional(),
      ios: z
        .object({
          appId: z.string().trim().regex(adMobAppIdRegex, 'Invalid iOS AdMob App ID'),
          banner: z.string().trim().regex(adMobUnitIdRegex, 'Invalid iOS Banner Unit ID'),
          native: z.string().trim().regex(adMobUnitIdRegex, 'Invalid iOS Native Unit ID'),
          interstitial: z.string().trim().regex(adMobUnitIdRegex, 'Invalid iOS Interstitial Unit ID'),
          rewarded: z.string().trim().regex(adMobUnitIdRegex).optional(),
          rewardedInterstitial: z.string().trim().regex(adMobUnitIdRegex).optional(),
          appOpen: z.string().trim().regex(adMobUnitIdRegex).optional(),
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

function buildPlacementsResponse(raw?: Partial<Record<AdPlacementKey, boolean>>) {
  const out = {} as Record<AdPlacementKey, boolean>;
  for (const key of AD_PLACEMENT_KEYS) {
    out[key] = Boolean(raw?.[key]);
  }
  return out;
}

/**
 * GET /api/ads/config
 * Safe public endpoint exposing only non-sensitive runtime placement & unit configuration.
 */
export async function getPublicAdConfig(_req: Request, res: Response): Promise<void> {
  const cfg = await getOrCreateAdConfig();
  const effectiveAdsEnabled = Boolean(cfg.adsEnabled) && !cfg.emergencyShutdown;

  res.status(200).json({
    success: true,
    data: {
      adsEnabled: effectiveAdsEnabled,
      emergencyShutdown: Boolean(cfg.emergencyShutdown),
      testPreviewMode: Boolean(cfg.testPreviewMode) && !cfg.emergencyShutdown,
      umpConsentRequired: cfg.umpConsentRequired !== false,
      targetCountries: Array.isArray(cfg.targetCountries) ? cfg.targetCountries : ['IN', 'US'],
      mediationEnabled: false,
      formats: {
        banner: Boolean(cfg.formats?.banner),
        native: Boolean(cfg.formats?.native),
        interstitial: Boolean(cfg.formats?.interstitial),
        appOpen: false,
        rewarded: false,
        rewardedInterstitial: false,
      },
      placements: buildPlacementsResponse(cfg.placements),
      unitGroups: cfg.unitGroups || [],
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
          rewarded: cfg.units?.android?.rewarded || OFFICIAL_GOOGLE_TEST_AD_UNITS.android.rewarded,
          rewardedInterstitial:
            cfg.units?.android?.rewardedInterstitial || OFFICIAL_GOOGLE_TEST_AD_UNITS.android.rewardedInterstitial,
          appOpen: cfg.units?.android?.appOpen || OFFICIAL_GOOGLE_TEST_AD_UNITS.android.appOpen,
        },
        ios: {
          banner: cfg.units?.ios?.banner || OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.banner,
          native: cfg.units?.ios?.native || OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.native,
          interstitial: cfg.units?.ios?.interstitial || OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.interstitial,
          rewarded: cfg.units?.ios?.rewarded || OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.rewarded,
          rewardedInterstitial:
            cfg.units?.ios?.rewardedInterstitial || OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.rewardedInterstitial,
          appOpen: cfg.units?.ios?.appOpen || OFFICIAL_GOOGLE_TEST_AD_UNITS.ios.appOpen,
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
  const [cfg, auditLogs] = await Promise.all([
    getOrCreateAdConfig(),
    AdminAuditLog.find({ action: { $in: ['AD_CONFIG_UPDATED', 'AD_EMERGENCY_SHUTDOWN'] } })
      .sort({ createdAt: -1 })
      .limit(25)
      .lean(),
  ]);

  res.status(200).json({
    success: true,
    data: {
      config: cfg,
      auditLogs,
      diagnostics: {
        officialTestUnits: OFFICIAL_GOOGLE_TEST_AD_UNITS,
        placementKeys: AD_PLACEMENT_KEYS,
        reportingConnected: Boolean(cfg.reportingConnected),
        reportingNote:
          'AdMob Reporting API is not connected yet. Real impressions and estimated revenue will appear here only once authorized AdMob reporting credentials are configured.',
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
          rewardedInterstitialLockedOff: true,
          mediationLockedOff: true,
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
    if (data.units || data.publisherId !== undefined || data.unitGroups) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN_DEMO_RESTRICTED',
          message: 'Modifying AdMob publisher or unit IDs is restricted to full administrators.',
        },
      });
      return;
    }
  }

  if (typeof data.emergencyShutdown === 'boolean') {
    cfg.emergencyShutdown = data.emergencyShutdown;
    if (data.emergencyShutdown) {
      cfg.adsEnabled = false;
    }
  }
  if (typeof data.adsEnabled === 'boolean' && !cfg.emergencyShutdown) {
    cfg.adsEnabled = data.adsEnabled;
  }
  if (typeof data.testPreviewMode === 'boolean') cfg.testPreviewMode = data.testPreviewMode;
  if (typeof data.publisherId === 'string') cfg.publisherId = data.publisherId;
  if (typeof data.appAdsTxtVerified === 'boolean') cfg.appAdsTxtVerified = data.appAdsTxtVerified;
  if (typeof data.umpConsentRequired === 'boolean') cfg.umpConsentRequired = data.umpConsentRequired;
  if (Array.isArray(data.targetCountries)) cfg.targetCountries = data.targetCountries;

  cfg.mediationEnabled = false;

  if (data.formats) {
    if (typeof data.formats.banner === 'boolean') cfg.formats.banner = data.formats.banner;
    if (typeof data.formats.native === 'boolean') cfg.formats.native = data.formats.native;
    if (typeof data.formats.interstitial === 'boolean') cfg.formats.interstitial = data.formats.interstitial;
    cfg.formats.appOpen = false;
    cfg.formats.rewarded = false;
    cfg.formats.rewardedInterstitial = false;
  }
  if (data.placements) {
    for (const key of AD_PLACEMENT_KEYS) {
      if (typeof data.placements[key] === 'boolean') {
        cfg.placements[key] = data.placements[key]!;
      }
    }
  }
  if (Array.isArray(data.unitGroups)) {
    cfg.unitGroups = data.unitGroups;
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
    action: data.emergencyShutdown ? 'AD_EMERGENCY_SHUTDOWN' : 'AD_CONFIG_UPDATED',
    targetEntity: 'AdConfig',
    targetId: cfg._id.toString(),
    details: {
      adsEnabled: cfg.adsEnabled,
      emergencyShutdown: cfg.emergencyShutdown,
      testPreviewMode: cfg.testPreviewMode,
      version: cfg.version,
    },
    ipAddress: req.ip || 'unknown',
  });

  res.status(200).json({ success: true, data: cfg });
}
