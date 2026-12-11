import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

const isTest = env.NODE_ENV === 'test' || process.env.NODE_ENV === 'test';

/**
 * Rate limiter for authentication attempts (registration, login).
 * Enforces max 30 requests per 15 minutes per IP.
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 2000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many authentication attempts. Please try again after 15 minutes.',
    },
  },
});

/**
 * Strict rate limiter for OTP dispatching.
 * Enforces max 15 OTP requests per 15 minutes per IP in dev/staging/prod, higher ceiling in tests.
 */
export const otpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 2000 : 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'OTP_RATE_LIMIT_EXCEEDED',
      message: 'Too many verification code requests. Please wait before requesting another.',
    },
  },
});

/**
 * Per-user rate limiter for video session endpoints (start/status/cancel/claim).
 * Normal flow uses ~3 requests per video; 60/min per user prevents abuse without blocking normal usage.
 */
export const videoSessionRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isTest ? 100000 : 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: any) => req.user?._id?.toString() || 'anon',
  message: {
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many video session requests. Please wait a moment.',
    },
  },
});
