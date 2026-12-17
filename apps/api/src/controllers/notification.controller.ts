import { Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import {
  AdminAuditLog,
  DevicePushToken,
  NotificationCampaign,
  PushDeliveryReceipt,
  UserNotification,
} from '../models';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { env } from '../config/env';
import { validateDeepLink } from '../services/notifications/deepLinks';
import {
  getPushProviderDiagnostics,
  isValidPushToken,
  maskPushToken,
} from '../services/notifications/pushProvider';
import {
  estimateAudienceCount,
  runNotificationWorkerTick,
} from '../services/notifications/notificationWorker';

const registerDeviceSchema = z.object({
  token: z.string().trim().min(8).max(256),
  platform: z.enum(['android', 'ios']).default('android'),
  appVersion: z.string().trim().max(32).optional(),
  deviceLabel: z.string().trim().max(64).optional(),
  pushEnabled: z.boolean().optional(),
});

const deactivateDeviceSchema = z.object({
  token: z.string().trim().min(8).max(256),
});

const preferencesSchema = z.object({
  pushEnabled: z.boolean(),
});

const createCampaignSchema = z.object({
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(2).max(500),
  type: z
    .enum([
      'TASK_PUBLISHED',
      'TASK_APPROVED',
      'TASK_REJECTED',
      'WALLET_CREDIT',
      'REFERRAL_JOINED',
      'RANK_UPGRADED',
      'ADMIN_ANNOUNCEMENT',
    ])
    .default('ADMIN_ANNOUNCEMENT'),
  audienceType: z
    .enum(['ALL_ELIGIBLE', 'SELECTED_USERS', 'ACTIVE_USERS', 'RANK_GROUP', 'TASK_ELIGIBLE', 'SINGLE_USER'])
    .default('ALL_ELIGIBLE'),
  audienceFilter: z
    .object({
      userIds: z.array(z.string()).max(1000).optional(),
      rankCodes: z.array(z.string().trim().max(40)).max(20).optional(),
      minRankOrder: z.number().int().min(0).max(20).optional(),
      taskId: z.string().optional(),
      activeWithinDays: z.number().int().min(1).max(365).optional(),
    })
    .optional(),
  deepLink: z
    .object({
      screen: z.string().trim().max(64).optional(),
      params: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
  mode: z.enum(['DRAFT', 'SEND_NOW', 'SCHEDULE']).default('DRAFT'),
  scheduledFor: z.string().datetime().optional(),
  dedupeKey: z.string().trim().min(3).max(180).optional(),
});

const previewAudienceSchema = z.object({
  audienceType: z.enum([
    'ALL_ELIGIBLE',
    'SELECTED_USERS',
    'ACTIVE_USERS',
    'RANK_GROUP',
    'TASK_ELIGIBLE',
    'SINGLE_USER',
  ]),
  audienceFilter: z
    .object({
      userIds: z.array(z.string()).max(1000).optional(),
      rankCodes: z.array(z.string().trim().max(40)).max(20).optional(),
      taskId: z.string().optional(),
      activeWithinDays: z.number().int().min(1).max(365).optional(),
    })
    .optional(),
});

function getActiveEnvironment(): string {
  return env.APP_ENV || env.NODE_ENV || 'development';
}

function serializeDeepLink(dl: any): { screen: string; params?: Record<string, string> } {
  if (!dl || !dl.screen) return { screen: 'Notifications' };
  const params =
    dl.params instanceof Map
      ? Object.fromEntries(dl.params.entries())
      : dl.params && typeof dl.params === 'object'
        ? dl.params
        : undefined;
  return params && Object.keys(params).length > 0 ? { screen: dl.screen, params } : { screen: dl.screen };
}

// ---------------------------------------------------------------------------
// Authenticated User Endpoints
// ---------------------------------------------------------------------------

export async function registerDeviceToken(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = registerDeviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid device token registration payload.' },
    });
    return;
  }

  const allowMock = env.NODE_ENV === 'test' || env.NODE_ENV === 'sandbox' || env.APP_ENV === 'sandbox';
  if (!isValidPushToken(parsed.data.token, allowMock)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_PUSH_TOKEN', message: 'Push token format is not valid.' },
    });
    return;
  }

  const userId = req.user!._id;
  const environment = getActiveEnvironment();
  const now = new Date();

  const existing = await DevicePushToken.findOne({ token: parsed.data.token });
  const ownershipTransferred = Boolean(existing && existing.userId.toString() !== userId.toString());

  const doc = await DevicePushToken.findOneAndUpdate(
    { token: parsed.data.token },
    {
      $set: {
        userId,
        platform: parsed.data.platform,
        environment,
        appVersion: parsed.data.appVersion,
        deviceLabel: parsed.data.deviceLabel,
        active: true,
        pushEnabled: parsed.data.pushEnabled ?? true,
        lastSeenAt: now,
        deactivatedAt: undefined,
        deactivationReason: ownershipTransferred ? 'ACCOUNT_SWITCH' : undefined,
      },
    },
    { upsert: true, returnDocument: 'after' }
  );

  res.status(200).json({
    success: true,
    data: {
      deviceId: doc._id.toString(),
      tokenMasked: maskPushToken(doc.token),
      platform: doc.platform,
      environment: doc.environment,
      active: doc.active,
      pushEnabled: doc.pushEnabled,
      ownershipTransferred,
    },
  });
}

export async function deactivateDeviceToken(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = deactivateDeviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Valid token is required.' },
    });
    return;
  }

  const result = await DevicePushToken.updateOne(
    { token: parsed.data.token, userId: req.user!._id },
    {
      $set: {
        active: false,
        deactivatedAt: new Date(),
        deactivationReason: 'LOGOUT',
      },
    }
  );

  res.status(200).json({
    success: true,
    data: { deactivated: (result.modifiedCount || 0) > 0 },
  });
}

export async function getNotificationPreferences(req: AuthenticatedRequest, res: Response): Promise<void> {
  const devices = await DevicePushToken.find({
    userId: req.user!._id,
    active: true,
  })
    .select('pushEnabled')
    .lean();

  const pushEnabled = devices.length === 0 ? true : devices.some((d) => d.pushEnabled);
  res.status(200).json({
    success: true,
    data: { pushEnabled, activeDeviceCount: devices.length },
  });
}

export async function updateNotificationPreferences(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = preferencesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'pushEnabled boolean is required.' },
    });
    return;
  }

  await DevicePushToken.updateMany(
    { userId: req.user!._id, active: true },
    { $set: { pushEnabled: parsed.data.pushEnabled } }
  );

  res.status(200).json({
    success: true,
    data: { pushEnabled: parsed.data.pushEnabled },
  });
}

export async function listUserNotifications(req: AuthenticatedRequest, res: Response): Promise<void> {
  const userId = req.user!._id;
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
  const unreadOnly = req.query.unreadOnly === 'true';

  const filter: Record<string, unknown> = { userId };
  if (unreadOnly) {
    filter.readAt = null;
  }

  const [items, total, unreadCount] = await Promise.all([
    UserNotification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    UserNotification.countDocuments(filter),
    UserNotification.countDocuments({ userId, readAt: null }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      items: items.map((n) => ({
        id: n._id.toString(),
        title: n.title,
        body: n.body,
        type: n.type,
        deepLink: serializeDeepLink(n.deepLink),
        readAt: n.readAt || null,
        isRead: Boolean(n.readAt),
        pushStatus: n.pushStatus,
        createdAt: n.createdAt,
      })),
      unreadCount,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
}

export async function getUnreadNotificationCount(req: AuthenticatedRequest, res: Response): Promise<void> {
  const unreadCount = await UserNotification.countDocuments({
    userId: req.user!._id,
    readAt: null,
  });

  res.status(200).json({
    success: true,
    data: { unreadCount },
  });
}

export async function markNotificationRead(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid notification ID.' },
    });
    return;
  }

  const now = new Date();
  const doc = await UserNotification.findOneAndUpdate(
    { _id: id, userId: req.user!._id },
    [
      {
        $set: {
          readAt: { $ifNull: ['$readAt', now] },
          acknowledgedAt: { $ifNull: ['$acknowledgedAt', now] },
        },
      },
    ],
    { returnDocument: 'after' }
  );

  if (!doc) {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Notification not found.' },
    });
    return;
  }

  const unreadCount = await UserNotification.countDocuments({
    userId: req.user!._id,
    readAt: null,
  });

  res.status(200).json({
    success: true,
    data: {
      id: doc._id.toString(),
      isRead: true,
      readAt: doc.readAt,
      unreadCount,
    },
  });
}

export async function markAllNotificationsRead(req: AuthenticatedRequest, res: Response): Promise<void> {
  const now = new Date();
  const result = await UserNotification.updateMany(
    { userId: req.user!._id, readAt: null },
    { $set: { readAt: now, acknowledgedAt: now } }
  );

  res.status(200).json({
    success: true,
    data: {
      markedCount: result.modifiedCount || 0,
      unreadCount: 0,
    },
  });
}

// ---------------------------------------------------------------------------
// Admin Endpoints
// ---------------------------------------------------------------------------

export async function getAdminPushProviderStatus(_req: AuthenticatedRequest, res: Response): Promise<void> {
  res.status(200).json({
    success: true,
    data: {
      ...getPushProviderDiagnostics(),
      displayTimezone: 'Asia/Kolkata',
    },
  });
}

export async function previewAdminAudience(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = previewAudienceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Invalid audience filter.' },
    });
    return;
  }

  const filter: Record<string, unknown> = { ...parsed.data.audienceFilter };
  if (parsed.data.audienceFilter?.userIds) {
    filter.userIds = parsed.data.audienceFilter.userIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
  }
  if (parsed.data.audienceFilter?.taskId && Types.ObjectId.isValid(parsed.data.audienceFilter.taskId)) {
    filter.taskId = new Types.ObjectId(parsed.data.audienceFilter.taskId);
  }

  const audienceCount = await estimateAudienceCount(parsed.data.audienceType, filter as any);
  res.status(200).json({
    success: true,
    data: { audienceCount },
  });
}

export async function listAdminNotifications(req: AuthenticatedRequest, res: Response): Promise<void> {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
  const filter: Record<string, unknown> = {};

  if (req.query.status && typeof req.query.status === 'string') {
    filter.status = req.query.status;
  }
  if (req.query.type && typeof req.query.type === 'string') {
    filter.type = req.query.type;
  }
  if (req.query.dateFrom || req.query.dateTo) {
    const range: Record<string, Date> = {};
    if (typeof req.query.dateFrom === 'string' && !Number.isNaN(Date.parse(req.query.dateFrom))) {
      range.$gte = new Date(req.query.dateFrom);
    }
    if (typeof req.query.dateTo === 'string' && !Number.isNaN(Date.parse(req.query.dateTo))) {
      range.$lte = new Date(req.query.dateTo);
    }
    if (Object.keys(range).length > 0) filter.createdAt = range;
  }

  const [items, total] = await Promise.all([
    NotificationCampaign.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    NotificationCampaign.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    data: {
      items: items.map((c) => ({
        id: c._id.toString(),
        title: c.title,
        body: c.body,
        type: c.type,
        status: c.status,
        audienceType: c.audienceType,
        deepLink: serializeDeepLink(c.deepLink),
        scheduledFor: c.scheduledFor,
        startedAt: c.startedAt || null,
        completedAt: c.completedAt || null,
        cancelledAt: c.cancelledAt || null,
        attemptCount: c.attemptCount,
        maxAttempts: c.maxAttempts,
        lastError: c.lastError || null,
        metrics: c.metrics,
        createdAt: c.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
}

export async function getAdminNotificationDetails(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid notification campaign ID.' },
    });
    return;
  }

  const campaign = await NotificationCampaign.findById(id).lean();
  if (!campaign) {
    res.status(404).json({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Notification campaign not found.' },
    });
    return;
  }

  const [readCount, sampleFailures] = await Promise.all([
    UserNotification.countDocuments({ campaignId: campaign._id, readAt: { $ne: null } }),
    PushDeliveryReceipt.find({
      campaignId: campaign._id,
      status: { $in: ['ERROR', 'PERMANENT_FAILURE', 'RETRY_SCHEDULED'] },
    })
      .select('status errorCode errorMessage attempts checkedAt createdAt')
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
  ]);

  res.status(200).json({
    success: true,
    data: {
      campaign: {
        id: campaign._id.toString(),
        title: campaign.title,
        body: campaign.body,
        type: campaign.type,
        status: campaign.status,
        audienceType: campaign.audienceType,
        deepLink: serializeDeepLink(campaign.deepLink),
        scheduledFor: campaign.scheduledFor,
        completedAt: campaign.completedAt || null,
        cancelledAt: campaign.cancelledAt || null,
        lastError: campaign.lastError || null,
        metrics: { ...campaign.metrics, readCount },
        createdAt: campaign.createdAt,
      },
      sampleFailures,
    },
  });
}

export async function createAdminNotification(req: AuthenticatedRequest, res: Response): Promise<void> {
  const parsed = createCampaignSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid notification payload.',
        details: parsed.error.flatten(),
      },
    });
    return;
  }

  const deepLinkCheck = validateDeepLink(parsed.data.deepLink);
  if (!deepLinkCheck.valid) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_DEEP_LINK', message: deepLinkCheck.error || 'Invalid deep link.' },
    });
    return;
  }

  let scheduledFor = new Date();
  let status: 'DRAFT' | 'SCHEDULED' = 'DRAFT';

  if (parsed.data.mode === 'SEND_NOW') {
    status = 'SCHEDULED';
    scheduledFor = new Date();
  } else if (parsed.data.mode === 'SCHEDULE') {
    if (!parsed.data.scheduledFor) {
      res.status(400).json({
        success: false,
        error: { code: 'SCHEDULE_TIME_REQUIRED', message: 'scheduledFor ISO timestamp is required.' },
      });
      return;
    }
    status = 'SCHEDULED';
    scheduledFor = new Date(parsed.data.scheduledFor);
  }

  const rawFilter = parsed.data.audienceFilter || {};
  const audienceFilter: Record<string, unknown> = {};
  if (rawFilter.userIds) {
    audienceFilter.userIds = rawFilter.userIds
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
  }
  if (rawFilter.rankCodes) audienceFilter.rankCodes = rawFilter.rankCodes;
  if (rawFilter.minRankOrder !== undefined) audienceFilter.minRankOrder = rawFilter.minRankOrder;
  if (rawFilter.activeWithinDays) audienceFilter.activeWithinDays = rawFilter.activeWithinDays;
  if (rawFilter.taskId && Types.ObjectId.isValid(rawFilter.taskId)) {
    audienceFilter.taskId = new Types.ObjectId(rawFilter.taskId);
  }

  const audienceCount = await estimateAudienceCount(parsed.data.audienceType, audienceFilter as any);

  try {
    const campaign = await NotificationCampaign.create({
      title: parsed.data.title,
      body: parsed.data.body,
      type: parsed.data.type,
      status,
      dedupeKey: parsed.data.dedupeKey,
      deepLink: deepLinkCheck.value,
      audienceType: parsed.data.audienceType,
      audienceFilter,
      environment: getActiveEnvironment(),
      scheduledFor,
      createdBy: req.user!._id,
      metrics: {
        audienceCount,
        inAppCreated: 0,
        pushAttempted: 0,
        pushAccepted: 0,
        pushFailed: 0,
        invalidTokensCleaned: 0,
      },
    });

    await AdminAuditLog.create({
      adminId: req.user!._id,
      action: 'NOTIFICATION_CAMPAIGN_CREATED',
      targetEntity: 'NotificationCampaign',
      targetId: campaign._id.toString(),
      details: {
        title: campaign.title,
        status: campaign.status,
        audienceType: campaign.audienceType,
        audienceCount,
      },
      ipAddress: req.ip || '127.0.0.1',
    }).catch(() => {});

    res.status(201).json({
      success: true,
      data: {
        id: campaign._id.toString(),
        title: campaign.title,
        status: campaign.status,
        scheduledFor: campaign.scheduledFor,
        audienceCount,
      },
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      res.status(409).json({
        success: false,
        error: { code: 'DUPLICATE_CAMPAIGN', message: 'A notification with this dedupeKey already exists.' },
      });
      return;
    }
    throw err;
  }
}

export async function cancelAdminNotification(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid notification ID.' },
    });
    return;
  }

  const doc = await NotificationCampaign.findOneAndUpdate(
    { _id: id, status: { $in: ['DRAFT', 'SCHEDULED', 'PROCESSING'] } },
    {
      $set: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelledBy: req.user!._id,
        leaseExpiresAt: undefined,
        workerId: undefined,
      },
    },
    { returnDocument: 'after' }
  );

  if (!doc) {
    res.status(404).json({
      success: false,
      error: { code: 'CANNOT_CANCEL', message: 'Notification not found or already completed/cancelled.' },
    });
    return;
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'NOTIFICATION_CAMPAIGN_CANCELLED',
    targetEntity: 'NotificationCampaign',
    targetId: doc._id.toString(),
    details: { status: 'CANCELLED' },
    ipAddress: req.ip || '127.0.0.1',
  }).catch(() => {});

  res.status(200).json({
    success: true,
    data: { id: doc._id.toString(), status: doc.status },
  });
}

export async function retryAdminNotification(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid notification ID.' },
    });
    return;
  }

  const doc = await NotificationCampaign.findOneAndUpdate(
    { _id: id, status: { $in: ['FAILED', 'PARTIAL_FAILURE'] } },
    {
      $set: {
        status: 'SCHEDULED',
        scheduledFor: new Date(),
        nextRetryAt: undefined,
        leaseExpiresAt: undefined,
        workerId: undefined,
        cursorLastUserId: undefined,
        attemptCount: 0,
      },
    },
    { returnDocument: 'after' }
  );

  if (!doc) {
    res.status(404).json({
      success: false,
      error: { code: 'CANNOT_RETRY', message: 'Only FAILED or PARTIAL_FAILURE campaigns can be retried.' },
    });
    return;
  }

  await AdminAuditLog.create({
    adminId: req.user!._id,
    action: 'NOTIFICATION_CAMPAIGN_RETRIED',
    targetEntity: 'NotificationCampaign',
    targetId: doc._id.toString(),
    details: { status: 'SCHEDULED' },
    ipAddress: req.ip || '127.0.0.1',
  }).catch(() => {});

  res.status(200).json({
    success: true,
    data: { id: doc._id.toString(), status: doc.status },
  });
}

export async function triggerAdminProcessDue(_req: AuthenticatedRequest, res: Response): Promise<void> {
  const result = await runNotificationWorkerTick({ maxCampaigns: 5 });
  res.status(200).json({ success: true, data: result });
}
