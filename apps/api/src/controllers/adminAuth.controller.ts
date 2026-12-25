import { Request, Response } from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User, IUser, AdminAuditLog, AuthSecurityEvent, SUB_ADMIN_PERMISSIONS } from '../models';
import { hashPassword, verifyPassword } from '../services/passwordService';
import {
  CLIENT_DEMO_ADMIN_EMAIL,
  CLIENT_DEMO_ADMIN_MOBILE,
  isClientDemoPasswordOnlyAllowed,
  isClientStagingContext,
  isDemoAdminUser,
} from '../services/stagingDemoAdmin';
import { createAndSendOtp, verifyOtpChallenge } from '../services/otpService';
import { createAuthSession, revokeAuthSessionByToken } from '../services/tokenService';
import { normalizeIndianMobile, sanitizeUser } from './auth.controller';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { env } from '../config/env';
import { logger } from '../config/logger';

const adminLoginSchema = z.object({
  mobile: z.string().trim(),
  password: z.string().min(1, 'Password is required'),
});

const adminMfaVerifySchema = z.object({
  mfaSessionToken: z.string().trim().min(20, 'Valid MFA session token is required'),
  otp: z.string().trim().length(6, 'Verification code must be 6 digits'),
});

interface MfaChallengePayload {
  userId: string;
  role: string;
  purpose: 'ADMIN_MFA_CHALLENGE';
}

/**
 * Strict Security Guard for Staging Admin MFA:
 * Permits in-portal test 2FA OTP delivery strictly for client-staging environment and database,
 * bounded by a MANDATORY, NON-EMPTY operator-approved allowlist (STAGING_ADMIN_MOBILES).
 * Rejects wildcards (*) and unrestricted mobile access.
 * Must verify password first before this is even evaluated.
 */
export function isStagingAdminMfaAllowed(mobile: string, dbNameOverride?: string): boolean {
  const isStagingEnv = env.APP_ENV === 'client_staging' || env.APP_ENV === 'staging';
  const activeDb = dbNameOverride || mongoose.connection.db?.databaseName;
  const isStagingDb = activeDb === 'adpayon_client_staging';
  if (!isStagingEnv || !isStagingDb) {
    return false;
  }
  const configured = env.STAGING_ADMIN_MOBILES?.trim();
  if (!configured || configured.length === 0) {
    return false;
  }
  if (configured.includes('*') || configured.toUpperCase().includes('ALL')) {
    logger.warn('Wildcard in STAGING_ADMIN_MOBILES is strictly prohibited. Refusing in-portal admin MFA OTP.');
    return false;
  }
  const normalize10 = (num: string) => {
    const digits = num.replace(/\D/g, '');
    return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  };

  const target = normalize10(mobile);
  const allowlist = configured
    .split(',')
    .map((m) => normalize10(m.trim()))
    .filter(Boolean);

  if (allowlist.length === 0) {
    return false;
  }
  return allowlist.includes(target);
}

/**
 * Sanitizes admin user object with role and permissions metadata.
 */
function sanitizeAdminProfile(user: IUser) {
  const base = sanitizeUser(user);
  const demoAdmin = isDemoAdminUser(user);
  return {
    ...base,
    role: user.role,
    subAdminPermissions: demoAdmin ? [] : user.subAdminPermissions || [],
    isDemoAdmin: demoAdmin,
    permissions: demoAdmin
      ? [
          'admin:preview',
          'dashboard:read',
          'users:read',
          'wallets:read',
          'referrals:read',
          'content:manage',
          'banners:manage',
          'videos:manage',
          'news:manage',
          'offers:manage',
          'tasks:manage',
          'categories:manage',
          'campaigns:manage',
          'cashback:manage',
          'play-earn:manage',
          'ads:preview',
        ]
      : [
          'admin:read',
          'admin:write',
          'campaigns:manage',
          'tasks:manage',
          'tasks:review',
          'audit:read',
        ],
  };
}

/**
 * POST /api/admin/auth/login
 * Step 1 of Admin Authentication: Verifies credentials, verifies ADMIN role,
 * and initiates an MFA challenge.
 */
export async function loginAdmin(req: Request, res: Response): Promise<void> {
  const parsed = adminLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const { mobile, password } = parsed.data;

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(mobile);
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MOBILE', message: err.message },
    });
    return;
  }

  // 1. Fetch user by normalized mobile including passwordHash
  const user = await User.findOne({ mobile: normalizedMobile }).select('+passwordHash');
  if (!user) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid administrative mobile or password' },
    });
    return;
  }

  // 2. Strict ADMIN or SUB_ADMIN role verification
  if (user.role !== 'ADMIN' && user.role !== 'SUB_ADMIN') {
    logger.warn({ mobile: normalizedMobile, role: user.role, ip: req.ip }, 'SECURITY ALERT: Non-admin attempted admin login');
    await AuthSecurityEvent.create({
      userId: user._id,
      eventType: 'LOGIN_FAILURE',
      mobile: user.mobile,
      ipAddress: req.ip || 'unknown',
      userAgent: req.headers['user-agent'] || 'unknown',
      metadata: { attemptedRole: 'ADMIN', actualRole: user.role, reason: 'Unauthorized admin dashboard login attempt' },
    });

    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Access denied: User does not possess administrative privileges' },
    });
    return;
  }

  // 3. Status verification
  if (user.status !== 'ACTIVE') {
    res.status(403).json({
      success: false,
      error: { code: 'ACCOUNT_INACTIVE', message: `Admin account is currently ${user.status.toLowerCase()}` },
    });
    return;
  }

  // 4. Verify password with Argon2id
  const isMatch = await verifyPassword(user.passwordHash, password);
  if (!isMatch) {
    logger.warn({ mobile: normalizedMobile, ip: req.ip }, 'SECURITY ALERT: Failed admin password verification');
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid administrative mobile or password' },
    });
    return;
  }

  // 4b. Local sandbox-only direct password login (strictly disabled in production/staging)
  const activeDbName = mongoose.connection.db?.databaseName;
  const isLocalSandbox =
    env.NODE_ENV === 'sandbox' &&
    env.APP_ENV !== 'production' &&
    env.APP_ENV !== 'client_staging' &&
    env.APP_ENV !== 'staging' &&
    activeDbName === 'adpayon_sandbox';

  let isStagingOwnerDirectLogin = false;

  if (
    process.env.STAGING_OWNER_PASSWORD_ONLY === 'true' &&
    env.APP_ENV === 'client_staging' &&
    activeDbName === 'adpayon_client_staging' &&
    user.metadata?.accountType === 'OWNER_ADMIN' &&
    user.metadata?.isDemoAdmin !== true &&
    env.OWNER_ADMIN_MOBILE
  ) {
    try {
      isStagingOwnerDirectLogin =
        normalizedMobile === normalizeIndianMobile(env.OWNER_ADMIN_MOBILE);
    } catch {
      isStagingOwnerDirectLogin = false;
    }
  }

  if (isLocalSandbox || isStagingOwnerDirectLogin || isClientDemoPasswordOnlyAllowed(user)) {
    const ipAddress = req.ip || '127.0.0.1';
    const userAgent = req.headers['user-agent'] || (isLocalSandbox ? 'AdpayonSandboxAdmin' : 'AdpayonClientDemoAdmin');
    const session = await createAuthSession(user._id, user.role, user.mobile!, userAgent, ipAddress);

    await AdminAuditLog.create({
      adminId: user._id,
      action: isStagingOwnerDirectLogin ? 'ADMIN_OWNER_DIRECT_LOGIN_SUCCESS' : isLocalSandbox ? 'ADMIN_SANDBOX_DIRECT_LOGIN_SUCCESS' : 'ADMIN_DEMO_LOGIN_SUCCESS',
      targetEntity: 'AdminSession',
      targetId: user._id.toString(),
      details: { ip: ipAddress, userAgent, sandboxDirectLogin: isLocalSandbox, ownerDirectLogin: isStagingOwnerDirectLogin, demoPasswordOnly: !isLocalSandbox && !isStagingOwnerDirectLogin },
      ipAddress,
    });

    res.status(200).json({
      success: true,
      data: {
        mfaRequired: false,
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        admin: sanitizeAdminProfile(user),
      },
    });
    return;
  }

  // 5. Generate short-lived MFA challenge token (valid 5 minutes)
  const challengePayload: MfaChallengePayload = {
    userId: user._id.toString(),
    role: user.role,
    purpose: 'ADMIN_MFA_CHALLENGE',
  };

  const mfaSessionToken = jwt.sign(challengePayload, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: '5m',
    issuer: 'adpayon-admin-api',
  });

  // 6. Dispatch 2FA OTP to registered admin mobile using isolated ADMIN_MFA purpose
  const otpResult = await createAndSendOtp(user.mobile!, 'ADMIN_MFA', req.ip);
  if (!otpResult.success) {
    const isRateLimited =
      otpResult.errorCode === 'OTP_COOLDOWN_ACTIVE' ||
      otpResult.errorCode === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
      otpResult.errorCode === 'OTP_DAILY_LIMIT_EXCEEDED' ||
      otpResult.errorCode === 'OTP_IN_FLIGHT';

    if (isRateLimited && otpResult.retryAfterSeconds) {
      res.setHeader('Retry-After', String(otpResult.retryAfterSeconds));
    }

    logger.warn(
      { mobileMasked: `${user.mobile!.slice(0, 4)}••••${user.mobile!.slice(-2)}`, code: otpResult.errorCode },
      'Admin 2FA OTP dispatch blocked or unavailable'
    );
    res.status(isRateLimited ? 429 : 503).json({
      success: false,
      error: {
        code: otpResult.errorCode || 'SMS_PROVIDER_UNAVAILABLE',
        message: otpResult.error || 'Failed to dispatch verification code',
        ...(otpResult.retryAfterSeconds ? { retryAfterSeconds: otpResult.retryAfterSeconds } : {}),
      },
    });
    return;
  }

  // Mask mobile for security display (e.g., +91 ••••• ••210)
  const maskedMobile = (user.mobile || '').replace(/(\+\d{2})(\d{5})(\d{3})(\d{2})/, '$1 ••••• ••$4');
  const canDiscloseAdminMfa = isStagingAdminMfaAllowed(user.mobile!);

  res.status(200).json({
    success: true,
    data: {
      mfaRequired: true,
      mfaSessionToken,
      maskedMobile,
      message: 'MFA challenge initiated. Please enter the 6-digit code sent to your registered mobile.',
      ...(canDiscloseAdminMfa && otpResult.rawOtp ? { testOtp: otpResult.rawOtp } : {}),
    },
  });
}

/**
 * POST /api/admin/auth/mfa-verify
 * Step 2 of Admin Authentication: Verifies MFA OTP and issues full admin session tokens.
 */
export async function verifyAdminMfa(req: Request, res: Response): Promise<void> {
  const parsed = adminMfaVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const { mfaSessionToken, otp } = parsed.data;

  // 1. Decode and verify MFA challenge token
  let decoded: MfaChallengePayload;
  try {
    decoded = jwt.verify(mfaSessionToken, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
      issuer: 'adpayon-admin-api',
    }) as MfaChallengePayload;
  } catch (err: any) {
    res.status(401).json({
      success: false,
      error: { code: 'MFA_CHALLENGE_EXPIRED', message: 'MFA session challenge has expired or is invalid. Please log in again.' },
    });
    return;
  }

  if (decoded.purpose !== 'ADMIN_MFA_CHALLENGE' || decoded.role !== 'ADMIN') {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Invalid MFA challenge context' },
    });
    return;
  }

  // 2. Fetch admin user from DB
  const user = await User.findById(decoded.userId);
  if (!user || user.role !== 'ADMIN' || user.status !== 'ACTIVE') {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Administrator account inactive or unverified' },
    });
    return;
  }

  // 3. Verify OTP challenge bound strictly to ADMIN_MFA purpose
  const otpResult = await verifyOtpChallenge(user.mobile!, otp, 'ADMIN_MFA', req.ip);
  if (!otpResult.success) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MFA_OTP', message: otpResult.reason || 'Invalid or expired 2FA verification code' },
    });
    return;
  }

  // 4. Create authentic administrative session
  const ipAddress = req.ip || '127.0.0.1';
  const userAgent = req.headers['user-agent'] || 'AdpayonAdminPortal';
  const session = await createAuthSession(user._id, user.role, user.mobile!, userAgent, ipAddress);

  // 5. Append-only Admin Audit Logging
  await AdminAuditLog.create({
    adminId: user._id,
    action: 'ADMIN_LOGIN_SUCCESS',
    targetEntity: 'AdminSession',
    targetId: user._id.toString(),
    details: { ip: ipAddress, userAgent },
    ipAddress,
  });

  res.status(200).json({
    success: true,
    data: {
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      admin: sanitizeAdminProfile(user),
    },
  });
}

/**
 * POST /api/admin/auth/logout
 * Revokes active admin session.
 */
export async function logoutAdmin(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { refreshToken } = req.body;
  if (refreshToken && typeof refreshToken === 'string') {
    await revokeAuthSessionByToken(refreshToken);
  }

  if (req.user) {
    await AdminAuditLog.create({
      adminId: req.user._id,
      action: 'ADMIN_LOGOUT',
      targetEntity: 'AdminSession',
      targetId: req.user._id.toString(),
      details: { ip: req.ip },
      ipAddress: req.ip || '127.0.0.1',
    });
  }

  res.status(200).json({
    success: true,
    message: 'Admin session terminated successfully',
  });
}

/**
 * GET /api/admin/auth/me
 * Retrieves current admin profile and privileges.
 */
export async function getAdminProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = req.user!;
  res.status(200).json({
    success: true,
    data: {
      admin: sanitizeAdminProfile(user),
    },
  });
}

const updateAdminMobileSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newMobile: z.string().trim(),
});

/**
 * PUT /api/admin/auth/admin-mobile
 * Allows an authenticated full Owner/Super-Admin (never Demo Admin) to configure
 * their actual registered administrator mobile number after password re-verification.
 */
export async function updateAdminMobile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = updateAdminMobileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(parsed.data.newMobile);
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MOBILE', message: err.message },
    });
    return;
  }

  const adminUser = await User.findById(req.user!._id).select('+passwordHash');
  if (!adminUser || adminUser.role !== 'ADMIN' || adminUser.status !== 'ACTIVE') {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Administrator account inactive or unauthorized' },
    });
    return;
  }

  const isPasswordValid = await verifyPassword(adminUser.passwordHash, parsed.data.currentPassword);
  if (!isPasswordValid) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Current password verification failed' },
    });
    return;
  }

  const conflict = await User.findOne({ mobile: normalizedMobile, _id: { $ne: adminUser._id } });
  if (conflict) {
    res.status(409).json({
      success: false,
      error: { code: 'MOBILE_EXISTS', message: 'This mobile number is already associated with another account' },
    });
    return;
  }

  const previousMobile = adminUser.mobile;
  adminUser.mobile = normalizedMobile;
  await adminUser.save();

  await AdminAuditLog.create({
    adminId: adminUser._id,
    action: 'ADMIN_MOBILE_UPDATED',
    targetEntity: 'User',
    targetId: adminUser._id.toString(),
    details: {
      previousMobileMasked: previousMobile ? `${previousMobile.slice(0, 4)}••••${previousMobile.slice(-2)}` : null,
      newMobileMasked: `${normalizedMobile.slice(0, 4)}••••${normalizedMobile.slice(-2)}`,
    },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    message: 'Administrator mobile number updated successfully.',
    data: { admin: sanitizeAdminProfile(adminUser) },
  });
}

const provisionDemoAdminSchema = z.object({
  password: z.string().min(12, 'Demo admin password must be at least 12 characters'),
  name: z.string().trim().min(2).max(100).optional(),
});

/**
 * POST /api/admin/staging/demo-admin
 * Staging-only endpoint (Owner/Full Admin only) to create or rotate the designated
 * Client Demo Admin account in adpayon_client_staging without exposing secrets in Git.
 */
export async function provisionStagingDemoAdmin(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!isClientStagingContext()) {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Demo admin provisioning is strictly restricted to client_staging.' },
    });
    return;
  }

  const parsed = provisionDemoAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const displayName = parsed.data.name || 'Client Demo Reviewer (Admin)';

  let demoAdmin = await User.findOne({ mobile: CLIENT_DEMO_ADMIN_MOBILE });
  if (!demoAdmin) {
    demoAdmin = await User.create({
      mobile: CLIENT_DEMO_ADMIN_MOBILE,
      email: CLIENT_DEMO_ADMIN_EMAIL,
      name: displayName,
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
  } else {
    demoAdmin.name = displayName;
    demoAdmin.email = CLIENT_DEMO_ADMIN_EMAIL;
    demoAdmin.passwordHash = passwordHash;
    demoAdmin.role = 'ADMIN';
    demoAdmin.status = 'ACTIVE';
    demoAdmin.metadata = {
      ...(demoAdmin.metadata || {}),
      accountType: 'CLIENT_DEMO_ADMIN',
      isDemoAdmin: true,
      demoPasswordOnly: true,
    };
    await demoAdmin.save();
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'PROVISION_STAGING_DEMO_ADMIN',
    targetEntity: 'User',
    targetId: demoAdmin._id.toString(),
    details: { mobile: CLIENT_DEMO_ADMIN_MOBILE, isDemoAdmin: true },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    data: {
      admin: sanitizeAdminProfile(demoAdmin),
    },
  });
}

const authorizeClientAdminSchema = z.object({
  mobile: z.string().trim(),
  password: z.string().min(12, 'Administrator password must be at least 12 characters'),
  name: z.string().trim().min(2).max(100),
  email: z.string().email().optional(),
});

/**
 * POST /api/admin/auth/client-admins
 * Authenticated Owner/Full Admin endpoint to authorize or update a Client Admin account.
 * Client Admin accounts created here ALWAYS require real SMS ADMIN_MFA on login (never password-only).
 */
export async function authorizeClientAdmin(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = authorizeClientAdminSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(parsed.data.mobile);
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MOBILE', message: err.message },
    });
    return;
  }

  if (normalizedMobile === CLIENT_DEMO_ADMIN_MOBILE) {
    res.status(400).json({
      success: false,
      error: {
        code: 'RESERVED_DEMO_MOBILE',
        message: 'This mobile number is reserved for the staging preview demo account.',
      },
    });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.password);
  let adminUser = await User.findOne({ mobile: normalizedMobile });

  if (!adminUser) {
    const referralCode = `ADM${Date.now().toString(36).toUpperCase().slice(-6)}`;
    adminUser = await User.create({
      mobile: normalizedMobile,
      ...(parsed.data.email ? { email: parsed.data.email.toLowerCase() } : {}),
      name: parsed.data.name,
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      mobileVerified: true,
      mobileVerifiedAt: new Date(),
      referralCode,
      metadata: {
        language: 'en',
        kycStatus: 'VERIFIED',
        accountType: 'CLIENT_ADMIN',
        isDemoAdmin: false,
        demoPasswordOnly: false,
      },
    });
  } else {
    adminUser.name = parsed.data.name;
    if (parsed.data.email) adminUser.email = parsed.data.email.toLowerCase();
    adminUser.passwordHash = passwordHash;
    adminUser.role = 'ADMIN';
    adminUser.status = 'ACTIVE';
    adminUser.mobileVerified = true;
    if (!adminUser.mobileVerifiedAt) adminUser.mobileVerifiedAt = new Date();
    adminUser.metadata = {
      ...(adminUser.metadata || {}),
      accountType: 'CLIENT_ADMIN',
      isDemoAdmin: false,
      demoPasswordOnly: false,
    };
    await adminUser.save();
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'AUTHORIZE_CLIENT_ADMIN',
    targetEntity: 'User',
    targetId: adminUser._id.toString(),
    details: {
      mobileMasked: `${normalizedMobile.slice(0, 4)}••••${normalizedMobile.slice(-2)}`,
      mfaEnforced: true,
    },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    message: 'Client administrator authorized with mandatory SMS MFA.',
    data: { admin: sanitizeAdminProfile(adminUser) },
  });
}

// ======================= SCOPED SUB-ADMIN MANAGEMENT (SUPER ADMIN ONLY) =======================

const subAdminCreateSchema = z.object({
  mobile: z.string().trim().min(10).max(16),
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal('')),
  password: z.string().min(8).max(100),
  permissions: z.array(z.enum(SUB_ADMIN_PERMISSIONS)).min(1),
});

export async function listSubAdmins(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const subs = await User.find({ role: 'SUB_ADMIN' })
    .select('_id name mobile email status role subAdminPermissions createdAt')
    .sort({ createdAt: -1 })
    .lean();

  res.status(200).json({
    success: true,
    data: {
      availablePermissions: [...SUB_ADMIN_PERMISSIONS],
      subAdmins: subs.map((s) => ({
        id: s._id.toString(),
        name: s.name,
        mobile: s.mobile,
        email: s.email || '',
        status: s.status,
        role: s.role,
        subAdminPermissions: s.subAdminPermissions || [],
        createdAt: s.createdAt,
      })),
    },
  });
}

export async function createOrUpdateSubAdmin(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = subAdminCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid sub-admin payload' },
    });
    return;
  }

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(parsed.data.mobile);
  } catch (err: any) {
    res.status(400).json({ success: false, error: { code: 'INVALID_MOBILE', message: err.message } });
    return;
  }

  const existing = await User.findOne({ mobile: normalizedMobile });
  if (existing && existing.role === 'ADMIN') {
    res.status(409).json({
      success: false,
      error: { code: 'CANNOT_DOWNGRADE_ADMIN', message: 'Cannot convert a Super Admin account into Sub-Admin.' },
    });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const perms = Array.from(new Set(parsed.data.permissions));

  let subUser = existing;
  if (!subUser) {
    const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
    subUser = await User.create({
      mobile: normalizedMobile,
      ...(parsed.data.email ? { email: parsed.data.email.toLowerCase() } : {}),
      name: parsed.data.name,
      passwordHash,
      role: 'SUB_ADMIN',
      subAdminPermissions: perms,
      status: 'ACTIVE',
      mobileVerified: true,
      mobileVerifiedAt: new Date(),
      referralCode: `SUBADM${suffix}`,
      metadata: { language: 'en', accountType: 'SUB_ADMIN' },
    });
  } else {
    subUser.name = parsed.data.name;
    if (parsed.data.email) subUser.email = parsed.data.email.toLowerCase();
    subUser.passwordHash = passwordHash;
    subUser.role = 'SUB_ADMIN';
    subUser.subAdminPermissions = perms;
    subUser.status = 'ACTIVE';
    await subUser.save();
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'SUB_ADMIN_PROVISIONED',
    targetEntity: 'User',
    targetId: subUser._id.toString(),
    details: { subAdminPermissions: perms, status: subUser.status },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(201).json({
    success: true,
    data: {
      subAdmin: {
        id: subUser._id.toString(),
        name: subUser.name,
        mobile: subUser.mobile,
        role: subUser.role,
        status: subUser.status,
        subAdminPermissions: subUser.subAdminPermissions,
      },
    },
  });
}

export async function updateSubAdminPermissions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid Sub-Admin ID' } });
    return;
  }
  const schema = z.object({
    permissions: z.array(z.enum(SUB_ADMIN_PERMISSIONS)).optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Invalid update payload' } });
    return;
  }

  const user = await User.findOne({ _id: id, role: 'SUB_ADMIN' });
  if (!user) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Sub-Admin not found' } });
    return;
  }

  if (parsed.data.permissions !== undefined) {
    user.subAdminPermissions = Array.from(new Set(parsed.data.permissions));
  }
  if (parsed.data.status !== undefined) {
    user.status = parsed.data.status;
  }
  await user.save();

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'SUB_ADMIN_UPDATED',
    targetEntity: 'User',
    targetId: user._id.toString(),
    details: { subAdminPermissions: user.subAdminPermissions, status: user.status },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    data: {
      subAdmin: {
        id: user._id.toString(),
        name: user.name,
        mobile: user.mobile,
        status: user.status,
        subAdminPermissions: user.subAdminPermissions,
      },
    },
  });
}
