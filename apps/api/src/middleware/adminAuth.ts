import { Response, NextFunction } from 'express';
import { AuthenticatedRequest, requireAuth } from './auth.middleware';
import { User } from '../models';
import {
  isClientStagingContext,
  isDemoAdminRouteAllowed,
  isDemoAdminUser,
} from '../services/stagingDemoAdmin';

/**
 * Enforces strict ADMIN role verification against current database state.
 */
export async function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  // First ensure standard authentication succeeded
  if (!req.user) {
    await requireAuth(req, res, async () => {
      await verifyAdminRole(req, res, next);
    });
    return;
  }

  await verifyAdminRole(req, res, next);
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

  // Re-verify against current database state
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
 * Enforces either full ADMIN OR active SUB_ADMIN carrying at least one required permission.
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
