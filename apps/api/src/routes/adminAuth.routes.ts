import { Router } from 'express';
import {
  loginAdmin,
  logoutAdmin,
  getAdminProfile,
  changeOwnAdminPassword,
  updateAdminMobile,
  authorizeClientAdmin,
  provisionStagingDemoAdmin,
  listSubAdmins,
  createOrUpdateSubAdmin,
  updateSubAdminPermissions,
} from '../controllers/adminAuth.controller';
import { requireAdminPermission, requireSuperAdmin } from '../middleware/adminAuth';
import { authRateLimiter } from '../middleware/rateLimiters';

export const adminAuthRouter = Router();

// Direct Admin/Sub-Admin ID + Password Login (strictly rate-limited, no public registration, no MFA)
adminAuthRouter.post('/admin/auth/login', authRateLimiter, loginAdmin);

// Authenticated Admin & Sub-Admin identity & self-password rotation endpoints
adminAuthRouter.post('/admin/auth/logout', requireAdminPermission([]), logoutAdmin);
adminAuthRouter.get('/admin/auth/me', requireAdminPermission([]), getAdminProfile);
adminAuthRouter.post('/admin/auth/change-password', requireAdminPermission([]), changeOwnAdminPassword);
adminAuthRouter.put('/admin/auth/admin-mobile', requireSuperAdmin, updateAdminMobile);
adminAuthRouter.post('/admin/auth/client-admins', requireSuperAdmin, authorizeClientAdmin);
adminAuthRouter.post('/admin/staging/demo-admin', requireSuperAdmin, provisionStagingDemoAdmin);

// Super Admin Management of Admin & Sub-Admin accounts + scoped permissions
adminAuthRouter.get('/admin/sub-admins', requireSuperAdmin, listSubAdmins);
adminAuthRouter.post('/admin/sub-admins', requireSuperAdmin, createOrUpdateSubAdmin);
adminAuthRouter.put('/admin/sub-admins/:id', requireSuperAdmin, updateSubAdminPermissions);
adminAuthRouter.put('/admin/sub-admins/:id/permissions', requireSuperAdmin, updateSubAdminPermissions);
adminAuthRouter.get('/admin/accounts', requireSuperAdmin, listSubAdmins);
adminAuthRouter.post('/admin/accounts', requireSuperAdmin, createOrUpdateSubAdmin);
adminAuthRouter.put('/admin/accounts/:id', requireSuperAdmin, updateSubAdminPermissions);
