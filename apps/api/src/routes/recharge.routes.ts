import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  getMyRechargeDetail,
  getRechargeConfig,
  getRechargeOperators,
  getRechargePlans,
  listAdminRecharges,
  listMyRecharges,
  postAdminReconcileRecharge,
  postInitiateRecharge,
  postRefreshMyRecharge,
} from '../controllers/recharge.controller';

export const rechargeRouter = Router();

// Customer endpoints
rechargeRouter.get('/recharge/config', requireAuth, getRechargeConfig);
rechargeRouter.get('/recharge/operators', requireAuth, getRechargeOperators);
rechargeRouter.get('/recharge/plans', requireAuth, getRechargePlans);
rechargeRouter.post('/recharge/initiate', requireAuth, postInitiateRecharge);
rechargeRouter.get('/recharge/transactions', requireAuth, listMyRecharges);
rechargeRouter.get('/recharge/transactions/:id', requireAuth, getMyRechargeDetail);
rechargeRouter.post('/recharge/transactions/:id/refresh-status', requireAuth, postRefreshMyRecharge);

// Admin endpoints (RBAC protected; demo-admin mutations blocked by default allowlist)
rechargeRouter.get('/admin/recharges', requireAdmin, listAdminRecharges);
rechargeRouter.post('/admin/recharges/:id/reconcile', requireAdmin, postAdminReconcileRecharge);
