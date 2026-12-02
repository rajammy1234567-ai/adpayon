import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { logger } from '../config/logger';
import { IUser, User } from '../models';
import { hashPassword } from './passwordService';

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

/**
 * Enforces read/preview-only RBAC for the Client Demo Admin:
 * - Allows dashboard, users, offers, news, videos, referral network, and ad management previews (GET) + logout (POST).
 * - Blocks all DELETE actions, sensitive credentials/secrets, real payouts/reviews, audit logs, and security/policy mutations.
 */
export function isDemoAdminRouteAllowed(
  method: string,
  rawPath: string
): { allowed: boolean; reason?: string } {
  const upperMethod = method.toUpperCase();
  const cleanPath = rawPath.split('?')[0].replace(/^\/api(?=\/)/, '');

  if (upperMethod === 'POST' && cleanPath === '/admin/auth/logout') {
    return { allowed: true };
  }

  if (upperMethod === 'DELETE') {
    return {
      allowed: false,
      reason: 'Destructive delete actions are disabled for the client demo account.',
    };
  }

  if (cleanPath.startsWith('/admin/staging')) {
    return {
      allowed: false,
      reason: 'Staging account provisioning endpoints are restricted to full administrators.',
    };
  }

  if (cleanPath === '/admin/audit-logs' || cleanPath === '/admin/referrals/audit') {
    return {
      allowed: false,
      reason: 'Security audit logs are restricted to full administrators.',
    };
  }

  if (cleanPath.includes('/reveal-secret')) {
    return {
      allowed: false,
      reason: 'Sensitive advertiser secrets are restricted to full administrators.',
    };
  }

  // Allow all remaining GET endpoints (dashboard, users, offers, news, videos, referrals, ads preview, profile)
  if (upperMethod === 'GET') {
    return { allowed: true };
  }

  // Block all other mutations (payouts/withdrawals, policy/security config, ad unit changes, reversals, etc.)
  return {
    allowed: false,
    reason: 'This action is read-only in Client Demo Preview mode. Real payouts, security settings, and mutations require a full administrator.',
  };
}

/**
 * Derives the staging-only Client Demo Admin password from private environment secrets
 * so no plaintext credential is ever stored in source control.
 */
export function deriveStagingDemoAdminPassword(): string {
  const explicit = process.env.STAGING_DEMO_ADMIN_PASSWORD?.trim();
  if (explicit && explicit.length >= 12) {
    return explicit;
  }
  return (
    'Adp!' +
    crypto
      .createHmac('sha256', env.JWT_ACCESS_SECRET)
      .update('adpayon-client-demo-admin-v1')
      .digest('base64url')
      .slice(0, 16) +
    'A#9'
  );
}

/**
 * Idempotently provisions the dedicated staging-only Client Demo Admin account
 * in adpayon_client_staging on server startup. Strictly no-ops outside client_staging.
 */
export async function ensureStagingClientDemoAdmin(): Promise<void> {
  if (!isClientStagingContext()) {
    return;
  }

  const demoPassword = deriveStagingDemoAdminPassword();
  const passwordHash = await hashPassword(demoPassword);

  let demoAdmin = await User.findOne({ mobile: CLIENT_DEMO_ADMIN_MOBILE });
  if (!demoAdmin) {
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
    logger.info({ mobile: CLIENT_DEMO_ADMIN_MOBILE }, 'Provisioned staging-only Client Demo Admin account.');
    return;
  }

  demoAdmin.name = 'Client Demo Reviewer (Admin)';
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
  logger.info({ mobile: CLIENT_DEMO_ADMIN_MOBILE }, 'Synchronized staging-only Client Demo Admin account.');
}
