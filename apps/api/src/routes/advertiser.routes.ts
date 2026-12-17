import { Router } from 'express';
import { requireAdmin } from '../middleware/adminAuth';
import {
  requireActiveAdvertiser,
  requireAdvertiserAuth,
} from '../middleware/advertiserAuth';
import {
  approveAdminAdvertiser,
  approveAdminAdvertiserCampaign,
  approveAdminAdvertiserTask,
  createAdvertiserCampaign,
  createAdvertiserTask,
  exportAdvertiserCompletionCsv,
  fundAdminAdvertiser,
  getAdminAdvertiserLedger,
  getAdvertiserBudgetLedger,
  getAdvertiserCompletionReport,
  getAdvertiserDashboard,
  getAdvertiserMe,
  listAdminAdvertiserTasks,
  listAdminAdvertisers,
  listAdvertiserCampaigns,
  listAdvertiserTasks,
  loginAdvertiser,
  registerAdvertiser,
  rejectAdminAdvertiser,
  releaseAdminAdvertiserCampaignBudget,
  submitAdvertiserCampaign,
  suspendAdminAdvertiser,
  updateAdvertiserProfile,
} from '../controllers/advertiser.controller';

export const advertiserRouter = Router();

// Public Advertiser Auth
advertiserRouter.post('/advertiser/auth/register', registerAdvertiser);
advertiserRouter.post('/advertiser/auth/login', loginAdvertiser);

// Authenticated Advertiser Portal (PENDING/ACTIVE/SUSPENDED can view status & dashboard)
advertiserRouter.get('/advertiser/me', requireAdvertiserAuth, getAdvertiserMe);
advertiserRouter.patch('/advertiser/profile', requireAdvertiserAuth, updateAdvertiserProfile);
advertiserRouter.get('/advertiser/dashboard', requireAdvertiserAuth, getAdvertiserDashboard);

// Active + Approved Advertiser ONLY (strictly enforced server-side)
advertiserRouter.get('/advertiser/campaigns', requireAdvertiserAuth, requireActiveAdvertiser, listAdvertiserCampaigns);
advertiserRouter.post('/advertiser/campaigns', requireAdvertiserAuth, requireActiveAdvertiser, createAdvertiserCampaign);
advertiserRouter.post('/advertiser/campaigns/:id/submit', requireAdvertiserAuth, requireActiveAdvertiser, submitAdvertiserCampaign);
advertiserRouter.get('/advertiser/tasks', requireAdvertiserAuth, requireActiveAdvertiser, listAdvertiserTasks);
advertiserRouter.post('/advertiser/tasks', requireAdvertiserAuth, requireActiveAdvertiser, createAdvertiserTask);
advertiserRouter.get('/advertiser/budget/ledger', requireAdvertiserAuth, requireActiveAdvertiser, getAdvertiserBudgetLedger);
advertiserRouter.get('/advertiser/reports/completions', requireAdvertiserAuth, requireActiveAdvertiser, getAdvertiserCompletionReport);
advertiserRouter.get('/advertiser/reports/completions/export', requireAdvertiserAuth, requireActiveAdvertiser, exportAdvertiserCompletionCsv);

// Super Admin Advertiser Management (RBAC protected; demo-admin mutations blocked by default allowlist)
advertiserRouter.get('/admin/advertisers', requireAdmin, listAdminAdvertisers);
advertiserRouter.post('/admin/advertisers/:id/approve', requireAdmin, approveAdminAdvertiser);
advertiserRouter.post('/admin/advertisers/:id/reject', requireAdmin, rejectAdminAdvertiser);
advertiserRouter.post('/admin/advertisers/:id/suspend', requireAdmin, suspendAdminAdvertiser);
advertiserRouter.post('/admin/advertisers/:id/fund', requireAdmin, fundAdminAdvertiser);
advertiserRouter.get('/admin/advertisers/:id/ledger', requireAdmin, getAdminAdvertiserLedger);
advertiserRouter.post('/admin/advertisers/campaigns/:id/approve', requireAdmin, approveAdminAdvertiserCampaign);
advertiserRouter.post('/admin/advertisers/campaigns/:id/release-budget', requireAdmin, releaseAdminAdvertiserCampaignBudget);
advertiserRouter.get('/admin/advertisers/tasks', requireAdmin, listAdminAdvertiserTasks);
advertiserRouter.post('/admin/advertisers/tasks/:id/approve', requireAdmin, approveAdminAdvertiserTask);
