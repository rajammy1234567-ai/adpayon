import { Router } from 'express';
import {
  loginAdmin,
  verifyAdminMfa,
  logoutAdmin,
  getAdminProfile,
  updateAdminMobile,
  authorizeClientAdmin,
  provisionStagingDemoAdmin,
} from '../controllers/adminAuth.controller';
import { requireAdmin } from '../middleware/adminAuth';
import { authRateLimiter } from '../middleware/rateLimiters';

export const adminAuthRouter = Router();

// Publicly reachable admin login and MFA verification (strictly rate-limited)
adminAuthRouter.post('/admin/auth/login', authRateLimiter, loginAdmin);
adminAuthRouter.post('/admin/auth/mfa-verify', authRateLimiter, verifyAdminMfa);

// Authenticated admin identity endpoints
adminAuthRouter.post('/admin/auth/logout', requireAdmin, logoutAdmin);
adminAuthRouter.get('/admin/auth/me', requireAdmin, getAdminProfile);
adminAuthRouter.put('/admin/auth/admin-mobile', requireAdmin, updateAdminMobile);
adminAuthRouter.post('/admin/auth/client-admins', requireAdmin, authorizeClientAdmin);
adminAuthRouter.post('/admin/staging/demo-admin', requireAdmin, provisionStagingDemoAdmin);
