import { Router } from 'express';
import {
  loginAdmin,
  verifyAdminMfa,
  logoutAdmin,
  getAdminProfile,
  updateAdminMobile,
  authorizeClientAdmin,
  provisionStagingDemoAdmin,
  listSubAdmins,
  createOrUpdateSubAdmin,
  updateSubAdminPermissions,
} from '../controllers/adminAuth.controller';
import { requireAdmin, requireAdminPermission } from '../middleware/adminAuth';
import { authRateLimiter } from '../middleware/rateLimiters';

export const adminAuthRouter = Router();

// Publicly reachable admin login and MFA verification (strictly rate-limited)
adminAuthRouter.post('/admin/auth/login', authRateLimiter, loginAdmin);
adminAuthRouter.post('/admin/auth/mfa-verify', authRateLimiter, verifyAdminMfa);

// Authenticated admin & active sub-admin identity endpoints
adminAuthRouter.post('/admin/auth/logout', requireAdminPermission([]), logoutAdmin);
adminAuthRouter.get('/admin/auth/me', requireAdminPermission([]), getAdminProfile);
adminAuthRouter.put('/admin/auth/admin-mobile', requireAdmin, updateAdminMobile);
adminAuthRouter.post('/admin/auth/client-admins', requireAdmin, authorizeClientAdmin);
adminAuthRouter.post('/admin/staging/demo-admin', requireAdmin, provisionStagingDemoAdmin);

// Scoped Sub-Admin Management (strictly Super Admin only)
adminAuthRouter.get('/admin/sub-admins', requireAdmin, listSubAdmins);
adminAuthRouter.post('/admin/sub-admins', requireAdmin, createOrUpdateSubAdmin);
adminAuthRouter.put('/admin/sub-admins/:id', requireAdmin, updateSubAdminPermissions);
