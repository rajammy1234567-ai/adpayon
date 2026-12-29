import { Router } from 'express';
import {
  register,
  sendOtp,
  verifyOtp,
  completeOtpRegistration,
  resetPassword,
  login,
  refresh,
  logout,
  getProfile,
  updateProfile,
  sendAccountDeletionOtp,
  deleteCustomerAccount,
  getDevOtpEndpoint,
  startClientDemoReview,
} from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { authRateLimiter, otpRateLimiter } from '../middleware/rateLimiters';

export const authRouter = Router();

// Public Authentication Flow
authRouter.post('/auth/register', authRateLimiter, register);
authRouter.post('/auth/otp/send', otpRateLimiter, sendOtp);
authRouter.post('/auth/otp/verify', otpRateLimiter, verifyOtp);
authRouter.post('/auth/otp/complete-registration', authRateLimiter, completeOtpRegistration);
authRouter.post('/auth/password/reset', otpRateLimiter, resetPassword);
authRouter.post('/auth/login', authRateLimiter, login);
authRouter.post('/auth/refresh', refresh);
authRouter.post('/auth/logout', logout);

// Client-Staging Demo Review Enrollment (in-app test OTP)
authRouter.post('/auth/client-staging/demo-enroll', authRateLimiter, startClientDemoReview);

// Protected User Profile & Account Deletion
authRouter.get('/auth/me', requireAuth, getProfile);
authRouter.patch('/users/profile', requireAuth, updateProfile);
authRouter.post('/auth/account/delete/send-otp', requireAuth, otpRateLimiter, sendAccountDeletionOtp);
authRouter.post('/auth/account/delete', requireAuth, authRateLimiter, deleteCustomerAccount);

// Development Loopback OTP Inspection (only active in development)
authRouter.get('/dev/otp/:mobile', getDevOtpEndpoint);
