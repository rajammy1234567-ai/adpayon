import { Request, Response } from 'express';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User, IUser, AuthSecurityEvent, DevicePushToken, OTPChallenge, WithdrawalRequest } from '../models';
import { hashPassword, verifyPassword } from '../services/passwordService';
import { createAndSendOtp, verifyOtpChallenge } from '../services/otpService';
import {
  createAuthSession,
  rotateAuthSession,
  revokeAuthSessionByToken,
  revokeAllUserSessions,
  generateRegistrationToken,
  verifyRegistrationToken,
} from '../services/tokenService';
import { DevOtpProvider } from '../services/sms/devOtpProvider';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { env } from '../config/env';
import { logger } from '../config/logger';
import {
  MAX_REFERRAL_LEVELS,
  ReferralValidationError,
  resolveAndValidateSponsorForRegistration,
  assignSponsorAtomically,
} from '../services/referralService';
import { notifyReferralJoined } from '../services/notifications/notificationEvents';

/**
 * Normalizes any valid Indian phone number into E.164 format (+919876543210).
 */
export function normalizeIndianMobile(raw: string): string {
  const digitsOnly = raw.replace(/\D/g, '');
  if (digitsOnly.length === 10 && /^[6-9]/.test(digitsOnly)) {
    return `+91${digitsOnly}`;
  }
  if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
    return `+${digitsOnly}`;
  }
  if (raw.startsWith('+91') && digitsOnly.length === 12) {
    return raw;
  }
  throw new Error('Must be a valid 10-digit Indian mobile number');
}

/**
 * Generates an 8-character unique alphanumeric referral code (e.g., ADP48927).
 */
export function generateReferralCode(): string {
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `ADP${randomSuffix}`;
}

/**
 * Strips all sensitive fields and returns public profile attributes.
 */
export function sanitizeUser(user: IUser) {
  return {
    id: user._id.toString(),
    mobile: user.mobile || null,
    email: user.email || null,
    name: user.name,
    role: user.role,
    status: user.status,
    referralCode: user.referralCode,
    sponsorId: user.sponsorId ? user.sponsorId.toString() : null,
    directReferralsCount: user.directReferralsCount || 0,
    mobileVerified: Boolean(user.mobileVerified),
    mobileVerifiedAt: user.mobileVerifiedAt || null,
    metadata: user.metadata,
    createdAt: user.createdAt,
  };
}

// Zod validation schemas
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  mobile: z.string().trim(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  sponsorReferralCode: z.string().trim().optional(),
  leg: z.enum(['LEFT', 'RIGHT']).optional(), // Client compatibility: accepted but ignored
  acceptTerms: z.boolean().refine((val) => val === true, 'You must accept terms & conditions'),
});

const sendOtpSchema = z.object({
  mobile: z.string().trim(),
  purpose: z.enum(['REGISTRATION', 'LOGIN', 'PASSWORD_RESET', 'AUTH']),
});

const verifyOtpSchema = z.object({
  mobile: z.string().trim(),
  otp: z.string().trim().length(6, 'Verification code must be 6 digits'),
  purpose: z.enum(['REGISTRATION', 'LOGIN', 'PASSWORD_RESET', 'AUTH']),
  requestId: z.string().trim().optional(),
});

const completeOtpRegistrationSchema = z.object({
  registrationToken: z.string().trim().min(20, 'Invalid registration session token'),
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  sponsorReferralCode: z.string().trim().optional(),
  acceptTerms: z.boolean().refine((val) => val === true, 'You must accept Terms & Conditions and Privacy Policy'),
});

const resetPasswordSchema = z.object({
  mobile: z.string().trim(),
  otp: z.string().trim().length(6, 'Verification code must be 6 digits'),
  newPassword: z.string().min(6, 'Password must be at least 6 characters').max(128),
  requestId: z.string().trim().optional(),
});

const loginSchema = z
  .object({
    mobile: z.string().trim().optional(),
    loginId: z.string().trim().optional(),
    password: z.string().min(1, 'Password is required'),
  })
  .refine((data) => data.mobile || data.loginId, {
    message: 'Mobile number or login ID is required',
  });

const refreshSchema = z.object({
  refreshToken: z.string().trim().min(20, 'Invalid refresh token'),
});

/**
 * Strict Security Guard:
 * Permits in-app test OTP delivery strictly for client-staging environment and database,
 * bounded by a MANDATORY, NON-EMPTY operator-approved allowlist (STAGING_REVIEWER_MOBILES).
 * Rejects wildcards (*) and unrestricted mobile access.
 * Only explicitly allowlisted test mobile numbers can receive an in-app test OTP.
 */
export function isStagingTestAllowed(mobile: string, dbNameOverride?: string): boolean {
  const isStagingEnv = env.APP_ENV === 'client_staging' || env.APP_ENV === 'staging';
  const activeDb = dbNameOverride || mongoose.connection.db?.databaseName;
  const isStagingDb = activeDb === 'adpayon_client_staging';
  if (!isStagingEnv || !isStagingDb) {
    return false;
  }
  const configuredReviewers = env.STAGING_REVIEWER_MOBILES?.trim() || '';
  const configuredTestUsers = env.STAGING_TEST_USER_MOBILES?.trim() || '';
  const combined = [configuredReviewers, configuredTestUsers].filter(Boolean).join(',');

  // 1. At least one allowlist must be mandatory and non-empty
  if (!combined || combined.length === 0) {
    return false;
  }
  // 2. Reject wildcard (*) and unrestricted mobile-number access
  if (combined.includes('*') || combined.toUpperCase().includes('ALL')) {
    logger.warn('Wildcard in staging test allowlist is strictly prohibited. Refusing in-app test OTP.');
    return false;
  }
  // 3. Only explicitly allowlisted test mobile numbers can receive an in-app test OTP
  const normalize10 = (num: string) => {
    const digits = num.replace(/\D/g, '');
    return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  };

  const target = normalize10(mobile);
  const allowlist = combined
    .split(',')
    .map((m) => normalize10(m.trim()))
    .filter(Boolean);

  if (allowlist.length === 0) {
    return false;
  }
  return allowlist.includes(target);
}

/**
 * POST /api/auth/register
 */
export async function register(req: Request, res: Response): Promise<void> {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const { name, mobile, password, sponsorReferralCode } = parsed.data;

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

  // 1. Check if user already exists
  const existingUser = await User.findOne({ mobile: normalizedMobile });
  if (existingUser) {
    if (existingUser.status === 'PENDING_VERIFICATION') {
      // Allow pending user to update credentials and re-dispatch verification code
      existingUser.passwordHash = await hashPassword(password);
      existingUser.name = name;
      if (sponsorReferralCode && sponsorReferralCode.trim() !== '') {
        try {
          const resolved = await resolveAndValidateSponsorForRegistration({
            sponsorReferralCode,
            existingUser,
          });
          if (!existingUser.sponsorId && resolved.sponsorId) {
            await assignSponsorAtomically(existingUser._id, resolved.sponsorId, resolved.ancestors);
            existingUser.sponsorId = resolved.sponsorId;
            existingUser.ancestors = resolved.ancestors;
          }
        } catch (err: any) {
          if (err instanceof ReferralValidationError) {
            res.status(err.status).json({
              success: false,
              error: { code: err.code, message: err.message },
            });
            return;
          }
          throw err;
        }
      }
      await existingUser.save();

      const otpResult = await createAndSendOtp(normalizedMobile, 'REGISTRATION', req.ip);
      if (!otpResult.success) {
        const status =
          otpResult.errorCode === 'OTP_COOLDOWN_ACTIVE' ||
          otpResult.errorCode === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
          otpResult.errorCode === 'OTP_DAILY_LIMIT_EXCEEDED' ||
          otpResult.errorCode === 'OTP_IN_FLIGHT'
            ? 429
            : 503;
        res.status(status).json({
          success: false,
          error: {
            code: otpResult.errorCode || 'OTP_DISPATCH_FAILED',
            message: otpResult.error,
            ...(otpResult.retryAfterSeconds ? { retryAfterSeconds: otpResult.retryAfterSeconds } : {}),
          },
        });
        return;
      }

      // Do NOT return testOtp for an existing account (even in PENDING_VERIFICATION)
      res.status(200).json({
        success: true,
        message: 'Account verification pending. A new verification code has been dispatched.',
        data: {
          userId: existingUser._id.toString(),
          mobile: normalizedMobile,
          status: 'PENDING_VERIFICATION',
          requestId: otpResult.requestId,
          cooldownSeconds: otpResult.cooldownSeconds ?? 60,
        },
      });
      return;
    }

    res.status(409).json({
      success: false,
      error: {
        code: 'MOBILE_EXISTS',
        message: 'An account with this mobile number already exists.',
      },
    });
    return;
  }

  // 2. Sponsor validation (if provided) — enforces 8-level ancestor cap
  let sponsorId = null;
  let ancestors: any[] = [];
  if (sponsorReferralCode && sponsorReferralCode.trim() !== '') {
    try {
      const resolved = await resolveAndValidateSponsorForRegistration({ sponsorReferralCode });
      sponsorId = resolved.sponsorId;
      ancestors = resolved.ancestors;
    } catch (err: any) {
      if (err instanceof ReferralValidationError) {
        res.status(err.status).json({
          success: false,
          error: { code: err.code, message: err.message },
        });
        return;
      }
      throw err;
    }
  }

  // 3. Generate password hash via Argon2id
  const passwordHash = await hashPassword(password);

  // 4. Generate unique referral code
  let referralCode = generateReferralCode();
  while (await User.findOne({ referralCode })) {
    referralCode = generateReferralCode();
  }

  // 5. Create user in PENDING_VERIFICATION state (Never grant roles or verified flags from client!)
  const user = await User.create({
    mobile: normalizedMobile,
    name,
    passwordHash,
    role: 'USER',
    status: 'PENDING_VERIFICATION',
    referralCode,
    sponsorId,
    ancestors,
    directReferralsCount: 0,
    metadata: {
      language: 'en',
      kycStatus: 'NOT_SUBMITTED',
    },
  });

  // 6. Send OTP
  const otpResult = await createAndSendOtp(normalizedMobile, 'REGISTRATION', req.ip);
  if (!otpResult.success) {
    // Rollback user creation to prevent stuck PENDING_VERIFICATION state on dispatch failure
    await User.deleteOne({ _id: user._id });
    const status =
      otpResult.errorCode === 'OTP_COOLDOWN_ACTIVE' ||
      otpResult.errorCode === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
      otpResult.errorCode === 'OTP_DAILY_LIMIT_EXCEEDED' ||
      otpResult.errorCode === 'OTP_IN_FLIGHT'
        ? 429
        : 503;
    res.status(status).json({
      success: false,
      error: {
        code: otpResult.errorCode || 'OTP_DISPATCH_FAILED',
        message: otpResult.error,
        ...(otpResult.retryAfterSeconds ? { retryAfterSeconds: otpResult.retryAfterSeconds } : {}),
      },
    });
    return;
  }

  const canDiscloseTestOtp = isStagingTestAllowed(normalizedMobile);

  // 7. HTTP 201 Created — Notice: Zero JWT issued at registration stage!
  res.status(201).json({
    success: true,
    message: 'Registration initiated successfully. Verification code dispatched.',
    data: {
      userId: user._id.toString(),
      mobile: normalizedMobile,
      status: user.status,
      requestId: otpResult.requestId,
      cooldownSeconds: otpResult.cooldownSeconds ?? 60,
      ...(canDiscloseTestOtp && otpResult.rawOtp ? { testOtp: otpResult.rawOtp } : {}),
    },
  });
}

/**
 * POST /api/auth/otp/send
 */
export async function sendOtp(req: Request, res: Response): Promise<void> {
  const parsed = sendOtpSchema.safeParse(req.body);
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

  // Security: Disable password reset for review accounts & protect against account enumeration
  if (parsed.data.purpose === 'PASSWORD_RESET') {
    const existingUser = await User.findOne({ mobile: normalizedMobile });
    if (existingUser?.metadata?.accountType === 'CLIENT_STAGING_TEST') {
      res.status(403).json({
        success: false,
        error: {
          code: 'REVIEW_ACCOUNT_RESTRICTED',
          message: 'Password reset is disabled for client staging review accounts.',
        },
      });
      return;
    }
    if (!existingUser || existingUser.status !== 'ACTIVE') {
      res.status(200).json({
        success: true,
        message: 'If an eligible account exists for this mobile number, a verification code has been dispatched.',
        data: { mobile: normalizedMobile, cooldownSeconds: 60 },
      });
      return;
    }
  }

  const result = await createAndSendOtp(normalizedMobile, parsed.data.purpose, req.ip);
  if (!result.success) {
    const status =
      result.errorCode === 'OTP_COOLDOWN_ACTIVE' ||
      result.errorCode === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
      result.errorCode === 'OTP_DAILY_LIMIT_EXCEEDED' ||
      result.errorCode === 'OTP_IN_FLIGHT'
        ? 429
        : 503;
    res.status(status).json({
      success: false,
      error: {
        code: result.errorCode || 'OTP_ERROR',
        message: result.error || 'Failed to send code',
        ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {}),
      },
    });
    return;
  }

  const canDiscloseTestOtp = isStagingTestAllowed(normalizedMobile);

  res.status(200).json({
    success: true,
    message: 'Verification code dispatched successfully.',
    data: {
      mobile: normalizedMobile,
      requestId: result.requestId,
      cooldownSeconds: result.cooldownSeconds ?? 60,
      ...(canDiscloseTestOtp && result.rawOtp ? { testOtp: result.rawOtp } : {}),
    },
  });
}

/**
 * POST /api/auth/otp/verify
 */
export async function verifyOtp(req: Request, res: Response): Promise<void> {
  const parsed = verifyOtpSchema.safeParse(req.body);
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

  const verifyResult = await verifyOtpChallenge(
    normalizedMobile,
    parsed.data.otp,
    parsed.data.purpose,
    req.ip,
    parsed.data.requestId
  );

  if (!verifyResult.success) {
    if (verifyResult.reason === 'MAX_ATTEMPTS_EXCEEDED') {
      res.status(429).json({
        success: false,
        error: {
          code: 'MAX_ATTEMPTS_EXCEEDED',
          message: 'Maximum verification attempts exceeded. Please request a new code.',
        },
      });
      return;
    }
    if (verifyResult.reason === 'INVALID_OTP') {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_OTP',
          message: 'Invalid verification code entered.',
          attemptsRemaining: verifyResult.attemptsRemaining,
        },
      });
      return;
    }
    res.status(400).json({
      success: false,
      error: {
        code: 'EXPIRED_OR_NOT_FOUND',
        message: 'Verification code has expired or was not requested.',
      },
    });
    return;
  }

  // Handle post-verification activation and token issuance
  if (parsed.data.purpose === 'REGISTRATION') {
    // Atomic status transition from PENDING_VERIFICATION to ACTIVE
    const now = new Date();
    const user = await User.findOneAndUpdate(
      { mobile: normalizedMobile, status: 'PENDING_VERIFICATION' },
      { $set: { status: 'ACTIVE', mobileVerified: true, mobileVerifiedAt: now } },
      { new: true }
    );

    if (user) {
      // First-time activation: safely increment sponsor direct count
      if (user.sponsorId) {
        await User.findByIdAndUpdate(user.sponsorId, { $inc: { directReferralsCount: 1 } });
        await notifyReferralJoined({
          sponsorUserId: user.sponsorId,
          newUserId: user._id,
          newUserName: user.name,
        });
      }
    } else {
      // Check if user is already ACTIVE (idempotent retry guard prevents double counting)
      const existingActiveUser = await User.findOne({ mobile: normalizedMobile });
      if (!existingActiveUser) {
        res.status(404).json({
          success: false,
          error: { code: 'USER_NOT_FOUND', message: 'User record not found.' },
        });
        return;
      }
      if (existingActiveUser.status !== 'ACTIVE') {
        res.status(403).json({
          success: false,
          error: { code: 'ACCOUNT_NOT_ACTIVE', message: 'Account cannot be verified in current state.' },
        });
        return;
      }

      const tokens = await createAuthSession(
        existingActiveUser._id,
        existingActiveUser.role,
        existingActiveUser.mobile || normalizedMobile,
        req.headers['user-agent'],
        req.ip
      );

      res.status(200).json({
        success: true,
        message: 'Account verified successfully.',
        data: {
          tokens,
          user: sanitizeUser(existingActiveUser),
        },
      });
      return;
    }

    const tokens = await createAuthSession(
      user._id,
      user.role,
      user.mobile || normalizedMobile,
      req.headers['user-agent'],
      req.ip
    );

    res.status(200).json({
      success: true,
      message: 'Account verified successfully.',
      data: {
        tokens,
        user: sanitizeUser(user),
      },
    });
    return;
  }

  if (parsed.data.purpose === 'LOGIN') {
    const user = await User.findOneAndUpdate(
      { mobile: normalizedMobile, status: 'ACTIVE' },
      { $set: { mobileVerified: true, mobileVerifiedAt: new Date() } },
      { new: true }
    );
    if (!user) {
      res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_NOT_ACTIVE', message: 'Account is not in active state.' },
      });
      return;
    }

    const tokens = await createAuthSession(
      user._id,
      user.role,
      user.mobile || normalizedMobile,
      req.headers['user-agent'],
      req.ip
    );

    res.status(200).json({
      success: true,
      message: 'Login verified successfully.',
      data: {
        tokens,
        user: sanitizeUser(user),
      },
    });
    return;
  }

  if (parsed.data.purpose === 'AUTH') {
    const existingUser = await User.findOne({ mobile: normalizedMobile });

    if (existingUser && existingUser.status === 'ACTIVE') {
      existingUser.mobileVerified = true;
      existingUser.mobileVerifiedAt = new Date();
      await existingUser.save();

      const tokens = await createAuthSession(
        existingUser._id,
        existingUser.role,
        existingUser.mobile || normalizedMobile,
        req.headers['user-agent'],
        req.ip
      );

      res.status(200).json({
        success: true,
        message: 'Login verified successfully.',
        data: {
          isNewUser: false,
          tokens,
          user: sanitizeUser(existingUser),
        },
      });
      return;
    }

    if (existingUser && (existingUser.status === 'SUSPENDED' || existingUser.status === 'BANNED')) {
      res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_SUSPENDED',
          message: `Account is currently ${existingUser.status.toLowerCase()}. Access denied.`,
        },
      });
      return;
    }

    // New user or incomplete PENDING_VERIFICATION registration: issue short-lived registration token
    const registrationToken = generateRegistrationToken(normalizedMobile);
    res.status(200).json({
      success: true,
      message: 'Mobile number verified. Complete your profile to finish registration.',
      data: {
        isNewUser: true,
        mobile: normalizedMobile,
        registrationToken,
        ...(existingUser?.name ? { existingName: existingUser.name } : {}),
      },
    });
    return;
  }

  // Default purpose response (e.g. PASSWORD_RESET validation)
  res.status(200).json({
    success: true,
    message: 'Verification code confirmed.',
  });
}

/**
 * POST /api/auth/otp/complete-registration
 * Completes registration for a new user after OTP verification,
 * collecting name, optional referral attribution, and explicit Terms & Privacy consent.
 */
export async function completeOtpRegistration(req: Request, res: Response): Promise<void> {
  const parsed = completeOtpRegistrationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Invalid registration details.',
        details: parsed.error.format(),
      },
    });
    return;
  }

  const verified = verifyRegistrationToken(parsed.data.registrationToken);
  if (!verified) {
    res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_REGISTRATION_TOKEN',
        message: 'Verification session expired. Please verify your mobile number again.',
      },
    });
    return;
  }

  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(verified.mobile);
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MOBILE', message: err.message },
    });
    return;
  }

  const { name, sponsorReferralCode } = parsed.data;
  const now = new Date();

  const existingUser = await User.findOne({ mobile: normalizedMobile });
  if (existingUser) {
    if (existingUser.status === 'ACTIVE') {
      res.status(409).json({
        success: false,
        error: {
          code: 'MOBILE_EXISTS',
          message: 'An account with this mobile number already exists.',
        },
      });
      return;
    }

    if (existingUser.status !== 'PENDING_VERIFICATION') {
      res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_SUSPENDED',
          message: `Account is currently ${existingUser.status.toLowerCase()}. Access denied.`,
        },
      });
      return;
    }

    // Complete PENDING_VERIFICATION user atomically
    let resolvedSponsorId: mongoose.Types.ObjectId | null = existingUser.sponsorId || null;
    if (!resolvedSponsorId && sponsorReferralCode && sponsorReferralCode.trim() !== '') {
      try {
        const resolved = await resolveAndValidateSponsorForRegistration({
          sponsorReferralCode,
          existingUser,
        });
        if (resolved.sponsorId) {
          await assignSponsorAtomically(existingUser._id, resolved.sponsorId, resolved.ancestors);
          resolvedSponsorId = resolved.sponsorId;
        }
      } catch (err: any) {
        if (err instanceof ReferralValidationError) {
          res.status(err.status).json({
            success: false,
            error: { code: err.code, message: err.message },
          });
          return;
        }
        throw err;
      }
    }

    const activatedUser = await User.findOneAndUpdate(
      { _id: existingUser._id, status: 'PENDING_VERIFICATION' },
      {
        $set: {
          name,
          status: 'ACTIVE',
          mobileVerified: true,
          mobileVerifiedAt: now,
        },
      },
      { new: true }
    );

    if (!activatedUser) {
      res.status(409).json({
        success: false,
        error: {
          code: 'MOBILE_EXISTS',
          message: 'An account with this mobile number already exists.',
        },
      });
      return;
    }

    if (activatedUser.sponsorId) {
      await User.findByIdAndUpdate(activatedUser.sponsorId, { $inc: { directReferralsCount: 1 } });
      await notifyReferralJoined({
        sponsorUserId: activatedUser.sponsorId,
        newUserId: activatedUser._id,
        newUserName: activatedUser.name,
      });
    }

    const tokens = await createAuthSession(
      activatedUser._id,
      activatedUser.role,
      activatedUser.mobile || normalizedMobile,
      req.headers['user-agent'],
      req.ip
    );

    res.status(201).json({
      success: true,
      message: 'Registration completed successfully.',
      data: {
        tokens,
        user: sanitizeUser(activatedUser),
      },
    });
    return;
  }

  // Brand-new user: validate optional sponsor referral code
  let sponsorId: mongoose.Types.ObjectId | null = null;
  let ancestors: mongoose.Types.ObjectId[] = [];
  if (sponsorReferralCode && sponsorReferralCode.trim() !== '') {
    try {
      const resolved = await resolveAndValidateSponsorForRegistration({ sponsorReferralCode });
      sponsorId = resolved.sponsorId;
      ancestors = resolved.ancestors;
    } catch (err: any) {
      if (err instanceof ReferralValidationError) {
        res.status(err.status).json({
          success: false,
          error: { code: err.code, message: err.message },
        });
        return;
      }
      throw err;
    }
  }

  const randomPassword = crypto.randomBytes(24).toString('hex') + 'A1!';
  const passwordHash = await hashPassword(randomPassword);

  let referralCode = generateReferralCode();
  while (await User.findOne({ referralCode })) {
    referralCode = generateReferralCode();
  }

  const newUser = await User.create({
    mobile: normalizedMobile,
    name,
    passwordHash,
    role: 'USER',
    status: 'ACTIVE',
    mobileVerified: true,
    mobileVerifiedAt: now,
    referralCode,
    sponsorId,
    ancestors,
    directReferralsCount: 0,
    metadata: {
      language: 'en',
      kycStatus: 'NOT_SUBMITTED',
    },
  });

  if (sponsorId) {
    await User.findByIdAndUpdate(sponsorId, { $inc: { directReferralsCount: 1 } });
    await notifyReferralJoined({
      sponsorUserId: sponsorId,
      newUserId: newUser._id,
      newUserName: newUser.name,
    });
  }

  const tokens = await createAuthSession(
    newUser._id,
    newUser.role,
    newUser.mobile || normalizedMobile,
    req.headers['user-agent'],
    req.ip
  );

  res.status(201).json({
    success: true,
    message: 'Registration completed successfully.',
    data: {
      tokens,
      user: sanitizeUser(newUser),
    },
  });
}

/**
 * POST /api/auth/password/reset
 * Completes password recovery by verifying PASSWORD_RESET OTP and updating passwordHash.
 */
export async function resetPassword(req: Request, res: Response): Promise<void> {
  const parsed = resetPasswordSchema.safeParse(req.body);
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

  const user = await User.findOne({ mobile: normalizedMobile });
  if (user?.metadata?.accountType === 'CLIENT_STAGING_TEST') {
    res.status(403).json({
      success: false,
      error: {
        code: 'REVIEW_ACCOUNT_RESTRICTED',
        message: 'Password reset is disabled for client staging review accounts.',
      },
    });
    return;
  }

  const verifyResult = await verifyOtpChallenge(
    normalizedMobile,
    parsed.data.otp,
    'PASSWORD_RESET',
    req.ip,
    parsed.data.requestId
  );

  if (!verifyResult.success) {
    if (verifyResult.reason === 'MAX_ATTEMPTS_EXCEEDED') {
      res.status(429).json({
        success: false,
        error: {
          code: 'MAX_ATTEMPTS_EXCEEDED',
          message: 'Maximum verification attempts exceeded. Please request a new code.',
        },
      });
      return;
    }
    if (verifyResult.reason === 'INVALID_OTP') {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_OTP',
          message: 'Invalid verification code entered.',
          attemptsRemaining: verifyResult.attemptsRemaining,
        },
      });
      return;
    }
    res.status(400).json({
      success: false,
      error: {
        code: 'EXPIRED_OR_NOT_FOUND',
        message: 'Verification code has expired or was not requested.',
      },
    });
    return;
  }

  if (!user || user.status !== 'ACTIVE') {
    res.status(404).json({
      success: false,
      error: { code: 'USER_NOT_FOUND', message: 'No active account found for this mobile number.' },
    });
    return;
  }

  user.passwordHash = await hashPassword(parsed.data.newPassword);
  user.mobileVerified = true;
  if (!user.mobileVerifiedAt) {
    user.mobileVerifiedAt = new Date();
  }
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Password updated successfully. Please log in with your new password.',
  });
}

/**
 * POST /api/auth/login
 */
export async function login(req: Request, res: Response): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', details: parsed.error.format() },
    });
    return;
  }

  const rawIdentifier = (parsed.data.loginId || parsed.data.mobile || '').trim();
  const isEmailIdentifier = rawIdentifier.includes('@');

  let user: (IUser & { passwordHash: string }) | null = null;

  if (isEmailIdentifier) {
    // Staging Reviewer Login: Allowed ONLY when APP_ENV is client_staging/staging and database is adpayon_client_staging
    const isStagingReviewerAllowed =
      (env.APP_ENV === 'client_staging' || env.APP_ENV === 'staging') &&
      mongoose.connection.db?.databaseName === 'adpayon_client_staging';

    if (!isStagingReviewerAllowed || rawIdentifier.toLowerCase() !== 'client.demo@adpayon.test') {
      res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid mobile number or password.' },
      });
      return;
    }

    user = await User.findOne({
      email: 'client.demo@adpayon.test',
      'metadata.accountType': 'CLIENT_STAGING_TEST',
    }).select('+passwordHash');
  } else {
    let normalizedMobile: string;
    try {
      normalizedMobile = normalizeIndianMobile(rawIdentifier);
    } catch {
      // Uniform credential failure response against enumeration
      res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid mobile number or password.' },
      });
      return;
    }

    // Explicitly select hidden passwordHash
    user = await User.findOne({ mobile: normalizedMobile }).select('+passwordHash');
  }

  if (!user) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid mobile number or password.' },
    });
    return;
  }

  const isPasswordValid = await verifyPassword(user.passwordHash, parsed.data.password);
  if (!isPasswordValid) {
    res.status(401).json({
      success: false,
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid mobile number or password.' },
    });
    return;
  }

  // Enforce account status
  if (user.status === 'PENDING_VERIFICATION') {
    if (user.mobile) {
      await createAndSendOtp(user.mobile, 'REGISTRATION', req.ip);
    }
    res.status(403).json({
      success: false,
      error: {
        code: 'PENDING_VERIFICATION',
        message: 'Account verification required before login. Verification code dispatched.',
        mobile: user.mobile,
      },
    });
    return;
  }

  if (user.status !== 'ACTIVE') {
    res.status(403).json({
      success: false,
      error: {
        code: 'ACCOUNT_SUSPENDED',
        message: `Account is currently ${user.status.toLowerCase()}. Access denied.`,
      },
    });
    return;
  }

  const sessionIdentifier = user.mobile || user.email || 'client.demo@adpayon.test';
  const tokens = await createAuthSession(
    user._id,
    user.role,
    sessionIdentifier,
    req.headers['user-agent'],
    req.ip
  );

  res.status(200).json({
    success: true,
    message: 'Login successful.',
    data: {
      tokens,
      user: sanitizeUser(user),
    },
  });
}

/**
 * POST /api/auth/refresh
 */
export async function refresh(req: Request, res: Response): Promise<void> {
  const parsed = refreshSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Valid refreshToken is required' },
    });
    return;
  }

  const rotateResult = await rotateAuthSession(
    parsed.data.refreshToken,
    req.headers['user-agent'],
    req.ip
  );

  if (!rotateResult.success) {
    if (rotateResult.reason === 'TOKEN_REUSE_DETECTED') {
      res.status(401).json({
        success: false,
        error: {
          code: 'TOKEN_REUSE_DETECTED',
          message: 'Security alert: Revoked refresh token reuse detected. Session terminated.',
        },
      });
      return;
    }
    res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_TOKEN',
        message: 'Refresh token is invalid or expired. Please re-authenticate.',
      },
    });
    return;
  }

  res.status(200).json({
    success: true,
    message: 'Token refreshed successfully.',
    data: {
      tokens: rotateResult.tokens,
    },
  });
}

/**
 * POST /api/auth/logout
 */
export async function logout(req: Request, res: Response): Promise<void> {
  const refreshToken = req.body?.refreshToken;
  if (refreshToken && typeof refreshToken === 'string') {
    await revokeAuthSessionByToken(refreshToken);
  }

  res.status(200).json({
    success: true,
    message: 'Logged out successfully.',
  });
}

/**
 * GET /api/auth/me
 */
export async function getProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Not authenticated' },
    });
    return;
  }

  res.status(200).json({
    success: true,
    data: {
      user: sanitizeUser(req.user),
    },
  });
}

/**
 * GET /api/dev/otp/:mobile
 * Development-only loopback tool to inspect active OTP for testing.
 * Strictly forbidden outside NODE_ENV=development on localhost.
 */
export async function getDevOtpEndpoint(req: Request, res: Response): Promise<void> {
  // 1. Strict environment guard
  if (env.NODE_ENV === 'production' || !env.DEV_OTP_ENABLED) {
    res.status(404).json({ success: false, error: 'Endpoint not found' });
    return;
  }

  // 2. Strict loopback IP guard
  const remoteIp = req.ip || req.socket.remoteAddress;
  const isLoopback =
    remoteIp === '127.0.0.1' ||
    remoteIp === '::1' ||
    remoteIp === '::ffff:127.0.0.1';

  if (!isLoopback) {
    res.status(403).json({
      success: false,
      error: 'Dev OTP inspection is strictly restricted to local development loopback.',
    });
    return;
  }

  try {
    const normalized = normalizeIndianMobile(req.params.mobile);
    const otp = DevOtpProvider.getActiveDevOtp(normalized);
    if (!otp) {
      res.status(404).json({
        success: false,
        message: 'No active verification code found in dev memory registry for this number.',
      });
      return;
    }

    res.status(200).json({
      success: true,
      developmentOnly: true,
      mobile: normalized,
      otp,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
}

/**
 * POST /api/auth/client-staging/demo-enroll
 *
 * Safe Client Review Enrollment System:
 * Creates an isolated review account with a dedicated synthetic identity in adpayon_client_staging.
 * Generates an in-app test verification code without requiring SMS gateway or operator mobile allowlisting.
 * Strictly blocked in production.
 */
export async function startClientDemoReview(req: Request, res: Response): Promise<void> {
  const isStagingEnv = env.APP_ENV === 'client_staging' || env.APP_ENV === 'staging' || env.NODE_ENV === 'test';
  const activeDb = mongoose.connection.db?.databaseName;
  const isStagingDb = activeDb === 'adpayon_client_staging' || env.NODE_ENV === 'test';

  if (!isStagingEnv || !isStagingDb) {
    logger.warn({ appEnv: env.APP_ENV, activeDb }, 'Unauthorized attempt to invoke client demo review enrollment.');
    res.status(403).json({
      success: false,
      error: {
        code: 'DEMO_ENROLLMENT_DISABLED',
        message: 'Client demo review mode is strictly disabled in this environment.',
      },
    });
    return;
  }

  // 1. Generate unique synthetic review identity (non-routable test block: +91999900XXXX)
  let reviewSuffix = crypto.randomInt(1000, 9999).toString();
  let reviewMobile = `+91999900${reviewSuffix}`;
  let attempts = 0;
  while ((await User.findOne({ mobile: reviewMobile })) && attempts < 10) {
    reviewSuffix = crypto.randomInt(1000, 9999).toString();
    reviewMobile = `+91999900${reviewSuffix}`;
    attempts++;
  }

  const reviewEmail = `client.review.${reviewSuffix}@adpayon.test`;
  const reviewName = `Client Reviewer #${reviewSuffix}`;

  // 2. Attach initial root sponsor ADP1000 if present
  let sponsorId = null;
  let ancestors: any[] = [];
  const sponsor = await User.findOne({ referralCode: 'ADP1000' });
  if (sponsor) {
    sponsorId = sponsor._id;
    ancestors = [...(sponsor.ancestors || []), sponsor._id].slice(-MAX_REFERRAL_LEVELS);
  }

  // 3. Generate high-entropy dummy password hash
  const dummyPassword = crypto.randomBytes(24).toString('hex') + 'A1!';
  const passwordHash = await hashPassword(dummyPassword);

  // 4. Generate unique referral code
  let referralCode = generateReferralCode();
  while (await User.findOne({ referralCode })) {
    referralCode = generateReferralCode();
  }

  // 5. Create unverified review account
  const user = await User.create({
    mobile: reviewMobile,
    email: reviewEmail,
    name: reviewName,
    passwordHash,
    role: 'USER',
    status: 'PENDING_VERIFICATION',
    referralCode,
    sponsorId,
    ancestors,
    directReferralsCount: 0,
    metadata: {
      language: 'en',
      kycStatus: 'NOT_SUBMITTED',
      accountType: 'CLIENT_STAGING_TEST',
    },
  });

  // 6. Create OTP challenge via CSPRNG
  const otpResult = await createAndSendOtp(reviewMobile, 'REGISTRATION', req.ip);
  if (!otpResult.success || !otpResult.rawOtp) {
    await User.deleteOne({ _id: user._id });
    res.status(500).json({
      success: false,
      error: { code: 'OTP_DISPATCH_FAILED', message: 'Failed to generate review verification code' },
    });
    return;
  }

  logger.info({ userId: user._id, reviewMobile, reviewEmail }, 'Enrolled client demo reviewer with in-app test OTP');

  // 7. Return review credentials and test OTP directly for in-app verification
  res.status(201).json({
    success: true,
    message: 'Client demo review identity created. Verification code generated.',
    data: {
      userId: user._id.toString(),
      mobile: reviewMobile,
      displayId: reviewEmail,
      testOtp: otpResult.rawOtp,
      status: 'PENDING_VERIFICATION',
    },
  });
}

/**
 * PATCH /api/users/profile
 * Updates authenticated user's profile fields (name, email, state, city).
 */
export async function updateProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
  const schema = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().max(150).optional().or(z.literal('')),
    state: z.string().trim().max(100).optional(),
    city: z.string().trim().max(100).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { message: parsed.error.issues[0]?.message || 'Invalid profile update payload.' },
    });
    return;
  }

  try {
    const user = await User.findById(req.user!._id);
    if (!user) {
      res.status(404).json({ success: false, error: { message: 'User not found.' } });
      return;
    }

    if (parsed.data.name) user.name = parsed.data.name;
    if (parsed.data.email !== undefined && parsed.data.email !== '') {
      user.email = parsed.data.email.toLowerCase();
    }
    if (parsed.data.state !== undefined || parsed.data.city !== undefined) {
      user.metadata = {
        ...(user.metadata || {}),
        ...(parsed.data.state !== undefined ? { state: parsed.data.state } : {}),
        ...(parsed.data.city !== undefined ? { city: parsed.data.city } : {}),
      };
    }

    await user.save();

    res.json({
      success: true,
      data: {
        user: {
          id: user._id.toString(),
          name: user.name,
          mobile: user.mobile,
          email: user.email,
          role: user.role,
          status: user.status,
          referralCode: user.referralCode,
          metadata: user.metadata,
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: { message: err.message || 'Failed to update profile.' } });
  }
}

const PROTECTED_ADMIN_ACCOUNT_TYPES = new Set([
  'OWNER_ADMIN',
  'CLIENT_ADMIN',
  'SCOPED_ADMIN',
  'CLIENT_DEMO_ADMIN',
]);

function isProtectedAdminAccount(user: IUser): boolean {
  if (user.role !== 'USER') return true;
  const acctType = String(user.metadata?.accountType || '');
  return PROTECTED_ADMIN_ACCOUNT_TYPES.has(acctType);
}

const deleteAccountConfirmSchema = z.object({
  otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
  requestId: z.string().trim().min(1).max(100).optional(),
  confirmDeletion: z.literal(true),
  userId: z.string().optional(),
  mobile: z.string().optional(),
});

/**
 * POST /api/auth/account/delete/send-otp
 * Dispatches a dedicated ACCOUNT_DELETION OTP bound to the authenticated customer.
 */
export async function sendAccountDeletionOtp(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = req.user;
  if (!user || user.metadata?.accountDeleted === true) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authenticated customer session required.' },
    });
    return;
  }

  if (isProtectedAdminAccount(user)) {
    res.status(403).json({
      success: false,
      error: {
        code: 'ADMIN_ACCOUNT_PROTECTED',
        message: 'Administrative accounts cannot be deleted through customer self-service.',
      },
    });
    return;
  }

  if (req.body?.userId && String(req.body.userId) !== user._id.toString()) {
    res.status(403).json({
      success: false,
      error: { code: 'CROSS_ACCOUNT_FORBIDDEN', message: 'Cannot request account deletion for another user.' },
    });
    return;
  }

  if (req.body?.mobile) {
    try {
      const requestedMobile = normalizeIndianMobile(String(req.body.mobile));
      if (requestedMobile !== user.mobile) {
        res.status(403).json({
          success: false,
          error: { code: 'CROSS_ACCOUNT_FORBIDDEN', message: 'OTP can only be sent to your verified mobile number.' },
        });
        return;
      }
    } catch {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_MOBILE', message: 'Invalid mobile number format.' },
      });
      return;
    }
  }

  if (!user.mobile || !user.mobileVerified) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VERIFIED_MOBILE_REQUIRED',
        message: 'A verified mobile number is required to delete your account.',
      },
    });
    return;
  }

  const pendingWithdrawals = await WithdrawalRequest.countDocuments({
    userId: user._id,
    status: { $in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] },
  });
  if (pendingWithdrawals > 0) {
    res.status(409).json({
      success: false,
      error: {
        code: 'PENDING_WITHDRAWAL_EXISTS',
        message: 'You have a pending withdrawal request. Please wait until it is resolved before deleting your account.',
      },
    });
    return;
  }

  const result = await createAndSendOtp(user.mobile, 'ACCOUNT_DELETION', req.ip, {
    userId: user._id,
  });

  if (!result.success) {
    const status =
      result.errorCode === 'OTP_COOLDOWN_ACTIVE' ||
      result.errorCode === 'OTP_IN_FLIGHT' ||
      result.errorCode === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
      result.errorCode === 'OTP_DAILY_LIMIT_EXCEEDED'
        ? 429
        : 503;

    res.status(status).json({
      success: false,
      error: {
        code: result.errorCode || 'OTP_DISPATCH_FAILED',
        message: result.error || 'Failed to send deletion verification code.',
        ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {}),
      },
    });
    return;
  }

  const canDiscloseTestOtp = isStagingTestAllowed(user.mobile);

  res.status(200).json({
    success: true,
    message: 'Account deletion verification code sent to your registered mobile number.',
    data: {
      mobile: user.mobile,
      requestId: result.requestId,
      cooldownSeconds: result.cooldownSeconds ?? 60,
      ...(canDiscloseTestOtp && result.rawOtp ? { testOtp: result.rawOtp } : {}),
    },
  });
}

/**
 * POST /api/auth/account/delete
 * Permanently deletes/anonymizes the authenticated customer account after OTP verification,
 * revoking all sessions and push tokens while preserving immutable financial & referral integrity.
 */
export async function deleteCustomerAccount(req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = req.user;
  if (!user || user.metadata?.accountDeleted === true) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authenticated customer session required.' },
    });
    return;
  }

  if (isProtectedAdminAccount(user)) {
    res.status(403).json({
      success: false,
      error: {
        code: 'ADMIN_ACCOUNT_PROTECTED',
        message: 'Administrative accounts cannot be deleted through customer self-service.',
      },
    });
    return;
  }

  const parsed = deleteAccountConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message || 'Valid 6-digit OTP and confirmation are required.',
      },
    });
    return;
  }

  if (parsed.data.userId && parsed.data.userId !== user._id.toString()) {
    res.status(403).json({
      success: false,
      error: { code: 'CROSS_ACCOUNT_FORBIDDEN', message: 'Cannot delete another user account.' },
    });
    return;
  }

  if (parsed.data.mobile) {
    try {
      const requestedMobile = normalizeIndianMobile(parsed.data.mobile);
      if (requestedMobile !== user.mobile) {
        res.status(403).json({
          success: false,
          error: { code: 'CROSS_ACCOUNT_FORBIDDEN', message: 'Cannot delete another user account.' },
        });
        return;
      }
    } catch {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_MOBILE', message: 'Invalid mobile number format.' },
      });
      return;
    }
  }

  if (!user.mobile || !user.mobileVerified) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VERIFIED_MOBILE_REQUIRED',
        message: 'A verified mobile number is required to delete your account.',
      },
    });
    return;
  }

  const pendingWithdrawals = await WithdrawalRequest.countDocuments({
    userId: user._id,
    status: { $in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] },
  });
  if (pendingWithdrawals > 0) {
    res.status(409).json({
      success: false,
      error: {
        code: 'PENDING_WITHDRAWAL_EXISTS',
        message: 'You have a pending withdrawal request. Please wait until it is resolved before deleting your account.',
      },
    });
    return;
  }

  const verifyResult = await verifyOtpChallenge(
    user.mobile,
    parsed.data.otp,
    'ACCOUNT_DELETION',
    req.ip,
    parsed.data.requestId,
    { userId: user._id }
  );

  if (!verifyResult.success) {
    if (verifyResult.reason === 'MAX_ATTEMPTS_EXCEEDED') {
      res.status(429).json({
        success: false,
        error: {
          code: 'MAX_ATTEMPTS_EXCEEDED',
          message: 'Maximum verification attempts exceeded. Please request a new deletion code.',
        },
      });
      return;
    }
    if (verifyResult.reason === 'INVALID_OTP') {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_OTP',
          message: 'Invalid deletion verification code entered.',
          attemptsRemaining: verifyResult.attemptsRemaining,
        },
      });
      return;
    }
    res.status(400).json({
      success: false,
      error: {
        code: 'EXPIRED_OR_NOT_FOUND',
        message: 'Deletion verification code has expired or was not requested for this operation.',
      },
    });
    return;
  }

  const originalMobile = user.mobile;
  const now = new Date();
  const unusablePasswordHash = await hashPassword(crypto.randomBytes(48).toString('hex'));

  // Anonymize PII while keeping immutable _id, referralCode, sponsorId, ancestors, and financial ledger intact
  await User.updateOne(
    { _id: user._id, role: 'USER' },
    {
      $set: {
        name: 'Deleted User',
        status: 'BANNED',
        passwordHash: unusablePasswordHash,
        mobileVerified: false,
        mobileVerifiedAt: null,
        subAdminPermissions: [],
        'metadata.accountDeleted': true,
        'metadata.deletedAt': now,
        'metadata.accountType': 'DELETED_USER',
        'metadata.kycStatus': 'NOT_SUBMITTED',
      },
      $unset: {
        mobile: 1,
        email: 1,
        'metadata.kycDetails': 1,
      },
    }
  );

  await Promise.all([
    revokeAllUserSessions(user._id),
    DevicePushToken.deleteMany({ userId: user._id }),
    OTPChallenge.updateMany(
      { $or: [{ userId: user._id }, { mobile: originalMobile }] },
      { $set: { consumed: true } }
    ),
    AuthSecurityEvent.create({
      userId: user._id,
      eventType: 'ACCOUNT_DELETED',
      mobile: '[REDACTED_DELETED]',
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      metadata: {
        retainedFinancialRecords: true,
        referralTreePreserved: true,
        deletedAt: now.toISOString(),
      },
    }),
  ]);

  res.status(200).json({
    success: true,
    message: 'Your ADPAYON account has been permanently deleted.',
    data: {
      deletedAt: now.toISOString(),
      retainedRecordsDisclosure:
        'Immutable financial ledger entries, withdrawal records, and anonymized referral tree IDs are retained strictly for legal, tax, and anti-fraud compliance.',
    },
  });
}

/**
 * POST /api/privacy/delete-account/send-otp
 * Genuine external web deletion OTP request for customers without app access.
 * Protected against Admin deletion, pending withdrawals, and unverified accounts.
 */
export async function sendWebAccountDeletionOtp(req: Request, res: Response): Promise<void> {
  const rawMobile = String(req.body?.mobile || '').trim();
  let normalizedMobile: string;
  try {
    normalizedMobile = normalizeIndianMobile(rawMobile);
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_MOBILE', message: err.message || 'Valid +91 mobile number is required.' },
    });
    return;
  }

  const user = await User.findOne({ mobile: normalizedMobile });
  if (!user || user.metadata?.accountDeleted === true) {
    res.status(404).json({
      success: false,
      error: { code: 'ACCOUNT_NOT_FOUND', message: 'No active customer account found for this mobile number.' },
    });
    return;
  }

  if (isProtectedAdminAccount(user)) {
    res.status(403).json({
      success: false,
      error: {
        code: 'ADMIN_ACCOUNT_PROTECTED',
        message: 'Administrative accounts cannot be deleted through customer self-service.',
      },
    });
    return;
  }

  if (user.status !== 'ACTIVE' || !user.mobileVerified) {
    res.status(400).json({
      success: false,
      error: { code: 'VERIFIED_MOBILE_REQUIRED', message: 'Account is not active or mobile is not verified.' },
    });
    return;
  }

  const pendingWithdrawals = await WithdrawalRequest.countDocuments({
    userId: user._id,
    status: { $in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] },
  });
  if (pendingWithdrawals > 0) {
    res.status(409).json({
      success: false,
      error: {
        code: 'PENDING_WITHDRAWAL_EXISTS',
        message: 'Pending withdrawal requests must be resolved before account deletion.',
      },
    });
    return;
  }

  const result = await createAndSendOtp(normalizedMobile, 'ACCOUNT_DELETION', req.ip, {
    userId: user._id,
  });

  if (!result.success) {
    const status =
      result.errorCode === 'OTP_COOLDOWN_ACTIVE' ||
      result.errorCode === 'OTP_IN_FLIGHT' ||
      result.errorCode === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
      result.errorCode === 'OTP_DAILY_LIMIT_EXCEEDED'
        ? 429
        : 503;
    res.status(status).json({
      success: false,
      error: {
        code: result.errorCode || 'OTP_DISPATCH_FAILED',
        message: result.error || 'Failed to dispatch deletion verification OTP.',
        ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {}),
      },
    });
    return;
  }

  const canDiscloseTestOtp = isStagingTestAllowed(normalizedMobile);
  res.status(200).json({
    success: true,
    message: 'Deletion verification OTP sent to your registered mobile number.',
    data: {
      mobile: normalizedMobile,
      requestId: result.requestId,
      cooldownSeconds: result.cooldownSeconds ?? 60,
      ...(canDiscloseTestOtp && result.rawOtp ? { testOtp: result.rawOtp } : {}),
    },
  });
}

/**
 * POST /api/privacy/delete-account/confirm
 * Confirms external web account deletion using the dedicated ACCOUNT_DELETION OTP.
 */
export async function confirmWebAccountDeletion(req: Request, res: Response): Promise<void> {
  const schema = z.object({
    mobile: z.string().trim().min(10).max(16),
    otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
    requestId: z.string().trim().min(1).max(100).optional(),
    confirmDeletion: z.literal(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid deletion request.' },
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

  const user = await User.findOne({ mobile: normalizedMobile });
  if (!user || user.metadata?.accountDeleted === true) {
    res.status(404).json({
      success: false,
      error: { code: 'ACCOUNT_NOT_FOUND', message: 'No active customer account found for this mobile number.' },
    });
    return;
  }

  if (isProtectedAdminAccount(user)) {
    res.status(403).json({
      success: false,
      error: {
        code: 'ADMIN_ACCOUNT_PROTECTED',
        message: 'Administrative accounts cannot be deleted through customer self-service.',
      },
    });
    return;
  }

  const pendingWithdrawals = await WithdrawalRequest.countDocuments({
    userId: user._id,
    status: { $in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING'] },
  });
  if (pendingWithdrawals > 0) {
    res.status(409).json({
      success: false,
      error: {
        code: 'PENDING_WITHDRAWAL_EXISTS',
        message: 'Pending withdrawal requests must be resolved before account deletion.',
      },
    });
    return;
  }

  const verifyResult = await verifyOtpChallenge(
    normalizedMobile,
    parsed.data.otp,
    'ACCOUNT_DELETION',
    req.ip,
    parsed.data.requestId,
    { userId: user._id }
  );

  if (!verifyResult.success) {
    res.status(verifyResult.reason === 'MAX_ATTEMPTS_EXCEEDED' ? 429 : 400).json({
      success: false,
      error: {
        code: verifyResult.reason || 'INVALID_OTP',
        message: 'Invalid or expired deletion verification code.',
      },
    });
    return;
  }

  const now = new Date();
  const unusablePasswordHash = await hashPassword(crypto.randomBytes(48).toString('hex'));

  await User.updateOne(
    { _id: user._id, role: 'USER' },
    {
      $set: {
        name: 'Deleted User',
        status: 'BANNED',
        passwordHash: unusablePasswordHash,
        mobileVerified: false,
        mobileVerifiedAt: null,
        subAdminPermissions: [],
        'metadata.accountDeleted': true,
        'metadata.deletedAt': now,
        'metadata.accountType': 'DELETED_USER',
        'metadata.kycStatus': 'NOT_SUBMITTED',
      },
      $unset: {
        mobile: 1,
        email: 1,
        'metadata.kycDetails': 1,
      },
    }
  );

  await Promise.all([
    revokeAllUserSessions(user._id),
    DevicePushToken.deleteMany({ userId: user._id }),
    OTPChallenge.updateMany(
      { $or: [{ userId: user._id }, { mobile: normalizedMobile }] },
      { $set: { consumed: true } }
    ),
    AuthSecurityEvent.create({
      userId: user._id,
      eventType: 'ACCOUNT_DELETED',
      mobile: '[REDACTED_DELETED]',
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
      metadata: {
        channel: 'WEB_PORTAL',
        retainedFinancialRecords: true,
        referralTreePreserved: true,
        deletedAt: now.toISOString(),
      },
    }),
  ]);

  res.status(200).json({
    success: true,
    message: 'Your ADPAYON account has been permanently deleted.',
    data: { deletedAt: now.toISOString() },
  });
}
