import { Response } from 'express';
import mongoose, { Types } from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { AdminAuditLog, ILiveMeeting, LiveMeeting, MeetingPlatform, User } from '../models';
import { notifyMeetingAnnounced } from '../services/notifications/notificationEvents';

export type CustomerMeetingDisplayStatus =
  | 'LIVE'
  | 'UPCOMING'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'COMPLETED';

/**
 * Validates that a meeting URL is a genuine HTTPS Google Meet or Zoom link.
 */
export function validateMeetingUrl(
  platform: MeetingPlatform,
  rawUrl: string
): { valid: boolean; normalizedUrl?: string; error?: string } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Meeting URL is required.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Meeting URL must be a valid HTTPS URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Meeting URL must use HTTPS.' };
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname || '/';

  if (platform === 'GOOGLE_MEET') {
    if (host !== 'meet.google.com') {
      return {
        valid: false,
        error: 'Google Meet URL must use host meet.google.com.',
      };
    }
    const slug = path.replace(/^\/+|\/+$/g, '');
    if (!slug || slug.length < 3) {
      return {
        valid: false,
        error: 'Google Meet URL must include a valid meeting code.',
      };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  if (platform === 'ZOOM') {
    const isZoomHost = host === 'zoom.us' || host.endsWith('.zoom.us');
    if (!isZoomHost) {
      return {
        valid: false,
        error: 'Zoom URL must use a zoom.us domain.',
      };
    }
    const isZoomPath =
      /^\/j\/[A-Za-z0-9_-]+/.test(path) ||
      /^\/wc\/join\/[A-Za-z0-9_-]+/.test(path) ||
      /^\/my\/[A-Za-z0-9._-]+/.test(path);
    if (!isZoomPath) {
      return {
        valid: false,
        error: 'Zoom URL must be a valid /j/, /wc/join/, or /my/ meeting link.',
      };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  }

  return { valid: false, error: 'Unsupported meeting platform.' };
}

export function computeMeetingDisplayStatus(
  meeting: Pick<ILiveMeeting, 'status' | 'scheduledAt' | 'durationMinutes' | 'isPublished'>,
  now: Date = new Date()
): CustomerMeetingDisplayStatus {
  if (meeting.status === 'CANCELLED') return 'CANCELLED';
  if (meeting.status === 'COMPLETED') return 'COMPLETED';

  const startMs = new Date(meeting.scheduledAt).getTime();
  const durationMs = Math.max(5, Number(meeting.durationMinutes || 60)) * 60 * 1000;
  const endMs = startMs + durationMs;
  const nowMs = now.getTime();

  if (nowMs > endMs) return 'EXPIRED';
  if (nowMs >= startMs && nowMs <= endMs) return 'LIVE';
  return 'UPCOMING';
}

function parseTargetUserIds(rawIds: unknown): Types.ObjectId[] {
  if (!Array.isArray(rawIds)) return [];
  const valid: Types.ObjectId[] = [];
  for (const item of rawIds) {
    const str = String(item || '').trim();
    if (mongoose.Types.ObjectId.isValid(str)) {
      valid.push(new mongoose.Types.ObjectId(str));
    }
  }
  return valid;
}

async function writeMeetingAudit(
  req: AuthenticatedRequest,
  actionType: string,
  targetId: string,
  metadata: Record<string, unknown>
): Promise<void> {
  if (!req.user?._id) return;
  await AdminAuditLog.create({
    adminId: req.user._id,
    action: actionType,
    targetEntity: 'LiveMeeting',
    targetId,
    details: metadata,
    ipAddress: req.ip || '127.0.0.1',
  });
}

/**
 * GET /api/admin/meetings
 */
export async function adminListMeetings(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const statusFilter = req.query.status ? String(req.query.status).toUpperCase() : undefined;
    const query: Record<string, unknown> = {};
    if (statusFilter && ['DRAFT', 'SCHEDULED', 'LIVE', 'COMPLETED', 'CANCELLED'].includes(statusFilter)) {
      query.status = statusFilter;
    }

    const meetings = await LiveMeeting.find(query)
      .sort({ scheduledAt: -1, createdAt: -1 })
      .limit(100)
      .lean();

    const now = new Date();
    const enriched = meetings.map((m) => ({
      ...m,
      id: m._id.toString(),
      displayStatus: computeMeetingDisplayStatus(m as any, now),
    }));

    res.status(200).json({
      success: true,
      data: { meetings: enriched },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'MEETING_LIST_FAILED', message: err?.message || 'Failed to load meetings' },
    });
  }
}

/**
 * POST /api/admin/meetings
 */
export async function adminCreateMeeting(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const {
      title,
      description = '',
      platform,
      meetingUrl,
      scheduledAt,
      durationMinutes = 60,
      audienceType = 'ALL_USERS',
      targetUserIds = [],
      publishImmediately = false,
      sendAnnouncement = false,
    } = req.body || {};

    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Meeting title is required.' },
      });
      return;
    }

    if (platform !== 'GOOGLE_MEET' && platform !== 'ZOOM') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Platform must be GOOGLE_MEET or ZOOM.' },
      });
      return;
    }

    const urlCheck = validateMeetingUrl(platform, meetingUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_MEETING_URL', message: urlCheck.error || 'Invalid meeting URL.' },
      });
      return;
    }

    const parsedDate = new Date(scheduledAt);
    if (!scheduledAt || Number.isNaN(parsedDate.getTime())) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Valid scheduled date/time is required.' },
      });
      return;
    }

    const duration = Number(durationMinutes);
    if (!Number.isFinite(duration) || duration < 5 || duration > 480) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Duration must be between 5 and 480 minutes.' },
      });
      return;
    }

    const normalizedAudience = audienceType === 'SELECTED_USERS' ? 'SELECTED_USERS' : 'ALL_USERS';
    const parsedTargets = parseTargetUserIds(targetUserIds);
    if (normalizedAudience === 'SELECTED_USERS' && parsedTargets.length === 0) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Select at least one valid user ID for SELECTED_USERS audience.',
        },
      });
      return;
    }

    const isPublished = Boolean(publishImmediately);
    const now = new Date();

    const doc = await LiveMeeting.create({
      title: title.trim(),
      description: String(description || '').trim(),
      platform,
      meetingUrl: urlCheck.normalizedUrl,
      scheduledAt: parsedDate,
      durationMinutes: Math.round(duration),
      status: isPublished ? 'SCHEDULED' : 'DRAFT',
      audienceType: normalizedAudience,
      targetUserIds: parsedTargets,
      isPublished,
      publishedAt: isPublished ? now : null,
      createdBy: req.user!._id,
      updatedBy: req.user!._id,
      providerMetadata: { providerMode: 'MANUAL_LINK' },
    });

    await writeMeetingAudit(req, isPublished ? 'MEETING_PUBLISHED' : 'MEETING_CREATED', doc._id.toString(), {
      title: doc.title,
      platform: doc.platform,
      scheduledAt: doc.scheduledAt,
      audienceType: doc.audienceType,
      isPublished,
    });

    let announcementCreated = false;
    if (isPublished && sendAnnouncement) {
      const announceResult = await notifyMeetingAnnounced({
        meetingId: doc._id.toString(),
        title: doc.title,
        platform: doc.platform,
        scheduledAt: doc.scheduledAt,
        audienceType: doc.audienceType,
        targetUserIds: doc.targetUserIds,
        announceVersion: 1,
        createdBy: req.user!._id,
      });
      announcementCreated = announceResult.created;
      if (announcementCreated) {
        doc.lastAnnouncedAt = new Date();
        await doc.save();
      }
    }

    res.status(201).json({
      success: true,
      data: {
        meeting: {
          ...doc.toObject(),
          id: doc._id.toString(),
          displayStatus: computeMeetingDisplayStatus(doc),
        },
        announcementCreated,
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'MEETING_CREATE_FAILED', message: err?.message || 'Failed to create meeting' },
    });
  }
}

/**
 * PUT /api/admin/meetings/:id
 */
export async function adminUpdateMeeting(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const meeting = await LiveMeeting.findById(req.params.id);
    if (!meeting) {
      res.status(404).json({
        success: false,
        error: { code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' },
      });
      return;
    }

    const {
      title,
      description,
      platform,
      meetingUrl,
      scheduledAt,
      durationMinutes,
      audienceType,
      targetUserIds,
      isPublished,
    } = req.body || {};

    const nextPlatform: MeetingPlatform =
      platform === 'GOOGLE_MEET' || platform === 'ZOOM' ? platform : meeting.platform;

    if (meetingUrl !== undefined || platform !== undefined) {
      const urlToCheck = meetingUrl !== undefined ? meetingUrl : meeting.meetingUrl;
      const urlCheck = validateMeetingUrl(nextPlatform, urlToCheck);
      if (!urlCheck.valid || !urlCheck.normalizedUrl) {
        res.status(400).json({
          success: false,
          error: { code: 'INVALID_MEETING_URL', message: urlCheck.error || 'Invalid meeting URL.' },
        });
        return;
      }
      meeting.platform = nextPlatform;
      meeting.meetingUrl = urlCheck.normalizedUrl;
    }

    if (title !== undefined) {
      if (!String(title).trim()) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Meeting title cannot be empty.' },
        });
        return;
      }
      meeting.title = String(title).trim();
    }

    if (description !== undefined) {
      meeting.description = String(description).trim();
    }

    if (scheduledAt !== undefined) {
      const parsedDate = new Date(scheduledAt);
      if (Number.isNaN(parsedDate.getTime())) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid scheduledAt value.' },
        });
        return;
      }
      meeting.scheduledAt = parsedDate;
    }

    if (durationMinutes !== undefined) {
      const duration = Number(durationMinutes);
      if (!Number.isFinite(duration) || duration < 5 || duration > 480) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Duration must be between 5 and 480 minutes.' },
        });
        return;
      }
      meeting.durationMinutes = Math.round(duration);
    }

    if (audienceType !== undefined) {
      const normalizedAudience = audienceType === 'SELECTED_USERS' ? 'SELECTED_USERS' : 'ALL_USERS';
      meeting.audienceType = normalizedAudience;
      if (targetUserIds !== undefined) {
        meeting.targetUserIds = parseTargetUserIds(targetUserIds);
      }
      if (normalizedAudience === 'SELECTED_USERS' && meeting.targetUserIds.length === 0) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Select at least one valid user ID for SELECTED_USERS audience.',
          },
        });
        return;
      }
    } else if (targetUserIds !== undefined) {
      meeting.targetUserIds = parseTargetUserIds(targetUserIds);
    }

    if (typeof isPublished === 'boolean') {
      meeting.isPublished = isPublished;
      if (isPublished && !meeting.publishedAt) {
        meeting.publishedAt = new Date();
      }
      if (isPublished && meeting.status === 'DRAFT') {
        meeting.status = 'SCHEDULED';
      } else if (!isPublished && meeting.status === 'SCHEDULED') {
        meeting.status = 'DRAFT';
      }
    }

    meeting.updatedBy = req.user!._id;
    await meeting.save();

    await writeMeetingAudit(req, 'MEETING_UPDATED', meeting._id.toString(), {
      title: meeting.title,
      platform: meeting.platform,
      scheduledAt: meeting.scheduledAt,
      status: meeting.status,
      isPublished: meeting.isPublished,
    });

    res.status(200).json({
      success: true,
      data: {
        meeting: {
          ...meeting.toObject(),
          id: meeting._id.toString(),
          displayStatus: computeMeetingDisplayStatus(meeting),
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'MEETING_UPDATE_FAILED', message: err?.message || 'Failed to update meeting' },
    });
  }
}

/**
 * POST /api/admin/meetings/:id/publish
 */
export async function adminPublishMeeting(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const meeting = await LiveMeeting.findById(req.params.id);
    if (!meeting) {
      res.status(404).json({
        success: false,
        error: { code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' },
      });
      return;
    }
    if (meeting.status === 'CANCELLED' || meeting.status === 'COMPLETED') {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_STATUS_TRANSITION',
          message: `Cannot publish a ${meeting.status.toLowerCase()} meeting.`,
        },
      });
      return;
    }

    meeting.isPublished = true;
    meeting.status = 'SCHEDULED';
    meeting.publishedAt = meeting.publishedAt || new Date();
    meeting.updatedBy = req.user!._id;
    await meeting.save();

    await writeMeetingAudit(req, 'MEETING_PUBLISHED', meeting._id.toString(), {
      title: meeting.title,
      platform: meeting.platform,
      scheduledAt: meeting.scheduledAt,
    });

    res.status(200).json({
      success: true,
      data: {
        meeting: {
          ...meeting.toObject(),
          id: meeting._id.toString(),
          displayStatus: computeMeetingDisplayStatus(meeting),
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'MEETING_PUBLISH_FAILED', message: err?.message || 'Failed to publish meeting' },
    });
  }
}

/**
 * POST /api/admin/meetings/:id/cancel
 */
export async function adminCancelMeeting(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const meeting = await LiveMeeting.findById(req.params.id);
    if (!meeting) {
      res.status(404).json({
        success: false,
        error: { code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' },
      });
      return;
    }
    if (meeting.status === 'COMPLETED') {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_STATUS_TRANSITION', message: 'Completed meeting cannot be cancelled.' },
      });
      return;
    }

    meeting.status = 'CANCELLED';
    meeting.cancelledAt = new Date();
    meeting.cancellationReason = String(req.body?.reason || '').trim().slice(0, 300);
    meeting.updatedBy = req.user!._id;
    await meeting.save();

    await writeMeetingAudit(req, 'MEETING_CANCELLED', meeting._id.toString(), {
      title: meeting.title,
      reason: meeting.cancellationReason,
    });

    res.status(200).json({
      success: true,
      data: {
        meeting: {
          ...meeting.toObject(),
          id: meeting._id.toString(),
          displayStatus: computeMeetingDisplayStatus(meeting),
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'MEETING_CANCEL_FAILED', message: err?.message || 'Failed to cancel meeting' },
    });
  }
}

/**
 * POST /api/admin/meetings/:id/complete
 */
export async function adminCompleteMeeting(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const meeting = await LiveMeeting.findById(req.params.id);
    if (!meeting) {
      res.status(404).json({
        success: false,
        error: { code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' },
      });
      return;
    }
    if (meeting.status === 'CANCELLED') {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_STATUS_TRANSITION', message: 'Cancelled meeting cannot be marked completed.' },
      });
      return;
    }

    meeting.status = 'COMPLETED';
    meeting.completedAt = new Date();
    meeting.updatedBy = req.user!._id;
    await meeting.save();

    await writeMeetingAudit(req, 'MEETING_COMPLETED', meeting._id.toString(), {
      title: meeting.title,
    });

    res.status(200).json({
      success: true,
      data: {
        meeting: {
          ...meeting.toObject(),
          id: meeting._id.toString(),
          displayStatus: computeMeetingDisplayStatus(meeting),
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'MEETING_COMPLETE_FAILED', message: err?.message || 'Failed to complete meeting' },
    });
  }
}

/**
 * POST /api/admin/meetings/:id/announce
 */
export async function adminAnnounceMeeting(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const meeting = await LiveMeeting.findById(req.params.id);
    if (!meeting) {
      res.status(404).json({
        success: false,
        error: { code: 'MEETING_NOT_FOUND', message: 'Meeting not found.' },
      });
      return;
    }
    if (!meeting.isPublished) {
      res.status(400).json({
        success: false,
        error: { code: 'MEETING_NOT_PUBLISHED', message: 'Publish the meeting before sending an announcement.' },
      });
      return;
    }
    if (meeting.status === 'CANCELLED' || meeting.status === 'COMPLETED') {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_STATUS_TRANSITION',
          message: `Cannot announce a ${meeting.status.toLowerCase()} meeting.`,
        },
      });
      return;
    }

    const version = meeting.lastAnnouncedAt ? Math.floor(meeting.lastAnnouncedAt.getTime() / 1000) : 1;
    const result = await notifyMeetingAnnounced({
      meetingId: meeting._id.toString(),
      title: meeting.title,
      platform: meeting.platform,
      scheduledAt: meeting.scheduledAt,
      audienceType: meeting.audienceType,
      targetUserIds: meeting.targetUserIds,
      announceVersion: version + 1,
      createdBy: req.user!._id,
    });

    meeting.lastAnnouncedAt = new Date();
    meeting.updatedBy = req.user!._id;
    await meeting.save();

    await writeMeetingAudit(req, 'MEETING_ANNOUNCED', meeting._id.toString(), {
      title: meeting.title,
      campaignId: result.campaignId,
      audienceType: meeting.audienceType,
    });

    res.status(200).json({
      success: true,
      data: {
        announced: true,
        campaignId: result.campaignId || null,
        lastAnnouncedAt: meeting.lastAnnouncedAt,
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'MEETING_ANNOUNCE_FAILED', message: err?.message || 'Failed to announce meeting' },
    });
  }
}

/**
 * GET /api/meetings
 * Customer endpoint returning published meetings visible to the authenticated user.
 */
export async function getCustomerMeetings(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.user!._id;
    const meetings = await LiveMeeting.find({
      isPublished: true,
      $or: [
        { audienceType: 'ALL_USERS' },
        { audienceType: 'SELECTED_USERS', targetUserIds: userId },
      ],
    })
      .sort({ scheduledAt: 1 })
      .limit(50)
      .lean();

    const now = new Date();
    const mapped = meetings.map((m) => {
      const displayStatus = computeMeetingDisplayStatus(m as any, now);
      const canJoin = displayStatus === 'LIVE' || displayStatus === 'UPCOMING';
      return {
        id: m._id.toString(),
        title: m.title,
        description: m.description,
        platform: m.platform,
        meetingUrl: canJoin ? m.meetingUrl : '',
        scheduledAt: m.scheduledAt,
        durationMinutes: m.durationMinutes,
        displayStatus,
        canJoin,
        cancellationReason: displayStatus === 'CANCELLED' ? m.cancellationReason || '' : '',
      };
    });

    res.status(200).json({
      success: true,
      data: { meetings: mapped },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'CUSTOMER_MEETINGS_FAILED', message: err?.message || 'Failed to fetch meetings' },
    });
  }
}

/**
 * GET /api/admin/meetings/audience-users
 * Lightweight user search for SELECTED_USERS audience picker.
 */
export async function adminSearchMeetingUsers(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const q = String(req.query.q || '').trim();
    const filter: Record<string, unknown> = { role: 'USER', status: 'ACTIVE' };
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { mobile: { $regex: q, $options: 'i' } },
      ];
    }
    const users = await User.find(filter)
      .select('_id name mobile')
      .sort({ createdAt: -1 })
      .limit(25)
      .lean();

    res.status(200).json({
      success: true,
      data: {
        users: users.map((u) => ({
          id: u._id.toString(),
          name: u.name,
          mobile: u.mobile,
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'USER_SEARCH_FAILED', message: err?.message || 'Failed to search users' },
    });
  }
}
