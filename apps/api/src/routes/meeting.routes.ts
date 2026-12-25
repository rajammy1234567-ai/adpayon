import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { requireAdmin } from '../middleware/adminAuth';
import {
  adminAnnounceMeeting,
  adminCancelMeeting,
  adminCompleteMeeting,
  adminCreateMeeting,
  adminListMeetings,
  adminPublishMeeting,
  adminSearchMeetingUsers,
  adminUpdateMeeting,
  getCustomerMeetings,
  postCustomerHostDownlineMeeting,
  submitMeetingAttendanceCode,
} from '../controllers/meeting.controller';

export const meetingRouter = Router();

// Customer routes
meetingRouter.get('/meetings', requireAuth, getCustomerMeetings);
meetingRouter.post('/meetings/downline', requireAuth, postCustomerHostDownlineMeeting);
meetingRouter.post('/meetings/:id/attendance', requireAuth, submitMeetingAttendanceCode);

// Admin routes
meetingRouter.get('/admin/meetings', requireAdmin, adminListMeetings);
meetingRouter.get('/admin/meetings/audience-users', requireAdmin, adminSearchMeetingUsers);
meetingRouter.post('/admin/meetings', requireAdmin, adminCreateMeeting);
meetingRouter.put('/admin/meetings/:id', requireAdmin, adminUpdateMeeting);
meetingRouter.post('/admin/meetings/:id/publish', requireAdmin, adminPublishMeeting);
meetingRouter.post('/admin/meetings/:id/cancel', requireAdmin, adminCancelMeeting);
meetingRouter.post('/admin/meetings/:id/complete', requireAdmin, adminCompleteMeeting);
meetingRouter.post('/admin/meetings/:id/announce', requireAdmin, adminAnnounceMeeting);
