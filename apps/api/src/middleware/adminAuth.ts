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
