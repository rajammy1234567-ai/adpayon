import { Response } from 'express';
import mongoose, { Types } from 'mongoose';
import crypto from 'node:crypto';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  AdminAuditLog,
  AppConfig,
  ILiveMeeting,
  LiveMeeting,
  LiveMeetingAttendance,
  MeetingAudienceType,
  MeetingPlatform,
  User,
  WalletLedgerEntry,
} from '../models';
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

function normalizeAudienceType(raw: unknown): MeetingAudienceType {
  if (raw === 'SELECTED_USERS') return 'SELECTED_USERS';
  if (raw === 'DOWNLINE') return 'DOWNLINE';
  return 'ALL_USERS';
}

function normalizeAttendanceCode(raw: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function buildUserMeetingVisibilityFilter(user: { _id: Types.ObjectId; ancestors?: Types.ObjectId[] }) {
  const ancestorIds = Array.isArray(user.ancestors) ? user.ancestors : [];
  return {
    $or: [
      { audienceType: 'ALL_USERS' },
      { audienceType: 'SELECTED_USERS', targetUserIds: user._id },
      {
        audienceType: 'DOWNLINE',
        $or: [{ hostUserId: user._id }, { hostUserId: { $in: ancestorIds } }],
      },
    ],
  };
}

function computeMeetingBadges(attendedCount: number, hostedCount: number): string[] {
  const badges: string[] = [];
  if (attendedCount >= 1) badges.push('FIRST_SESSION');
  if (attendedCount >= 5) badges.push('MEETING_REGULAR_5');
  if (attendedCount >= 10) badges.push('LEADERSHIP_SCHOLAR_10');
  if (hostedCount >= 1) badges.push('DOWNLINE_HOST');
  return badges;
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
      agenda = '',
      passcode = '',
      platform,
      meetingUrl,
      scheduledAt,
      durationMinutes = 60,
      audienceType = 'ALL_USERS',
      targetUserIds = [],
      hostUserId,
      attendanceCode = '',
      attendanceRewardPoints = 0,
      recurrenceFrequency = 'NONE',
      weeklyOccurrences = 1,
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

    const normalizedAudience = normalizeAudienceType(audienceType);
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

    let resolvedHostId: Types.ObjectId | null = null;
    let resolvedHostName = '';
    if (normalizedAudience === 'DOWNLINE') {
      if (!hostUserId || !mongoose.Types.ObjectId.isValid(String(hostUserId))) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'A valid hostUserId is required for DOWNLINE audience meetings.',
          },
        });
        return;
      }
      const hostUser = await User.findById(String(hostUserId)).select('_id name status').lean();
      if (!hostUser) {
        res.status(404).json({
          success: false,
          error: { code: 'HOST_NOT_FOUND', message: 'Specified downline host user was not found.' },
        });
        return;
      }
      resolvedHostId = hostUser._id;
      resolvedHostName = hostUser.name;
    }

    const rewardPts = Number(attendanceRewardPoints || 0);
    if (!Number.isInteger(rewardPts) || rewardPts < 0 || rewardPts > 50000) {
      res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'attendanceRewardPoints must be an integer between 0 and 50000.',
        },
      });
      return;
    }

    const cleanCode = normalizeAttendanceCode(attendanceCode);
    const freq = recurrenceFrequency === 'WEEKLY' ? 'WEEKLY' : 'NONE';
    const occurrences =
      freq === 'WEEKLY' ? Math.max(1, Math.min(12, Math.round(Number(weeklyOccurrences) || 1))) : 1;
    const seriesId = freq === 'WEEKLY' ? `SER-${crypto.randomBytes(5).toString('hex').toUpperCase()}` : undefined;

    const isPublished = Boolean(publishImmediately);
    const now = new Date();
    const createdDocs: ILiveMeeting[] = [];

    for (let i = 0; i < occurrences; i += 1) {
      const slotDate = new Date(parsedDate.getTime() + i * 7 * 24 * 60 * 60 * 1000);
      const doc = await LiveMeeting.create({
        title: occurrences > 1 ? `${title.trim()} (Week ${i + 1})` : title.trim(),
        description: String(description || '').trim(),
        agenda: String(agenda || '').trim(),
        passcode: String(passcode || '').trim().slice(0, 64),
        platform,
        meetingUrl: urlCheck.normalizedUrl,
        scheduledAt: slotDate,
        durationMinutes: Math.round(duration),
        status: isPublished ? 'SCHEDULED' : 'DRAFT',
        audienceType: normalizedAudience,
        targetUserIds: parsedTargets,
        hostUserId: resolvedHostId,
        hostName: resolvedHostName,
        attendanceCode: cleanCode,
        attendanceRewardPoints: rewardPts,
        recurrence: {
          frequency: freq,
          seriesId,
          occurrenceNumber: i + 1,
          totalOccurrences: occurrences,
        },
        isPublished,
        publishedAt: isPublished ? now : null,
        createdBy: req.user!._id,
        updatedBy: req.user!._id,
        providerMetadata: { providerMode: 'MANUAL_LINK' },
      });
      createdDocs.push(doc);
    }

    const doc = createdDocs[0];

    await writeMeetingAudit(req, isPublished ? 'MEETING_PUBLISHED' : 'MEETING_CREATED', doc._id.toString(), {
      title: doc.title,
      platform: doc.platform,
      scheduledAt: doc.scheduledAt,
      audienceType: doc.audienceType,
      hostUserId: resolvedHostId?.toString(),
      occurrences,
      attendanceRewardPoints: rewardPts,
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
        hostUserId: doc.hostUserId,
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
        createdCount: createdDocs.length,
        seriesId: seriesId || null,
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
      agenda,
      passcode,
      platform,
      meetingUrl,
      scheduledAt,
      durationMinutes,
      audienceType,
      targetUserIds,
      hostUserId,
      attendanceCode,
      attendanceRewardPoints,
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
    if (agenda !== undefined) {
      meeting.agenda = String(agenda).trim().slice(0, 2000);
    }
    if (passcode !== undefined) {
      meeting.passcode = String(passcode).trim().slice(0, 64);
    }
    if (attendanceCode !== undefined) {
      meeting.attendanceCode = normalizeAttendanceCode(attendanceCode);
    }
    if (attendanceRewardPoints !== undefined) {
      const rewardPts = Number(attendanceRewardPoints);
      if (!Number.isInteger(rewardPts) || rewardPts < 0 || rewardPts > 50000) {
        res.status(400).json({
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: 'attendanceRewardPoints must be an integer between 0 and 50000.',
          },
        });
        return;
      }
      meeting.attendanceRewardPoints = rewardPts;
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
      const normalizedAudience = normalizeAudienceType(audienceType);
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
      if (normalizedAudience === 'DOWNLINE') {
        const nextHostId = hostUserId || meeting.hostUserId;
        if (!nextHostId || !mongoose.Types.ObjectId.isValid(String(nextHostId))) {
          res.status(400).json({
            success: false,
            error: { code: 'VALIDATION_ERROR', message: 'Valid hostUserId required for DOWNLINE meetings.' },
          });
          return;
        }
        const hostUser = await User.findById(String(nextHostId)).select('_id name').lean();
        if (!hostUser) {
          res.status(404).json({
            success: false,
            error: { code: 'HOST_NOT_FOUND', message: 'Host user not found.' },
          });
          return;
        }
        meeting.hostUserId = hostUser._id;
        meeting.hostName = hostUser.name;
      } else {
        meeting.hostUserId = null;
        meeting.hostName = '';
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
      hostUserId: meeting.hostUserId,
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
 * Customer endpoint returning published meetings visible to the authenticated user,
 * meeting attendance/badges summary, and downline host capability.
 */
export async function getCustomerMeetings(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userId = req.user!._id;
    const visibilityFilter = buildUserMeetingVisibilityFilter({
      _id: userId,
      ancestors: req.user!.ancestors,
    });

    const [meetings, attendances, hostedCount, hasActiveDownline, appConfig] = await Promise.all([
      LiveMeeting.find({
        $and: [{ isPublished: true }, visibilityFilter as Record<string, any>],
      } as any)
        .sort({ scheduledAt: -1 })
        .limit(100)
        .lean(),
      LiveMeetingAttendance.find({ userId }).lean(),
      LiveMeeting.countDocuments({ hostUserId: userId, audienceType: 'DOWNLINE', isPublished: true }),
      User.exists({ ancestors: userId, status: 'ACTIVE', role: 'USER' }),
      AppConfig.findOne({ key: 'global' }).select('featureFlags').lean(),
    ]);

    const attendanceByMeeting = new Map<string, (typeof attendances)[number]>();
    let totalAttendancePoints = 0;
    for (const att of attendances) {
      attendanceByMeeting.set(att.meetingId.toString(), att);
      totalAttendancePoints += Number(att.rewardPointsGranted || 0);
    }

    const now = new Date();
    const mapped = meetings.map((m) => {
      const displayStatus = computeMeetingDisplayStatus(m as any, now);
      const canJoin = displayStatus === 'LIVE' || displayStatus === 'UPCOMING';
      const att = attendanceByMeeting.get(m._id.toString());
      return {
        id: m._id.toString(),
        title: m.title,
        description: m.description,
        agenda: m.agenda || '',
        platform: m.platform,
        meetingUrl: canJoin ? m.meetingUrl : '',
        passcode: canJoin ? m.passcode || '' : '',
        scheduledAt: m.scheduledAt,
        durationMinutes: m.durationMinutes,
        audienceType: m.audienceType,
        hostName: m.hostName || (m.audienceType === 'DOWNLINE' ? 'Team Leader' : 'ADPAYON Official'),
        isHost: m.hostUserId ? m.hostUserId.toString() === userId.toString() : false,
        recurrence: m.recurrence || { frequency: 'NONE' },
        hasAttendanceCode: Boolean(m.attendanceCode),
        attendanceRewardPoints: Number(m.attendanceRewardPoints || 0),
        checkedIn: Boolean(att),
        checkedInAt: att?.checkedInAt || null,
        rewardPointsGranted: att?.rewardPointsGranted || 0,
        displayStatus,
        canJoin,
        cancellationReason: displayStatus === 'CANCELLED' ? m.cancellationReason || '' : '',
      };
    });

    // Sort upcoming/live ascending at top while history can be filtered/displayed chronologically
    const upcomingAndLive = mapped
      .filter((m) => m.displayStatus === 'LIVE' || m.displayStatus === 'UPCOMING')
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
    const history = mapped.filter(
      (m) => m.displayStatus !== 'LIVE' && m.displayStatus !== 'UPCOMING'
    );

    const canHostDownline =
      req.user!.status === 'ACTIVE' &&
      Boolean(hasActiveDownline) &&
      (appConfig?.featureFlags?.liveMeetingsDownlineHostEnabled ?? true);

    res.status(200).json({
      success: true,
      data: {
        meetings: [...upcomingAndLive, ...history],
        canHostDownline,
        summary: {
          liveCount: upcomingAndLive.filter((m) => m.displayStatus === 'LIVE').length,
          upcomingCount: upcomingAndLive.filter((m) => m.displayStatus === 'UPCOMING').length,
          attendedCount: attendances.length,
          hostedCount,
          totalAttendancePoints,
          badges: computeMeetingBadges(attendances.length, hostedCount),
        },
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'CUSTOMER_MEETINGS_FAILED', message: err?.message || 'Failed to fetch meetings' },
    });
  }
}

/**
 * POST /api/meetings/downline
 * Authorized downline leader endpoint to schedule a manual Zoom/Google Meet session for their downline.
 * Only admins can set point rewards; leader-hosted meetings always have attendanceRewardPoints = 0.
 */
export async function postCustomerHostDownlineMeeting(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    const user = req.user!;
    if (user.status !== 'ACTIVE') {
      res.status(403).json({
        success: false,
        error: { code: 'ACCOUNT_NOT_ACTIVE', message: 'Active account required to host meetings.' },
      });
      return;
    }

    const appConfig = await AppConfig.findOne({ key: 'global' }).select('featureFlags').lean();
    if (appConfig?.featureFlags?.liveMeetingsDownlineHostEnabled === false) {
      res.status(403).json({
        success: false,
        error: {
          code: 'FEATURE_DISABLED',
          message: 'Downline leader meeting hosting is currently disabled by administrator.',
        },
      });
      return;
    }

    const hasActiveDownline = await User.exists({
      ancestors: user._id,
      status: 'ACTIVE',
      role: 'USER',
    });
    if (!hasActiveDownline) {
      res.status(403).json({
        success: false,
        error: {
          code: 'DOWNLINE_REQUIRED',
          message: 'You need at least one active team member in your downline to host a team meeting.',
        },
      });
      return;
    }

    const {
      title,
      description = '',
      agenda = '',
      passcode = '',
      platform,
      meetingUrl,
      scheduledAt,
      durationMinutes = 45,
      attendanceCode = '',
      recurrenceFrequency = 'NONE',
      weeklyOccurrences = 1,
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
    if (!Number.isFinite(duration) || duration < 10 || duration > 180) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Duration must be between 10 and 180 minutes.' },
      });
      return;
    }

    const freq = recurrenceFrequency === 'WEEKLY' ? 'WEEKLY' : 'NONE';
    const occurrences =
      freq === 'WEEKLY' ? Math.max(1, Math.min(4, Math.round(Number(weeklyOccurrences) || 1))) : 1;
    const seriesId = freq === 'WEEKLY' ? `DL-${crypto.randomBytes(5).toString('hex').toUpperCase()}` : undefined;
    const cleanCode = normalizeAttendanceCode(attendanceCode);
    const now = new Date();
    const created: ILiveMeeting[] = [];

    for (let i = 0; i < occurrences; i += 1) {
      const slotDate = new Date(parsedDate.getTime() + i * 7 * 24 * 60 * 60 * 1000);
      const doc = await LiveMeeting.create({
        title: occurrences > 1 ? `${title.trim()} (Week ${i + 1})` : title.trim(),
        description: String(description || '').trim(),
        agenda: String(agenda || '').trim().slice(0, 2000),
        passcode: String(passcode || '').trim().slice(0, 64),
        platform,
        meetingUrl: urlCheck.normalizedUrl,
        scheduledAt: slotDate,
        durationMinutes: Math.round(duration),
        status: 'SCHEDULED',
        audienceType: 'DOWNLINE',
        targetUserIds: [],
        hostUserId: user._id,
        hostName: user.name,
        attendanceCode: cleanCode,
        attendanceRewardPoints: 0, // Customer-hosted sessions never mint points
        recurrence: {
          frequency: freq,
          seriesId,
          occurrenceNumber: i + 1,
          totalOccurrences: occurrences,
        },
        isPublished: true,
        publishedAt: now,
        createdBy: user._id,
        updatedBy: user._id,
        providerMetadata: { providerMode: 'MANUAL_LINK' },
      });
      created.push(doc);
    }

    const first = created[0];
    await notifyMeetingAnnounced({
      meetingId: first._id.toString(),
      title: first.title,
      platform: first.platform,
      scheduledAt: first.scheduledAt,
      audienceType: 'DOWNLINE',
      hostUserId: user._id,
      announceVersion: 1,
      createdBy: user._id,
    });

    first.lastAnnouncedAt = new Date();
    await first.save();

    res.status(201).json({
      success: true,
      data: {
        meeting: {
          id: first._id.toString(),
          title: first.title,
          scheduledAt: first.scheduledAt,
          audienceType: first.audienceType,
          displayStatus: computeMeetingDisplayStatus(first),
        },
        createdCount: created.length,
        seriesId: seriesId || null,
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: { code: 'DOWNLINE_MEETING_FAILED', message: err?.message || 'Failed to schedule team meeting' },
    });
  }
}

/**
 * POST /api/meetings/:id/attendance
 * Verifies the session's attendance code and records attendance (+ idempotent admin reward if configured).
 */
export async function submitMeetingAttendanceCode(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  const user = req.user!;
  const meetingId = String(req.params.id || '').trim();
  const submittedCode = normalizeAttendanceCode(req.body?.code);

  if (!mongoose.Types.ObjectId.isValid(meetingId)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid meeting ID.' },
    });
    return;
  }

  if (!submittedCode) {
    res.status(400).json({
      success: false,
      error: { code: 'CODE_REQUIRED', message: 'Attendance code is required.' },
    });
    return;
  }

  const session = await mongoose.startSession();
  try {
    type Outcome =
      | { status: 400 | 403 | 404 | 409; code: string; message: string }
      | {
          status: 201;
          data: {
            meetingId: string;
            checkedIn: boolean;
            rewardPointsGranted: number;
            ledgerEntryId: string | null;
          };
        };

    const outcome = await session.withTransaction(async (): Promise<Outcome> => {
      await User.findByIdAndUpdate(
        user._id,
        { $inc: { walletMutationVersion: 1 } },
        { session }
      );

      const meeting: ILiveMeeting | null = await LiveMeeting.findOne({
        $and: [
          { _id: meetingId, isPublished: true },
          buildUserMeetingVisibilityFilter({ _id: user._id, ancestors: user.ancestors }) as Record<string, any>,
        ],
      } as any).session(session);

      if (!meeting) {
        return { status: 404, code: 'MEETING_NOT_FOUND', message: 'Meeting not found or unauthorized.' };
      }
      if (meeting.status === 'CANCELLED') {
        return {
          status: 400,
          code: 'MEETING_CANCELLED',
          message: 'Cannot check in to a cancelled meeting.',
        };
      }
      if (!meeting.attendanceCode) {
        return {
          status: 400,
          code: 'CHECKIN_NOT_ENABLED',
          message: 'Attendance check-in is not enabled for this meeting.',
        };
      }

      const nowMs = Date.now();
      const startMs = new Date(meeting.scheduledAt).getTime();
      const endWindowMs = startMs + Math.max(60, meeting.durationMinutes) * 60 * 1000 + 24 * 60 * 60 * 1000;
      if (nowMs < startMs - 15 * 60 * 1000) {
        return {
          status: 400,
          code: 'MEETING_NOT_STARTED',
          message: 'Attendance check-in opens 15 minutes before the scheduled start time.',
        };
      }
      if (nowMs > endWindowMs) {
        return {
          status: 400,
          code: 'CHECKIN_WINDOW_CLOSED',
          message: 'Attendance check-in window for this session has closed.',
        };
      }

      if (meeting.attendanceCode !== submittedCode) {
        return {
          status: 400,
          code: 'INVALID_ATTENDANCE_CODE',
          message: 'Invalid attendance code. Check with your meeting host.',
        };
      }

      const existing = await LiveMeetingAttendance.findOne({
        meetingId: meeting._id,
        userId: user._id,
      }).session(session);
      if (existing) {
        return {
          status: 409,
          code: 'ALREADY_CHECKED_IN',
          message: 'Attendance has already been recorded for this session.',
        };
      }

      const rewardPoints = Number(meeting.attendanceRewardPoints || 0);
      const [attDoc] = await LiveMeetingAttendance.create(
        [
          {
            meetingId: meeting._id,
            userId: user._id,
            attendanceCodeUsed: submittedCode,
            checkedInAt: new Date(),
            rewardPointsGranted: rewardPoints,
          },
        ],
        { session }
      );

      let ledgerEntryId: Types.ObjectId | null = null;
      if (rewardPoints > 0) {
        const idempotencyKey = `LIVE_MEETING_ATTENDANCE_${meeting._id.toString()}_${user._id.toString()}`;
        const existingLedger = await WalletLedgerEntry.findOne({ idempotencyKey }).session(session);
        if (!existingLedger) {
          const [ledgerDoc] = await WalletLedgerEntry.create(
            [
              {
                userId: user._id,
                entryType: 'TASK_REWARD',
                amountPaise: 0,
                pointsEquivalent: rewardPoints,
                status: 'CONFIRMED',
                balanceBeforePaise: 0,
                balanceAfterPaise: 0,
                referenceEntity: 'LiveMeetingAttendance',
                referenceId: attDoc._id,
                idempotencyKey,
                notes: `Live Meeting Attendance: ${meeting.title}`,
                metadata: {
                  activity: 'LIVE_MEETING_ATTENDANCE',
                  meetingId: meeting._id.toString(),
                  meetingTitle: meeting.title,
                  rewardPolicy: 'REDEEMABLE_V1',
                  rewardClassification: 'PROMOTIONAL_POINTS',
                  unit: 'POINTS',
                  points: rewardPoints,
                },
              },
            ],
            { session }
          );
          ledgerEntryId = ledgerDoc._id;
        } else {
          ledgerEntryId = existingLedger._id;
        }
        attDoc.ledgerEntryId = ledgerEntryId;
        await attDoc.save({ session });
      }

      return {
        status: 201,
        data: {
          meetingId: meeting._id.toString(),
          checkedIn: true,
          rewardPointsGranted: rewardPoints,
          ledgerEntryId: ledgerEntryId ? ledgerEntryId.toString() : null,
        },
      };
    });

    if (outcome.status !== 201) {
      res.status(outcome.status).json({
        success: false,
        error: { code: outcome.code, message: outcome.message },
      });
      return;
    }

    res.status(201).json({ success: true, data: outcome.data });
  } catch (err: any) {
    if (err?.code === 11000) {
      res.status(409).json({
        success: false,
        error: { code: 'ALREADY_CHECKED_IN', message: 'Attendance has already been recorded for this session.' },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: 'ATTENDANCE_FAILED', message: err?.message || 'Failed to record attendance' },
    });
  } finally {
    await session.endSession();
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
