import { Response, NextFunction } from 'express';
import { AuthenticatedRequest, requireAuth } from './auth.middleware';
import { IUser, User } from '../models';
import {
  isClientStagingContext,
  isDemoAdminRouteAllowed,
  isDemoAdminUser,
} from '../services/stagingDemoAdmin';

/**
 * Super Admin = Active ADMIN without demo restriction or scoped-admin downgrade.
 */
export function isSuperAdminUser(user?: Pick<IUser, 'role' | 'status' | 'mobile' | 'metadata'> | null): boolean {
  if (!user || user.role !== 'ADMIN' || user.status !== 'ACTIVE') return false;
  if (isDemoAdminUser(user)) return false;
  const acctType = user.metadata?.accountType;
  if (acctType === 'SCOPED_ADMIN' || acctType === 'CLIENT_ADMIN') {
    return false;
  }
  return true;
}

/**
 * Enforces strict ADMIN role verification against current database state.
 * Scoped admins (accountType=SCOPED_ADMIN) are restricted to scoped permission routes.
 */
export async function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    await requireAuth(req, res, async () => {
      await verifyAdminRole(req, res, next);
    });
    return;
  }

  await verifyAdminRole(req, res, next);
}

/**
 * Enforces full Super Admin privileges (blocks Demo Admin, Sub-Admin, and Scoped Admin).
 */
export async function requireSuperAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    await requireAuth(req, res, async () => {
      await verifySuperAdminRole(req, res, next);
    });
    return;
  }

  await verifySuperAdminRole(req, res, next);
}

async function verifySuperAdminRole(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
    return;
  }

  const freshUser = await User.findById(req.user._id);
  if (!isSuperAdminUser(freshUser)) {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN_SUPER_ADMIN_ONLY',
        message: 'Super Admin privileges are required for this action',
      },
    });
    return;
  }

  req.user = freshUser!;
  next();
}

async function verifyAdminRole(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
    return;
  }

  const freshUser = await User.findById(req.user._id);
  if (!freshUser || freshUser.status !== 'ACTIVE' || freshUser.role !== 'ADMIN') {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN_ADMIN_ONLY',
        message: 'Administrative privileges required for this action',
      },
    });
    return;
  }

  if (freshUser.metadata?.accountType === 'SCOPED_ADMIN') {
    res.status(403).json({
      success: false,
      error: {
        code: 'FORBIDDEN_SCOPED_ADMIN',
        message: 'Scoped Admin accounts do not have unrestricted Super Admin access to this resource.',
      },
    });
    return;
  }

  if (isDemoAdminUser(freshUser)) {
    if (!isClientStagingContext()) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN_DEMO_ENVIRONMENT',
          message: 'Client demo admin accounts are strictly restricted to staging.',
        },
      });
      return;
    }

    const permissionCheck = isDemoAdminRouteAllowed(req.method, req.originalUrl || req.path);
    if (!permissionCheck.allowed) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN_DEMO_RESTRICTED',
          message: permissionCheck.reason || 'Action restricted in client demo preview mode.',
        },
      });
      return;
    }
  }

  req.user = freshUser;
  next();
}

/**
 * Enforces full ADMIN OR active SUB_ADMIN / SCOPED_ADMIN carrying at least one required permission.
 * Demo Admin remains strictly restricted by the staging RBAC allowlist.
 */
export function requireAdminPermission(required: string | string[]) {
  const requiredList = Array.isArray(required) ? required : [required];

  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    if (!req.user) {
      await requireAuth(req, res, async () => {
        await verifyAdminOrSubAdmin(req, res, next, requiredList);
      });
      return;
    }

    await verifyAdminOrSubAdmin(req, res, next, requiredList);
  };
}

async function verifyAdminOrSubAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
  requiredList: string[]
): Promise<void> {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Authentication required' },
    });
    return;
  }

  const freshUser = await User.findById(req.user._id);
  if (!freshUser || freshUser.status !== 'ACTIVE') {
    res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN_ADMIN_ONLY', message: 'Active administrative access required' },
    });
    return;
  }

  if (freshUser.role === 'ADMIN') {
    if (isDemoAdminUser(freshUser)) {
      if (!isClientStagingContext()) {
        res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN_DEMO_ENVIRONMENT',
            message: 'Client demo admin accounts are strictly restricted to staging.',
          },
        });
        return;
      }
      const permissionCheck = isDemoAdminRouteAllowed(req.method, req.originalUrl || req.path);
      if (!permissionCheck.allowed) {
        res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN_DEMO_RESTRICTED',
            message: permissionCheck.reason || 'Action restricted in client demo preview mode.',
          },
        });
        return;
      }
      req.user = freshUser;
      next();
      return;
    }

    if (freshUser.metadata?.accountType === 'SCOPED_ADMIN') {
      const perms = Array.isArray(freshUser.subAdminPermissions) ? freshUser.subAdminPermissions : [];
      const allowed = requiredList.length === 0 || requiredList.some((p) => perms.includes(p));
      if (!allowed) {
        res.status(403).json({
          success: false,
          error: {
            code: 'FORBIDDEN_SCOPED_ADMIN',
            message: `Missing required Admin permission: ${requiredList.join(' or ')}`,
          },
        });
        return;
      }
    }

    req.user = freshUser;
    next();
    return;
  }

  if (freshUser.role === 'SUB_ADMIN') {
    const perms = Array.isArray(freshUser.subAdminPermissions) ? freshUser.subAdminPermissions : [];
    const allowed = requiredList.length === 0 || requiredList.some((p) => perms.includes(p));
    if (!allowed) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN_SUBADMIN_SCOPE',
          message: `Missing required Sub-Admin permission: ${requiredList.join(' or ')}`,
        },
      });
      return;
    }
    req.user = freshUser;
    next();
    return;
  }

  res.status(403).json({
    success: false,
    error: {
      code: 'FORBIDDEN_ADMIN_ONLY',
      message: 'Administrative privileges required for this action',
    },
  });
}
