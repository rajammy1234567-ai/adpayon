import mongoose from 'mongoose';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { IUser, User, AdminAuditLog, AuthSession } from '../models';
import { hashPassword } from './passwordService';
import { normalizeIndianMobile, generateReferralCode } from '../controllers/auth.controller';

export const CLIENT_DEMO_ADMIN_MOBILE = '+919876500001';
export const CLIENT_DEMO_ADMIN_EMAIL = 'client.demo.admin@adpayon.test';

/**
 * Returns true ONLY when running in client_staging / staging AND connected to adpayon_client_staging.
 * Never returns true in production or against any other database.
 */
export function isClientStagingContext(dbNameOverride?: string): boolean {
  const isStagingEnv = env.APP_ENV === 'client_staging' || env.APP_ENV === 'staging';
  const activeDb = dbNameOverride || mongoose.connection.db?.databaseName;
  return isStagingEnv && activeDb === 'adpayon_client_staging';
}

/**
 * Identifies whether a user record is a restricted Client Demo Admin.
 */
export function isDemoAdminUser(
  user?: Pick<IUser, 'role' | 'status' | 'mobile' | 'metadata'> | null
): boolean {
  if (!user || user.role !== 'ADMIN') return false;
  return (
    user.metadata?.accountType === 'CLIENT_DEMO_ADMIN' &&
    user.metadata?.isDemoAdmin === true
  );
}

/**
 * Strictly gates password-only admin login (no OTP) to:
 * 1. client_staging / staging environment + adpayon_client_staging database
 * 2. Active ADMIN account matching the exact designated demo mobile
 * 3. Explicit CLIENT_DEMO_ADMIN + isDemoAdmin + demoPasswordOnly metadata flags
 */
export function isClientDemoPasswordOnlyAllowed(
  user: Pick<IUser, 'role' | 'status' | 'mobile' | 'metadata'>,
  dbNameOverride?: string
): boolean {
  if (!isClientStagingContext(dbNameOverride)) {
    return false;
  }
  if (user.role !== 'ADMIN' || user.status !== 'ACTIVE') {
    return false;
  }
  if (user.mobile !== CLIENT_DEMO_ADMIN_MOBILE) {
    return false;
  }
  return (
    user.metadata?.accountType === 'CLIENT_DEMO_ADMIN' &&
    user.metadata?.isDemoAdmin === true &&
    user.metadata?.demoPasswordOnly === true
  );
}

const DEMO_ADMIN_ALLOWED_GET_PATTERNS: RegExp[] = [
  /^\/admin\/auth\/me$/,
  /^\/admin\/metrics$/,
  /^\/admin\/users$/,
  /^\/admin\/campaigns(\/[a-zA-Z0-9_-]+)?$/,
  /^\/admin\/tasks(\/completions|\/[a-zA-Z0-9_-]+)?$/,
  /^\/admin\/categories$/,
  /^\/admin\/offers(\/[a-zA-Z0-9_-]+)?$/,
  /^\/admin\/offer-submissions$/,
  /^\/admin\/offer18\/offers$/,
  /^\/admin\/news$/,
  /^\/admin\/videos$/,
  /^\/admin\/banners$/,
  /^\/admin\/meetings(\/[a-zA-Z0-9_-]+)?$/,
  /^\/admin\/shopping\/(merchants|claims)$/,
  /^\/admin\/play-earn\/(configs|attempts)$/,
  /^\/admin\/attendance\/(records|settings)$/,
  /^\/admin\/referrals\/(overview|users|ledger|policy)$/,
  /^\/admin\/referrals\/users\/[a-zA-Z0-9_-]+\/network$/,
  /^\/admin\/ranks\/policy$/,
  /^\/admin\/withdrawals$/,
  /^\/admin\/redemption-policy$/,
  /^\/admin\/ads\/config$/,
  /^\/admin\/config$/,
  /^\/admin\/notifications(\/provider\/status|\/[a-zA-Z0-9_-]+)?$/,
  /^\/admin\/advertisers(\/[a-zA-Z0-9_-]+\/ledger)?$/,
  /^\/admin\/recharges$/,
  /^\/admin\/social-media\/(tasks|submissions|audit-logs)$/,
  /^\/admin\/offer18\/(settings|status|offers|imported|conversions|reconciliation)$/,
  /^\/admin\/academy\/courses$/,
  /^\/admin\/marketing-materials$/,
  /^\/admin\/support\/tickets$/,
  /^\/admin\/financial-catalogue\/(products|leads)$/,
];

const DEMO_ADMIN_ALLOWED_MUTATIONS: Array<{ method: string; pattern: RegExp }> = [
  // Auth
  { method: 'POST', pattern: /^\/admin\/auth\/logout$/ },
  // Media Uploads
  { method: 'POST', pattern: /^\/admin\/uploads\/media$/ },
  // Sponsored Banners & Home Top Banners
  { method: 'POST', pattern: /^\/admin\/banners$/ },
  { method: 'PUT', pattern: /^\/admin\/banners\/[a-zA-Z0-9_-]+$/ },
  { method: 'DELETE', pattern: /^\/admin\/banners\/[a-zA-Z0-9_-]+$/ },
  // Videos & Video Wall
  { method: 'POST', pattern: /^\/admin\/videos$/ },
  { method: 'PUT', pattern: /^\/admin\/videos\/[a-zA-Z0-9_-]+$/ },
  { method: 'DELETE', pattern: /^\/admin\/videos\/[a-zA-Z0-9_-]+$/ },
  // Curated News Content
  { method: 'POST', pattern: /^\/admin\/news$/ },
  { method: 'PATCH', pattern: /^\/admin\/news\/[a-zA-Z0-9_-]+$/ },
  { method: 'POST', pattern: /^\/admin\/news\/[a-zA-Z0-9_-]+\/(publish|unpublish)$/ },
  { method: 'DELETE', pattern: /^\/admin\/news\/[a-zA-Z0-9_-]+$/ },
  // Offers & Tasks
  { method: 'POST', pattern: /^\/admin\/offers$/ },
  { method: 'PUT', pattern: /^\/admin\/offers\/[a-zA-Z0-9_-]+$/ },
  { method: 'DELETE', pattern: /^\/admin\/offers\/[a-zA-Z0-9_-]+$/ },
  { method: 'POST', pattern: /^\/admin\/offer18\/import$/ },
  { method: 'POST', pattern: /^\/admin\/tasks$/ },
  { method: 'PATCH', pattern: /^\/admin\/tasks\/[a-zA-Z0-9_-]+$/ },
  { method: 'POST', pattern: /^\/admin\/tasks\/[a-zA-Z0-9_-]+\/(publish|pause|expire)$/ },
  // Categories
  { method: 'POST', pattern: /^\/admin\/categories$/ },
  { method: 'PUT', pattern: /^\/admin\/categories\/[a-zA-Z0-9_-]+$/ },
  { method: 'DELETE', pattern: /^\/admin\/categories\/[a-zA-Z0-9_-]+$/ },
  // Campaigns (note: reveal-secret is NOT in this allowlist)
  { method: 'POST', pattern: /^\/admin\/campaigns$/ },
  { method: 'PATCH', pattern: /^\/admin\/campaigns\/[a-zA-Z0-9_-]+$/ },
  // Cashback & Store Content
  { method: 'POST', pattern: /^\/admin\/shopping\/merchants$/ },
  { method: 'PUT', pattern: /^\/admin\/shopping\/merchants\/[a-zA-Z0-9_-]+$/ },
  { method: 'DELETE', pattern: /^\/admin\/shopping\/merchants\/[a-zA-Z0-9_-]+$/ },
  // Play & Earn Content
  { method: 'PUT', pattern: /^\/admin\/play-earn\/configs\/[a-zA-Z0-9_-]+$/ },
  // Advertisement Placeholders & Preview Settings (real Google Ads & AdMob unit mutations blocked in controller)
  { method: 'PUT', pattern: /^\/admin\/ads\/config$/ },
];

/**
 * Enforces explicit allowlist RBAC for the staging Client Demo Admin:
 * - Allows viewing analytics, users, referrals, wallets, completions, and managing staging content
 *   (banners, videos, news, offers, tasks, categories, campaigns, cashback, play-earn, ad placeholders).
 * - Strictly blocks real payouts, manual wallet/reward reviews & reversals, policy changes,
 *   API secrets, security settings, administrator management, and audit logs.
 */
export function isDemoAdminRouteAllowed(
  method: string,
  rawPath: string
): { allowed: boolean; reason?: string } {
  const upperMethod = method.toUpperCase();
  const cleanPath = rawPath.split('?')[0].replace(/^\/api(?=\/)/, '').replace(/\/+$/, '') || '/';

  if (upperMethod === 'GET') {
    if (DEMO_ADMIN_ALLOWED_GET_PATTERNS.some((pattern) => pattern.test(cleanPath))) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason: 'This administrative resource is restricted to full administrators.',
    };
  }

  const isAllowedMutation = DEMO_ADMIN_ALLOWED_MUTATIONS.some(
    (entry) => entry.method === upperMethod && entry.pattern.test(cleanPath)
  );
  if (isAllowedMutation) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'This action is restricted for the Client Demo Admin. Real payouts, wallet/reward approvals, policy changes, secrets, and security settings require a full administrator.',
  };
}

/**
 * Idempotently provisions the dedicated staging-only Client Demo Admin account
 * in adpayon_client_staging on server startup ONLY if:
 * 1. Running in client_staging + adpayon_client_staging
 * 2. The account does NOT already exist (never overwrites existing credentials)
 * 3. An independent STAGING_DEMO_ADMIN_PASSWORD (>= 12 chars) is explicitly configured
 */
export async function ensureStagingClientDemoAdmin(): Promise<void> {
  if (!isClientStagingContext()) {
    return;
  }

  const existing = await User.findOne({ mobile: CLIENT_DEMO_ADMIN_MOBILE }).select('_id');
  if (existing) {
    logger.info({ mobile: CLIENT_DEMO_ADMIN_MOBILE }, 'Existing Client Demo Admin preserved on startup (credentials not overwritten).');
    return;
  }

  const independentPassword = process.env.STAGING_DEMO_ADMIN_PASSWORD?.trim();
  if (!independentPassword || independentPassword.length < 12) {
    logger.info('Skipping startup Client Demo Admin creation (no independent STAGING_DEMO_ADMIN_PASSWORD configured).');
    return;
  }

  const passwordHash = await hashPassword(independentPassword);
  await User.create({
    mobile: CLIENT_DEMO_ADMIN_MOBILE,
    email: CLIENT_DEMO_ADMIN_EMAIL,
    name: 'Client Demo Reviewer (Admin)',
    passwordHash,
    role: 'ADMIN',
    status: 'ACTIVE',
    referralCode: 'ADPDEMOADM',
    metadata: {
      accountType: 'CLIENT_DEMO_ADMIN',
      isDemoAdmin: true,
      demoPasswordOnly: true,
    },
  });
  logger.info({ mobile: CLIENT_DEMO_ADMIN_MOBILE }, 'Provisioned staging-only Client Demo Admin account from independent secret.');
}

/**
 * Protected, idempotent Owner Super-Admin setup / one-time password recovery
 * controlled strictly via server-side environment variables (OWNER_ADMIN_MOBILE, OWNER_ADMIN_PASSWORD).
 * - Never deletes customer accounts, wallets, referrals, or content.
 * - Never overwrites an existing admin password unless OWNER_ADMIN_RECOVERY_MODE=reset_password.
 * - Never prints passwords or OTPs in logs.
 */
export async function ensureOwnerAdminFromEnv(): Promise<void> {
  const rawMobile = env.OWNER_ADMIN_MOBILE?.trim();
  const rawPassword = env.OWNER_ADMIN_PASSWORD;
  if (!rawMobile || !rawPassword) {
    return;
  }
  if (rawPassword.length < 12) {
    logger.warn('Skipping OWNER_ADMIN setup: OWNER_ADMIN_PASSWORD must be at least 12 characters.');
    return;
  }

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(rawMobile);
  } catch {
    logger.warn('Skipping OWNER_ADMIN setup: OWNER_ADMIN_MOBILE is not a valid Indian mobile number.');
    return;
  }

  const displayName = env.OWNER_ADMIN_NAME?.trim() || 'ADPAYON Super Admin';
  const existing = await User.findOne({ mobile: normalizedMobile });

  if (!existing) {
    const passwordHash = await hashPassword(rawPassword);
    let referralCode = generateReferralCode();
    while (await User.findOne({ referralCode })) {
      referralCode = generateReferralCode();
    }

    const created = await User.create({
      mobile: normalizedMobile,
      name: displayName,
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      mobileVerified: true,
      mobileVerifiedAt: new Date(),
      referralCode,
      sponsorId: null,
      ancestors: [],
      directReferralsCount: 0,
      metadata: {
        language: 'en',
        kycStatus: 'VERIFIED',
        accountType: 'OWNER_ADMIN',
        isDemoAdmin: false,
        demoPasswordOnly: false,
      },
    });

    await AdminAuditLog.create({
      adminId: created._id,
      action: 'OWNER_ADMIN_BOOTSTRAPPED',
      targetEntity: 'User',
      targetId: created._id.toString(),
      details: { mobileMasked: `${normalizedMobile.slice(0, 4)}••••${normalizedMobile.slice(-2)}` },
      ipAddress: '127.0.0.1',
    });

    logger.info(
      { mobileMasked: `${normalizedMobile.slice(0, 4)}••••${normalizedMobile.slice(-2)}` },
      'Bootstrapped Owner Super-Admin account from server environment.'
    );
    return;
  }

  if (env.OWNER_ADMIN_RECOVERY_MODE === 'reset_password') {
    existing.passwordHash = await hashPassword(rawPassword);
    existing.role = 'ADMIN';
    existing.status = 'ACTIVE';
    existing.mobileVerified = true;
    if (!existing.mobileVerifiedAt) {
      existing.mobileVerifiedAt = new Date();
    }
    if (displayName) {
      existing.name = displayName;
    }
    existing.metadata = {
      ...(existing.metadata || {}),
      accountType: 'OWNER_ADMIN',
      isDemoAdmin: false,
      demoPasswordOnly: false,
    };
    await existing.save();
    await AuthSession.updateMany({ userId: existing._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    await User.updateOne({ _id: existing._id }, { $inc: { sessionVersion: 1 } });

    await AdminAuditLog.create({
      adminId: existing._id,
      action: 'OWNER_ADMIN_PASSWORD_RECOVERED',
      targetEntity: 'User',
      targetId: existing._id.toString(),
      details: { mobileMasked: `${normalizedMobile.slice(0, 4)}••••${normalizedMobile.slice(-2)}` },
      ipAddress: '127.0.0.1',
    });

    logger.info(
      { mobileMasked: `${normalizedMobile.slice(0, 4)}••••${normalizedMobile.slice(-2)}` },
      'Recovered Owner Super-Admin credentials via OWNER_ADMIN_RECOVERY_MODE=reset_password.'
    );
  }
}
