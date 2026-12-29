import crypto from 'node:crypto';
import { Types } from 'mongoose';
import { OTPChallenge, OtpPurpose, AuthSecurityEvent, OtpRateLimit } from '../models';
import { getSmsProvider } from './sms';
import { env } from '../config/env';
import { logger } from '../config/logger';

export const OTP_EXPIRY_MS = 5 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_OTP_ATTEMPTS = 3;
export const MAX_OTP_PER_HOUR = 5;
export const MAX_OTP_PER_DAY = 10;
const IN_FLIGHT_LOCK_MS = 15 * 1000;

export type SendOtpErrorCode =
  | 'OTP_COOLDOWN_ACTIVE'
  | 'OTP_IN_FLIGHT'
  | 'OTP_HOURLY_LIMIT_EXCEEDED'
  | 'OTP_DAILY_LIMIT_EXCEEDED'
  | 'SMS_PROVIDER_UNAVAILABLE'
  | 'OTP_DISPATCH_FAILED';

export interface SendOtpResult {
  success: boolean;
  error?: string;
  errorCode?: SendOtpErrorCode;
  retryAfterSeconds?: number;
  cooldownSeconds?: number;
  requestId?: string;
  rawOtp?: string;
}

export interface VerifyOtpResult {
  success: boolean;
  reason?: 'EXPIRED_OR_NOT_FOUND' | 'MAX_ATTEMPTS_EXCEEDED' | 'INVALID_OTP';
  attemptsRemaining?: number;
}

/**
 * Computes deterministic HMAC-SHA256 hash of mobile, OTP code, and purpose.
 */
export function computeOtpHash(mobile: string, otp: string, purpose: string): string {
  return crypto
    .createHmac('sha256', env.OTP_HMAC_SECRET)
    .update(`${mobile}:${otp}:${purpose}`)
    .digest('hex');
}

async function releaseInFlightLock(mobile: string): Promise<void> {
  await OtpRateLimit.updateOne({ mobile }, { $set: { inFlightUntil: null } }).catch(() => {});
}

/**
 * Generates and issues a cryptographically secure 6-digit OTP challenge with:
 * - Atomic in-flight dispatch lock (prevents concurrent duplicate SMS)
 * - 60-second resend cooldown
 * - Distributed DB-backed hourly (5/hr) and daily (10/day) mobile limits
 * - 5-minute expiry and unique requestId binding
 */
export async function createAndSendOtp(
  mobile: string,
  purpose: OtpPurpose,
  ipAddress?: string,
  options: { skipRateLimit?: boolean; userId?: Types.ObjectId } = {}
): Promise<SendOtpResult> {
  const now = new Date();
  const inFlightUntil = new Date(now.getTime() + IN_FLIGHT_LOCK_MS);
  const expiresAtWindow = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  let lockAcquired = false;

  try {
    if (!options.skipRateLimit) {
      // Ensure rate-limit document exists without failing on concurrent inserts
      await OtpRateLimit.updateOne(
        { mobile },
        {
          $setOnInsert: {
            mobile,
            lastSentAt: null,
            inFlightUntil: null,
            hourWindowStart: now,
            hourCount: 0,
            dayWindowStart: now,
            dayCount: 0,
            expiresAt: expiresAtWindow,
          },
        },
        { upsert: true }
      );

      const cooldownCutoff = new Date(now.getTime() - OTP_RESEND_COOLDOWN_MS);
      const acquiredDoc = await OtpRateLimit.findOneAndUpdate(
        {
          mobile,
          $and: [
            { $or: [{ inFlightUntil: null }, { inFlightUntil: { $lte: now } }] },
            { $or: [{ lastSentAt: null }, { lastSentAt: { $lte: cooldownCutoff } }] },
          ],
        },
        { $set: { inFlightUntil, expiresAt: expiresAtWindow } },
        { new: true }
      );

      if (!acquiredDoc) {
        const currentDoc = await OtpRateLimit.findOne({ mobile }).lean();
        if (currentDoc?.inFlightUntil && currentDoc.inFlightUntil.getTime() > now.getTime()) {
          return {
            success: false,
            errorCode: 'OTP_IN_FLIGHT',
            retryAfterSeconds: Math.max(1, Math.ceil((currentDoc.inFlightUntil.getTime() - now.getTime()) / 1000)),
            error: 'An OTP request is already in progress. Please wait a moment.',
          };
        }
        const remainingMs = currentDoc?.lastSentAt
          ? Math.max(0, OTP_RESEND_COOLDOWN_MS - (now.getTime() - currentDoc.lastSentAt.getTime()))
          : OTP_RESEND_COOLDOWN_MS;
        const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
        return {
          success: false,
          errorCode: 'OTP_COOLDOWN_ACTIVE',
          retryAfterSeconds,
          error: `Please wait ${retryAfterSeconds} seconds before requesting another verification code.`,
        };
      }

      lockAcquired = true;

      // Enforce distributed hourly (5) & daily (10) limits
      const hourElapsed = now.getTime() - acquiredDoc.hourWindowStart.getTime();
      const effectiveHourStart = hourElapsed >= 60 * 60 * 1000 ? now : acquiredDoc.hourWindowStart;
      const effectiveHourCount = hourElapsed >= 60 * 60 * 1000 ? 0 : acquiredDoc.hourCount;

      if (effectiveHourCount >= MAX_OTP_PER_HOUR) {
        await releaseInFlightLock(mobile);
        lockAcquired = false;
        const retryAfterSeconds = Math.max(1, Math.ceil((60 * 60 * 1000 - hourElapsed) / 1000));
        return {
          success: false,
          errorCode: 'OTP_HOURLY_LIMIT_EXCEEDED',
          retryAfterSeconds,
          error: 'Hourly OTP request limit reached. Please try again later.',
        };
      }

      const dayElapsed = now.getTime() - acquiredDoc.dayWindowStart.getTime();
      const effectiveDayStart = dayElapsed >= 24 * 60 * 60 * 1000 ? now : acquiredDoc.dayWindowStart;
      const effectiveDayCount = dayElapsed >= 24 * 60 * 60 * 1000 ? 0 : acquiredDoc.dayCount;

      if (effectiveDayCount >= MAX_OTP_PER_DAY) {
        await releaseInFlightLock(mobile);
        lockAcquired = false;
        const retryAfterSeconds = Math.max(1, Math.ceil((24 * 60 * 60 * 1000 - dayElapsed) / 1000));
        return {
          success: false,
          errorCode: 'OTP_DAILY_LIMIT_EXCEEDED',
          retryAfterSeconds,
          error: 'Daily OTP request limit reached. Please try again tomorrow.',
        };
      }

      // 1. Invalidate any existing active challenges for this mobile and purpose
      await OTPChallenge.deleteMany({ mobile, purpose });

      // 2. Generate secure 6-digit OTP using CSPRNG and bind to unique requestId
      const rawOtp = crypto.randomInt(100000, 1000000).toString();
      const requestId = crypto.randomUUID();
      const otpHash = computeOtpHash(mobile, rawOtp, purpose);
      const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);

      const challengeDoc = await OTPChallenge.create({
        mobile,
        purpose,
        userId: options.userId || null,
        requestId,
        otpHash,
        attempts: 0,
        consumed: false,
        expiresAt,
      });

      // 3. Dispatch via active provider
      const provider = getSmsProvider();
      const sendResult = await provider.sendOtp(mobile, rawOtp, purpose);
      if (!sendResult.success) {
        await OTPChallenge.deleteOne({ _id: challengeDoc._id }).catch(() => {});
        await releaseInFlightLock(mobile);
        lockAcquired = false;
        logger.error(
          { provider: provider.name, purpose, requestId, err: sendResult.error },
          'Failed to dispatch OTP via SMS provider'
        );
        return {
          success: false,
          errorCode: 'SMS_PROVIDER_UNAVAILABLE',
          error: sendResult.error || 'SMS provider is temporarily unavailable.',
        };
      }

      // 4. Commit rate-limit counters & release in-flight lock
      await OtpRateLimit.updateOne(
        { mobile },
        {
          $set: {
            lastSentAt: now,
            inFlightUntil: null,
            hourWindowStart: effectiveHourStart,
            hourCount: effectiveHourCount + 1,
            dayWindowStart: effectiveDayStart,
            dayCount: effectiveDayCount + 1,
            expiresAt: expiresAtWindow,
          },
        }
      );
      lockAcquired = false;

      // 5. Log security audit event (never log rawOtp)
      await AuthSecurityEvent.create({
        eventType: 'OTP_SENT',
        mobile,
        ipAddress,
        metadata: {
          purpose,
          requestId,
          provider: provider.name,
          messageId: sendResult.messageId,
        },
      });

      return {
        success: true,
        rawOtp,
        requestId,
        cooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
      };
    }

    // skipRateLimit path (strictly for isolated tests when explicitly requested)
    await OTPChallenge.deleteMany({ mobile, purpose });
    const rawOtp = crypto.randomInt(100000, 1000000).toString();
    const requestId = crypto.randomUUID();
    const otpHash = computeOtpHash(mobile, rawOtp, purpose);
    const expiresAt = new Date(now.getTime() + OTP_EXPIRY_MS);
    await OTPChallenge.create({
      mobile,
      purpose,
      userId: options.userId || null,
      requestId,
      otpHash,
      attempts: 0,
      consumed: false,
      expiresAt,
    });

    const provider = getSmsProvider();
    const sendResult = await provider.sendOtp(mobile, rawOtp, purpose);
    if (!sendResult.success) {
      return {
        success: false,
        errorCode: 'SMS_PROVIDER_UNAVAILABLE',
        error: sendResult.error || 'Failed to send verification code',
      };
    }

    await AuthSecurityEvent.create({
      eventType: 'OTP_SENT',
      mobile,
      ipAddress,
      metadata: { purpose, requestId, provider: provider.name, messageId: sendResult.messageId },
    });

    return {
      success: true,
      rawOtp,
      requestId,
      cooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
    };
  } catch (err: unknown) {
    if (lockAcquired) {
      await releaseInFlightLock(mobile);
    }
    logger.error(
      { err: err instanceof Error ? err.message : 'Unknown OTP error', purpose },
      'Error creating OTP challenge'
    );
    return {
      success: false,
      errorCode: 'OTP_DISPATCH_FAILED',
      error: 'Could not generate verification code',
    };
  }
}

/**
 * Atomically verifies an OTP challenge with timing-safe comparison,
 * max 3 attempt limits, requestId binding, and single-use replay protection.
 */
export async function verifyOtpChallenge(
  mobile: string,
  candidateOtp: string,
  purpose: OtpPurpose,
  ipAddress?: string,
  requestId?: string,
  options: { userId?: Types.ObjectId } = {}
): Promise<VerifyOtpResult> {
  const now = new Date();

  // 1. Find unconsumed and unexpired challenge bound to mobile, purpose, optional userId, and optional requestId
  const challenge = await OTPChallenge.findOne({
    mobile,
    purpose,
    ...(options.userId ? { userId: options.userId } : {}),
    ...(requestId ? { requestId } : {}),
    consumed: false,
    expiresAt: { $gt: now },
  });

  if (!challenge) {
    return { success: false, reason: 'EXPIRED_OR_NOT_FOUND' };
  }

  // 2. Enforce maximum 3 attempts
  if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
    await OTPChallenge.deleteOne({ _id: challenge._id });
    await AuthSecurityEvent.create({
      eventType: 'OTP_FAILED',
      mobile,
      ipAddress,
      metadata: { purpose, requestId: challenge.requestId, reason: 'MAX_ATTEMPTS_EXCEEDED' },
    });
    return { success: false, reason: 'MAX_ATTEMPTS_EXCEEDED', attemptsRemaining: 0 };
  }

  // 3. Timing-safe HMAC hash comparison
  const candidateHash = computeOtpHash(mobile, candidateOtp, purpose);
  const candidateBuf = Buffer.from(candidateHash, 'hex');
  const storedBuf = Buffer.from(challenge.otpHash, 'hex');

  const isMatch =
    candidateBuf.length === storedBuf.length &&
    crypto.timingSafeEqual(candidateBuf, storedBuf);

  if (!isMatch) {
    const incremented = await OTPChallenge.findOneAndUpdate(
      { _id: challenge._id, consumed: false, attempts: { $lt: MAX_OTP_ATTEMPTS } },
      { $inc: { attempts: 1 } },
      { new: true }
    );
    const updatedAttempts = incremented ? incremented.attempts : MAX_OTP_ATTEMPTS;

    if (updatedAttempts >= MAX_OTP_ATTEMPTS) {
      await OTPChallenge.deleteOne({ _id: challenge._id });
    }

    await AuthSecurityEvent.create({
      eventType: 'OTP_FAILED',
      mobile,
      ipAddress,
      metadata: { purpose, requestId: challenge.requestId, attempt: updatedAttempts },
    });

    if (updatedAttempts >= MAX_OTP_ATTEMPTS) {
      return {
        success: false,
        reason: 'MAX_ATTEMPTS_EXCEEDED',
        attemptsRemaining: 0,
      };
    }

    return {
      success: false,
      reason: 'INVALID_OTP',
      attemptsRemaining: Math.max(0, MAX_OTP_ATTEMPTS - updatedAttempts),
    };
  }

  // 4. Atomic single-use consumption (guards against concurrent race conditions and expiry)
  const consumedDoc = await OTPChallenge.findOneAndUpdate(
    {
      _id: challenge._id,
      consumed: false,
      attempts: { $lt: MAX_OTP_ATTEMPTS },
      expiresAt: { $gt: new Date() },
    },
    { $set: { consumed: true } },
    { new: true }
  );

  if (!consumedDoc || consumedDoc.consumed !== true) {
    return { success: false, reason: 'EXPIRED_OR_NOT_FOUND' };
  }

  // 5. Log verification success
  await AuthSecurityEvent.create({
    eventType: 'OTP_VERIFIED',
    mobile,
    ipAddress,
    metadata: { purpose, requestId: challenge.requestId },
  });

  // Delete consumed record immediately
  await OTPChallenge.deleteOne({ _id: challenge._id });

  return { success: true };
}
