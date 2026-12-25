import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdminPermission } from '../middleware/adminAuth';
import {
  adminCreateSocialMediaTask,
  adminListSocialMediaAuditLogs,
  adminListSocialMediaSubmissions,
  adminListSocialMediaTasks,
  adminReviewSocialMediaSubmission,
  adminUpdateSocialMediaTask,
  getSocialMediaDashboard,
  resubmitSocialMediaProof,
  submitSocialMediaProof,
  updateSocialMediaHandles,
} from '../controllers/socialMedia.controller';

export const socialMediaRouter = Router();

socialMediaRouter.get('/social-media/dashboard', requireAuth, getSocialMediaDashboard);
socialMediaRouter.put('/social-media/handles', requireAuth, updateSocialMediaHandles);
socialMediaRouter.post('/social-media/submissions', requireAuth, submitSocialMediaProof);
socialMediaRouter.put('/social-media/submissions/:id/resubmit', requireAuth, resubmitSocialMediaProof);

socialMediaRouter.get(
  '/admin/social-media/tasks',
  requireAdminPermission(['SOCIAL_MEDIA_VIEW', 'SOCIAL_MEDIA_MANAGE', 'SOCIAL_MEDIA_REVIEW']),
  adminListSocialMediaTasks
);
socialMediaRouter.post(
  '/admin/social-media/tasks',
  requireAdminPermission('SOCIAL_MEDIA_MANAGE'),
  adminCreateSocialMediaTask
);
socialMediaRouter.put(
  '/admin/social-media/tasks/:id',
  requireAdminPermission('SOCIAL_MEDIA_MANAGE'),
  adminUpdateSocialMediaTask
);
socialMediaRouter.get(
  '/admin/social-media/submissions',
  requireAdminPermission(['SOCIAL_MEDIA_VIEW', 'SOCIAL_MEDIA_REVIEW']),
  adminListSocialMediaSubmissions
);
socialMediaRouter.post(
  '/admin/social-media/submissions/:id/review',
  requireAdminPermission('SOCIAL_MEDIA_REVIEW'),
  adminReviewSocialMediaSubmission
);
socialMediaRouter.get(
  '/admin/social-media/audit-logs',
  requireAdminPermission(['SOCIAL_MEDIA_VIEW', 'SOCIAL_MEDIA_REVIEW']),
  adminListSocialMediaAuditLogs
);
