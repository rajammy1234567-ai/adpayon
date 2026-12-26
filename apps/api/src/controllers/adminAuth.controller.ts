import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User, IUser, AdminAuditLog, AuthSecurityEvent, SUB_ADMIN_PERMISSIONS } from '../models';
import { hashPassword, verifyPassword } from '../services/passwordService';
import {
  CLIENT_DEMO_ADMIN_EMAIL,
  CLIENT_DEMO_ADMIN_MOBILE,
  isClientStagingContext,
  isDemoAdminUser,
} from '../services/stagingDemoAdmin';
import { isSuperAdminUser } from '../middleware/adminAuth';
import { createAuthSession, revokeAllUserSessions, revokeAuthSessionByToken } from '../services/tokenService';
import { normalizeIndianMobile, sanitizeUser } from './auth.controller';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { env } from '../config/env';
import { logger } from '../config/logger';

const MAX_ADMIN_FAILED_ATTEMPTS = 5;
const ADMIN_LOCKOUT_MS = 15 * 60 * 1000;

const adminLoginSchema = z
  .object({
    mobile: z.string().trim().optional(),
    identifier: z.string().trim().optional(),
    email: z.string().trim().optional(),
    password: z.string().min(1, 'Password is required'),
  })
  .refine((d) => Boolean(d.mobile || d.identifier || d.email), {
    message: 'Admin mobile number or email ID is required',
  });

/**
 * Resolves an admin login identifier (10-digit/+91 mobile OR email) safely.
 */
async function findAdminAccountByIdentifier(rawIdentifier: string): Promise<{
  user: IUser | null;
  normalizedIdentifier: string;
}> {
  const trimmed = rawIdentifier.trim();
  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    const user = await User.findOne({ email }).select('+passwordHash');
    return { user, normalizedIdentifier: email };
  }
  const normalizedMobile = normalizeIndianMobile(trimmed);
  const user = await User.findOne({ mobile: normalizedMobile }).select('+passwordHash');
  return { user, normalizedIdentifier: normalizedMobile };
}

/**
 * Sanitizes admin user object with role, Super Admin, and scoped permissions metadata.
 */
function sanitizeAdminProfile(user: IUser) {
  const base = sanitizeUser(user);
  const demoAdmin = isDemoAdminUser(user);
  const superAdmin = isSuperAdminUser(user);
  const isScoped =
    user.role === 'SUB_ADMIN' || user.metadata?.accountType === 'SCOPED_ADMIN';

  return {
    ...base,
    role: user.role,
    isSuperAdmin: superAdmin,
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
      : isScoped
      ? [...(user.subAdminPermissions || [])]
      : [
          'admin:read',
          'admin:write',
          'campaigns:manage',
          'tasks:manage',
          'tasks:review',
          'audit:read',
          ...(superAdmin ? ['admin:super'] : []),
        ],
  };
}

/**
 * POST /api/admin/auth/login
 * Direct ID (mobile or email) + password authentication across all environments
 * for Super Admin, Admin, Sub-Admin, and staging Demo Admin.
 * No OTP or 2FA MFA challenge is required.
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

  const rawId = (parsed.data.identifier || parsed.data.mobile || parsed.data.email || '').trim();
  const { password } = parsed.data;

  let lookup: { user: IUser | null; normalizedIdentifier: string };
  try {
    lookup = await findAdminAccountByIdentifier(rawId);
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_IDENTIFIER', message: err.message },
    });
    return;
  }

  const { user, normalizedIdentifier } = lookup;
  if (!user) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid administrative ID or password' },
    });
    return;
  }

  // 1. Strict ADMIN or SUB_ADMIN role verification
  if (user.role !== 'ADMIN' && user.role !== 'SUB_ADMIN') {
    logger.warn({ identifier: normalizedIdentifier, role: user.role, ip: req.ip }, 'SECURITY ALERT: Non-admin attempted admin login');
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

  // 2. Demo Admin restricted strictly to client_staging
  if (isDemoAdminUser(user) && !isClientStagingContext()) {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN_DEMO_ENVIRONMENT',
        message: 'Client demo admin accounts are strictly restricted to client_staging.',
      },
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

  // 4. Account lockout check
  const now = new Date();
  if (user.lockUntil && user.lockUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((user.lockUntil.getTime() - now.getTime()) / 1000));
    res.setHeader('Retry-After', String(retryAfterSeconds));
    res.status(423).json({
      success: false,
      error: {
        code: 'ACCOUNT_LOCKED',
        message: `Account temporarily locked due to repeated failed logins. Try again in ${Math.ceil(retryAfterSeconds / 60)} minute(s).`,
        retryAfterSeconds,
      },
    });
    return;
  }

  // 5. Verify password with Argon2id
  const isMatch = await verifyPassword(user.passwordHash, password);
  if (!isMatch) {
    const nextAttempts = (user.failedLoginAttempts || 0) + 1;
    const shouldLock = nextAttempts >= MAX_ADMIN_FAILED_ATTEMPTS;
    const lockUntil = shouldLock ? new Date(Date.now() + ADMIN_LOCKOUT_MS) : null;

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          failedLoginAttempts: nextAttempts,
          ...(shouldLock ? { lockUntil } : {}),
        },
      }
    );

    await AuthSecurityEvent.create({
      userId: user._id,
      eventType: 'LOGIN_FAILURE',
      mobile: user.mobile,
      ipAddress: req.ip || 'unknown',
      userAgent: req.headers['user-agent'] || 'unknown',
      metadata: {
        attemptedRole: user.role,
        failedLoginAttempts: nextAttempts,
        locked: shouldLock,
      },
    });

    logger.warn({ identifier: normalizedIdentifier, ip: req.ip, nextAttempts, locked: shouldLock }, 'SECURITY ALERT: Failed admin password verification');

    if (shouldLock) {
      const retryAfterSeconds = Math.ceil(ADMIN_LOCKOUT_MS / 1000);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(423).json({
        success: false,
        error: {
          code: 'ACCOUNT_LOCKED',
          message: 'Too many failed login attempts. Admin account locked for 15 minutes.',
          retryAfterSeconds,
        },
      });
      return;
    }

    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid administrative ID or password' },
    });
    return;
  }

  // 6. Reset lockout counters & issue direct session (no MFA across all environments)
  if ((user.failedLoginAttempts || 0) > 0 || user.lockUntil) {
    await User.updateOne(
      { _id: user._id },
      { $set: { failedLoginAttempts: 0, lockUntil: null } }
    );
  }

  const ipAddress = req.ip || '127.0.0.1';
  const userAgent = req.headers['user-agent'] || 'AdpayonAdminPortal';
  const session = await createAuthSession(
    user._id,
    user.role,
    user.mobile || user.email || user._id.toString(),
    userAgent,
    ipAddress
  );

  await AdminAuditLog.create({
    adminId: user._id,
    action: 'ADMIN_LOGIN_SUCCESS',
    targetEntity: 'AdminSession',
    targetId: user._id.toString(),
    details: {
      ip: ipAddress,
      userAgent,
      role: user.role,
      isSuperAdmin: isSuperAdminUser(user),
      isDemoAdmin: isDemoAdminUser(user),
      environment: env.APP_ENV || env.NODE_ENV,
      directPasswordLogin: true,
    },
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

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(10, 'New password must be at least 10 characters long')
    .max(128)
    .refine(
      (p) => /[A-Z]/.test(p) && /[a-z]/.test(p) && /[0-9]/.test(p),
      'Password must include uppercase, lowercase, and numeric characters'
    ),
});

/**
 * POST /api/admin/auth/change-password
 * Allows authenticated Admin / Sub-Admin (never Demo Admin) to rotate their own password.
 */
export async function changeOwnAdminPassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (isDemoAdminUser(req.user)) {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN_DEMO_RESTRICTED', message: 'Demo admin password cannot be changed here.' },
    });
    return;
  }

  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid password payload' },
    });
    return;
  }

  const adminUser = await User.findById(req.user!._id).select('+passwordHash');
  if (!adminUser || (adminUser.role !== 'ADMIN' && adminUser.role !== 'SUB_ADMIN') || adminUser.status !== 'ACTIVE') {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Administrative account inactive or unauthorized' },
    });
    return;
  }

  const isValid = await verifyPassword(adminUser.passwordHash, parsed.data.currentPassword);
  if (!isValid) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Current password verification failed' },
    });
    return;
  }

  adminUser.passwordHash = await hashPassword(parsed.data.newPassword);
  adminUser.failedLoginAttempts = 0;
  adminUser.lockUntil = null;
  await adminUser.save();
  await revokeAllUserSessions(adminUser._id);

  await AdminAuditLog.create({
    adminId: adminUser._id,
    action: 'ADMIN_PASSWORD_ROTATED',
    targetEntity: 'User',
    targetId: adminUser._id.toString(),
    details: { role: adminUser.role },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    message: 'Password rotated successfully.',
  });
}

const updateAdminMobileSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newMobile: z.string().trim(),
});

/**
 * PUT /api/admin/auth/admin-mobile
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
    demoAdmin.failedLoginAttempts = 0;
    demoAdmin.lockUntil = null;
    demoAdmin.metadata = {
      ...(demoAdmin.metadata || {}),
      accountType: 'CLIENT_DEMO_ADMIN',
      isDemoAdmin: true,
      demoPasswordOnly: true,
    };
    await demoAdmin.save();
    await revokeAllUserSessions(demoAdmin._id);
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
  permissions: z.array(z.enum(SUB_ADMIN_PERMISSIONS)).optional(),
});

/**
 * POST /api/admin/auth/client-admins
 * Super Admin endpoint to authorize/update an Admin account (direct ID + password login).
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
  const perms = Array.from(new Set(parsed.data.permissions || []));
  const accountType = perms.length > 0 ? 'SCOPED_ADMIN' : 'CLIENT_ADMIN';
  let adminUser = await User.findOne({ mobile: normalizedMobile });

  if (!adminUser) {
    const referralCode = `ADM${Date.now().toString(36).toUpperCase().slice(-6)}`;
    adminUser = await User.create({
      mobile: normalizedMobile,
      ...(parsed.data.email ? { email: parsed.data.email.toLowerCase() } : {}),
      name: parsed.data.name,
      passwordHash,
      role: 'ADMIN',
      subAdminPermissions: perms,
      status: 'ACTIVE',
      mobileVerified: true,
      mobileVerifiedAt: new Date(),
      referralCode,
      metadata: {
        language: 'en',
        kycStatus: 'VERIFIED',
        accountType,
        isDemoAdmin: false,
      },
    });
  } else {
    adminUser.name = parsed.data.name;
    if (parsed.data.email) adminUser.email = parsed.data.email.toLowerCase();
    adminUser.passwordHash = passwordHash;
    adminUser.role = 'ADMIN';
    adminUser.subAdminPermissions = perms;
    adminUser.status = 'ACTIVE';
    adminUser.failedLoginAttempts = 0;
    adminUser.lockUntil = null;
    adminUser.mobileVerified = true;
    if (!adminUser.mobileVerifiedAt) adminUser.mobileVerifiedAt = new Date();
    adminUser.metadata = {
      ...(adminUser.metadata || {}),
      accountType,
      isDemoAdmin: false,
    };
    await adminUser.save();
    await revokeAllUserSessions(adminUser._id);
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'AUTHORIZE_CLIENT_ADMIN',
    targetEntity: 'User',
    targetId: adminUser._id.toString(),
    details: {
      mobileMasked: `${normalizedMobile.slice(0, 4)}••••${normalizedMobile.slice(-2)}`,
      mfaEnforced: false,
      accountType,
      subAdminPermissions: perms,
    },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    message: 'Administrator authorized for direct ID + password login.',
    data: { admin: sanitizeAdminProfile(adminUser) },
  });
}

// ======================= SUPER ADMIN: ADMIN & SUB-ADMIN ACCOUNT MANAGEMENT =======================

const adminAccountCreateSchema = z.object({
  mobile: z.string().trim().min(10).max(16),
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().optional().or(z.literal('')),
  role: z.enum(['ADMIN', 'SUB_ADMIN']).optional().default('SUB_ADMIN'),
  fullAccess: z.boolean().optional().default(false),
  password: z.string().min(10, 'Password must be at least 10 characters').max(128).optional(),
  permissions: z.array(z.enum(SUB_ADMIN_PERMISSIONS)).optional().default([]),
});

export async function listSubAdmins(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const accounts = await User.find({ role: { $in: ['ADMIN', 'SUB_ADMIN'] } })
    .select('_id name mobile email status role subAdminPermissions metadata createdAt')
    .sort({ role: 1, createdAt: -1 })
    .lean();

  const nonDemo = accounts.filter(
    (a) => !(a.metadata?.accountType === 'CLIENT_DEMO_ADMIN' && a.metadata?.isDemoAdmin === true)
  );

  res.status(200).json({
    success: true,
    data: {
      availablePermissions: [...SUB_ADMIN_PERMISSIONS],
      subAdmins: nonDemo.map((s) => ({
        id: s._id.toString(),
        name: s.name,
        mobile: s.mobile || '',
        email: s.email || '',
        status: s.status,
        role: s.role,
        isSuperAdmin:
          s.role === 'ADMIN' &&
          s.metadata?.accountType !== 'SCOPED_ADMIN' &&
          s.metadata?.accountType !== 'CLIENT_ADMIN',
        accountType: s.metadata?.accountType || s.role,
        subAdminPermissions: s.subAdminPermissions || [],
        createdAt: s.createdAt,
      })),
    },
  });
}

export async function createOrUpdateSubAdmin(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = adminAccountCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid account payload' },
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

  if (normalizedMobile === CLIENT_DEMO_ADMIN_MOBILE) {
    res.status(400).json({
      success: false,
      error: { code: 'RESERVED_DEMO_MOBILE', message: 'Cannot overwrite reserved demo mobile.' },
    });
    return;
  }

  const targetRole = parsed.data.role;
  const perms = Array.from(new Set(parsed.data.permissions || []));
  if (targetRole === 'SUB_ADMIN' && perms.length === 0) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Sub-Admin accounts require at least one scoped permission.' },
    });
    return;
  }
  if (targetRole === 'ADMIN' && !parsed.data.fullAccess && perms.length === 0) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Scoped Admin requires permissions unless fullAccess is explicitly granted.',
      },
    });
    return;
  }

  const existing = await User.findOne({ mobile: normalizedMobile }).select('+passwordHash');
  if (existing && existing._id.equals(req.user!._id)) {
    res.status(409).json({
      success: false,
      error: { code: 'SELF_MODIFICATION_BLOCKED', message: 'Use profile settings to rotate your own password.' },
    });
    return;
  }

  if (!existing && !parsed.data.password) {
    res.status(400).json({
      success: false,
      error: { code: 'PASSWORD_REQUIRED', message: 'A strong password (min 10 characters) is required for a new account.' },
    });
    return;
  }

  const accountType =
    targetRole === 'ADMIN'
      ? parsed.data.fullAccess
        ? 'OWNER_ADMIN'
        : 'SCOPED_ADMIN'
      : 'SUB_ADMIN';

  const passwordHash = parsed.data.password ? await hashPassword(parsed.data.password) : undefined;

  let acct = existing;
  if (!acct) {
    const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
    acct = await User.create({
      mobile: normalizedMobile,
      ...(parsed.data.email ? { email: parsed.data.email.toLowerCase() } : {}),
      name: parsed.data.name,
      passwordHash: passwordHash!,
      role: targetRole,
      subAdminPermissions: targetRole === 'ADMIN' && parsed.data.fullAccess ? [] : perms,
      status: 'ACTIVE',
      mobileVerified: true,
      mobileVerifiedAt: new Date(),
      referralCode: `${targetRole === 'ADMIN' ? 'ADM' : 'SUBADM'}${suffix}`,
      metadata: { language: 'en', accountType, isDemoAdmin: false },
    });
  } else {
    acct.name = parsed.data.name;
    if (parsed.data.email) acct.email = parsed.data.email.toLowerCase();
    if (passwordHash) {
      acct.passwordHash = passwordHash;
      acct.failedLoginAttempts = 0;
      acct.lockUntil = null;
    }
    acct.role = targetRole;
    acct.subAdminPermissions = targetRole === 'ADMIN' && parsed.data.fullAccess ? [] : perms;
    acct.status = 'ACTIVE';
    acct.metadata = {
      ...(acct.metadata || {}),
      accountType,
      isDemoAdmin: false,
    };
    await acct.save();
    if (passwordHash) {
      await revokeAllUserSessions(acct._id);
    }
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: targetRole === 'ADMIN' ? 'ADMIN_ACCOUNT_PROVISIONED' : 'SUB_ADMIN_PROVISIONED',
    targetEntity: 'User',
    targetId: acct._id.toString(),
    details: {
      role: acct.role,
      accountType,
      subAdminPermissions: acct.subAdminPermissions,
      passwordUpdated: Boolean(passwordHash),
      status: acct.status,
    },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(201).json({
    success: true,
    data: {
      subAdmin: {
        id: acct._id.toString(),
        name: acct.name,
        mobile: acct.mobile,
        email: acct.email || '',
        role: acct.role,
        isSuperAdmin: accountType === 'OWNER_ADMIN',
        accountType,
        status: acct.status,
        subAdminPermissions: acct.subAdminPermissions,
      },
    },
  });
}

export async function updateSubAdminPermissions(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid Account ID' } });
    return;
  }
  const schema = z.object({
    role: z.enum(['ADMIN', 'SUB_ADMIN']).optional(),
    fullAccess: z.boolean().optional(),
    permissions: z.array(z.enum(SUB_ADMIN_PERMISSIONS)).optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
    isActive: z.boolean().optional(),
    newPassword: z.string().min(10, 'New password must be at least 10 characters').max(128).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid update payload' },
    });
    return;
  }

  const user = await User.findOne({ _id: id, role: { $in: ['ADMIN', 'SUB_ADMIN'] } }).select('+passwordHash');
  if (!user) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Administrative account not found' } });
    return;
  }

  if (user._id.equals(req.user!._id)) {
    res.status(409).json({
      success: false,
      error: { code: 'SELF_MODIFICATION_BLOCKED', message: 'Cannot suspend or change role on your own active session.' },
    });
    return;
  }

  if (isDemoAdminUser(user)) {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN_DEMO_RESTRICTED', message: 'Use staging demo admin controls for demo account.' },
    });
    return;
  }

  if (parsed.data.role !== undefined) {
    user.role = parsed.data.role;
  }
  if (parsed.data.permissions !== undefined) {
    user.subAdminPermissions = Array.from(new Set(parsed.data.permissions));
  }
  if (parsed.data.role === 'ADMIN' && parsed.data.fullAccess === true) {
    user.subAdminPermissions = [];
    user.metadata = { ...(user.metadata || {}), accountType: 'OWNER_ADMIN' };
  } else if (parsed.data.role === 'ADMIN' && parsed.data.fullAccess === false) {
    user.metadata = { ...(user.metadata || {}), accountType: 'SCOPED_ADMIN' };
  } else if (parsed.data.role === 'SUB_ADMIN') {
    user.metadata = { ...(user.metadata || {}), accountType: 'SUB_ADMIN' };
  }

  if (parsed.data.status !== undefined) {
    user.status = parsed.data.status;
  } else if (parsed.data.isActive !== undefined) {
    user.status = parsed.data.isActive ? 'ACTIVE' : 'SUSPENDED';
  }

  let passwordRotated = false;
  if (parsed.data.newPassword) {
    user.passwordHash = await hashPassword(parsed.data.newPassword);
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    passwordRotated = true;
  }

  await user.save();
  if (passwordRotated || user.status !== 'ACTIVE') {
    await revokeAllUserSessions(user._id);
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: passwordRotated ? 'ADMIN_ACCOUNT_PASSWORD_ROTATED' : 'SUB_ADMIN_UPDATED',
    targetEntity: 'User',
    targetId: user._id.toString(),
    details: {
      role: user.role,
      accountType: user.metadata?.accountType,
      subAdminPermissions: user.subAdminPermissions,
      status: user.status,
      passwordRotated,
    },
    ipAddress: req.ip || '127.0.0.1',
  });

  res.status(200).json({
    success: true,
    data: {
      subAdmin: {
        id: user._id.toString(),
        name: user.name,
        mobile: user.mobile,
        email: user.email || '',
        role: user.role,
        isSuperAdmin: isSuperAdminUser(user),
        accountType: user.metadata?.accountType || user.role,
        status: user.status,
        subAdminPermissions: user.subAdminPermissions,
      },
    },
  });
}
