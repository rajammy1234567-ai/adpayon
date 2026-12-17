import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  cancelAdminNotification,
  createAdminNotification,
  deactivateDeviceToken,
  getAdminNotificationDetails,
  getAdminPushProviderStatus,
  getNotificationPreferences,
  getUnreadNotificationCount,
  listAdminNotifications,
  listUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  previewAdminAudience,
  registerDeviceToken,
  retryAdminNotification,
  triggerAdminProcessDue,
  updateNotificationPreferences,
} from '../controllers/notification.controller';

export const notificationRouter = Router();

// Authenticated User routes
notificationRouter.post('/notifications/devices', requireAuth, registerDeviceToken);
notificationRouter.delete('/notifications/devices', requireAuth, deactivateDeviceToken);
notificationRouter.get('/notifications/preferences', requireAuth, getNotificationPreferences);
notificationRouter.patch('/notifications/preferences', requireAuth, updateNotificationPreferences);
notificationRouter.get('/notifications/unread-count', requireAuth, getUnreadNotificationCount);
notificationRouter.post('/notifications/read-all', requireAuth, markAllNotificationsRead);
notificationRouter.post('/notifications/:id/read', requireAuth, markNotificationRead);
notificationRouter.get('/notifications', requireAuth, listUserNotifications);

// Admin routes (strictly RBAC protected; Demo Admin mutations denied by default allowlist)
notificationRouter.get('/admin/notifications/provider/status', requireAdmin, getAdminPushProviderStatus);
notificationRouter.post('/admin/notifications/preview-audience', requireAdmin, previewAdminAudience);
notificationRouter.post('/admin/notifications/process-due', requireAdmin, triggerAdminProcessDue);
notificationRouter.get('/admin/notifications', requireAdmin, listAdminNotifications);
notificationRouter.post('/admin/notifications', requireAdmin, createAdminNotification);
notificationRouter.get('/admin/notifications/:id', requireAdmin, getAdminNotificationDetails);
notificationRouter.post('/admin/notifications/:id/cancel', requireAdmin, cancelAdminNotification);
notificationRouter.post('/admin/notifications/:id/retry', requireAdmin, retryAdminNotification);
