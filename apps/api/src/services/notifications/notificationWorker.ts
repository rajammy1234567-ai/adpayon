import os from 'node:os';
import { Types } from 'mongoose';
import {
  DevicePushToken,
  INotificationCampaign,
  NotificationCampaign,
  PushDeliveryReceipt,
  User,
  UserNotification,
} from '../../models';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { getPushProvider, PushMessagePayload } from './pushProvider';

const LEASE_DURATION_MS = 60 * 1000; // 60s distributed worker lease
const DEFAULT_BATCH_SIZE = 200; // Bounded batch size so 6,000+ users never load into memory
const BASE_BACKOFF_MS = 10 * 1000;
const MAX_BACKOFF_MS = 15 * 60 * 1000;

export function buildWorkerId(): string {
  return `${os.hostname()}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
}

export function computeBackoffMs(attemptCount: number): number {
  const exp = Math.min(attemptCount, 6);
  const raw = Math.min(BASE_BACKOFF_MS * Math.pow(2, exp), MAX_BACKOFF_MS);
  const jitter = Math.floor(Math.random() * 2000);
  return raw + jitter;
}

/**
 * Builds the MongoDB filter for eligible recipients based on campaign audienceType.
 * Uses only existing User attributes; never loads unnecessary PII.
 */
export function buildAudienceUserQuery(
  campaign: Pick<INotificationCampaign, 'audienceType' | 'audienceFilter'>
): Record<string, unknown> {
  const base: Record<string, unknown> = {
    role: 'USER',
    status: 'ACTIVE',
  };

  switch (campaign.audienceType) {
    case 'SINGLE_USER':
    case 'SELECTED_USERS': {
      const ids = (campaign.audienceFilter?.userIds || []).filter((id) =>
        Types.ObjectId.isValid(id)
      );
      return { ...base, _id: { $in: ids.length > 0 ? ids : [new Types.ObjectId('000000000000000000000000')] } };
    }
    case 'ACTIVE_USERS': {
      const days = campaign.audienceFilter?.activeWithinDays || 30;
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      return { ...base, updatedAt: { $gte: since } };
    }
    case 'RANK_GROUP': {
      const rankCodes = campaign.audienceFilter?.rankCodes;
      if (Array.isArray(rankCodes) && rankCodes.length > 0) {
        return { ...base, 'metadata.currentRankCode': { $in: rankCodes } };
      }
      return base;
    }
    case 'DOWNLINE': {
      const hostId = campaign.audienceFilter?.hostUserId;
      if (hostId && Types.ObjectId.isValid(hostId)) {
        return {
          ...base,
          $or: [{ ancestors: hostId }, { _id: hostId }],
        };
      }
      return { ...base, _id: new Types.ObjectId('000000000000000000000000') };
    }
    case 'TASK_ELIGIBLE':
    case 'ALL_ELIGIBLE':
    default:
      return base;
  }
}

export async function estimateAudienceCount(
  audienceType: INotificationCampaign['audienceType'],
  audienceFilter: INotificationCampaign['audienceFilter']
): Promise<number> {
  const query = buildAudienceUserQuery({ audienceType, audienceFilter } as INotificationCampaign);
  return User.countDocuments(query);
}

/**
 * Atomically claims one due NotificationCampaign using a distributed lease.
 * Prevents concurrent workers from claiming the same job.
 */
export async function claimNextDueCampaign(
  workerId: string,
  now: Date = new Date()
): Promise<INotificationCampaign | null> {
  const leaseExpiresAt = new Date(now.getTime() + LEASE_DURATION_MS);

  return NotificationCampaign.findOneAndUpdate(
    {
      $or: [
        {
          status: 'SCHEDULED',
          scheduledFor: { $lte: now },
          $or: [{ nextRetryAt: { $exists: false } }, { nextRetryAt: null }, { nextRetryAt: { $lte: now } }],
        },
        {
          status: 'PROCESSING',
          leaseExpiresAt: { $lte: now },
        },
      ],
    },
    {
      $set: {
        status: 'PROCESSING',
        workerId,
        leaseExpiresAt,
        startedAt: now,
      },
      $inc: { attemptCount: 1 },
    },
    {
      sort: { scheduledFor: 1, _id: 1 },
      returnDocument: 'after',
    }
  );
}

export interface ProcessCampaignResult {
  campaignId: string;
  status: string;
  inAppCreated: number;
  pushAttempted: number;
  pushAccepted: number;
  pushFailed: number;
  invalidTokensCleaned: number;
  batchesProcessed: number;
}

/**
 * Processes a claimed campaign in bounded cursor batches.
 * Never loads all users/tokens into memory at once.
 */
export async function processClaimedCampaign(
  campaign: INotificationCampaign,
  options: { workerId: string; batchSize?: number; maxBatches?: number }
): Promise<ProcessCampaignResult> {
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const maxBatches = options.maxBatches ?? 50; // Safety bound per tick
  const provider = getPushProvider();

  let batchesProcessed = 0;
  let totalInAppCreated = 0;
  let totalPushAttempted = 0;
  let totalPushAccepted = 0;
  let totalPushFailed = 0;
  let totalInvalidTokensCleaned = 0;
  let hadTransientFailure = false;
  let lastError: string | undefined;

  let cursorId: Types.ObjectId | undefined = campaign.cursorLastUserId;
  const baseUserQuery = buildAudienceUserQuery(campaign);
  const audienceCount = await User.countDocuments(baseUserQuery);

  const deepLinkObj = campaign.deepLink?.screen
    ? {
        screen: campaign.deepLink.screen,
        params:
          campaign.deepLink.params instanceof Map
            ? Object.fromEntries(campaign.deepLink.params.entries())
            : campaign.deepLink.params,
      }
    : { screen: 'Notifications' };

  while (batchesProcessed < maxBatches) {
    // Re-check cancellation before each batch
    const freshState = await NotificationCampaign.findById(campaign._id)
      .select('status workerId')
      .lean();
    if (!freshState || freshState.status === 'CANCELLED') {
      return {
        campaignId: campaign._id.toString(),
        status: 'CANCELLED',
        inAppCreated: totalInAppCreated,
        pushAttempted: totalPushAttempted,
        pushAccepted: totalPushAccepted,
        pushFailed: totalPushFailed,
        invalidTokensCleaned: totalInvalidTokensCleaned,
        batchesProcessed,
      };
    }

    const pageQuery: Record<string, unknown> = cursorId
      ? { ...baseUserQuery, _id: { ...(baseUserQuery._id as any), $gt: cursorId } }
      : { ...baseUserQuery };

    // Handle SELECTED_USERS / SINGLE_USER where baseUserQuery._id is { $in: [...] }
    if (cursorId && (baseUserQuery._id as any)?.$in) {
      pageQuery.$and = [{ _id: baseUserQuery._id }, { _id: { $gt: cursorId } }];
      delete pageQuery._id;
    }

    const users = await User.find(pageQuery)
      .select('_id metadata')
      .sort({ _id: 1 })
      .limit(batchSize)
      .lean();

    if (users.length === 0) {
      break;
    }

    batchesProcessed++;
    const userIds = users.map((u) => u._id);
    cursorId = users[users.length - 1]._id;

    // 1. Idempotent in-app notification creation (unique { userId, dedupeKey })
    const dedupeBase = campaign.dedupeKey || `campaign:${campaign._id.toString()}`;
    const bulkOps = users.map((u) => ({
      updateOne: {
        filter: { userId: u._id, dedupeKey: dedupeBase },
        update: {
          $setOnInsert: {
            userId: u._id,
            campaignId: campaign._id,
            dedupeKey: dedupeBase,
            title: campaign.title,
            body: campaign.body,
            type: campaign.type,
            deepLink: deepLinkObj,
            pushStatus: provider.isEnabled ? 'QUEUED' : 'SKIPPED_DISABLED',
          },
        },
        upsert: true,
      },
    }));

    const bulkRes = await UserNotification.bulkWrite(bulkOps, { ordered: false });
    totalInAppCreated += bulkRes.upsertedCount || 0;

    // 2. Fetch active push tokens for this batch in the same environment ONLY
    if (provider.isEnabled) {
      const tokens = await DevicePushToken.find({
        userId: { $in: userIds },
        environment: campaign.environment,
        active: true,
        pushEnabled: true,
      })
        .select('_id userId token')
        .lean();

      const notifications = await UserNotification.find({
        userId: { $in: userIds },
        dedupeKey: dedupeBase,
        pushStatus: { $in: ['QUEUED', 'NOT_SENT'] },
      })
        .select('_id userId')
        .lean();

      const notifByUser = new Map<string, Types.ObjectId>();
      for (const n of notifications) {
        notifByUser.set(n.userId.toString(), n._id);
      }

      const tokensByUser = new Map<string, typeof tokens>();
      for (const t of tokens) {
        const uid = t.userId.toString();
        const arr = tokensByUser.get(uid) || [];
        arr.push(t);
        tokensByUser.set(uid, arr);
      }

      // Mark users without active tokens as SKIPPED_NO_TOKEN
      const noTokenNotifIds: Types.ObjectId[] = [];
      const messages: PushMessagePayload[] = [];
      const msgMeta: Array<{ tokenDoc: (typeof tokens)[number]; userNotificationId: Types.ObjectId }> = [];

      for (const n of notifications) {
        const userTokens = tokensByUser.get(n.userId.toString()) || [];
        if (userTokens.length === 0) {
          noTokenNotifIds.push(n._id);
          continue;
        }
        for (const t of userTokens) {
          messages.push({
            to: t.token,
            title: campaign.title,
            body: campaign.body,
            channelId:
              campaign.type === 'WALLET_CREDIT'
                ? 'rewards'
                : campaign.type === 'TASK_PUBLISHED'
                  ? 'tasks'
                  : 'default',
            sound: 'default',
            priority: 'high',
            data: {
              notificationId: n._id.toString(),
              campaignId: campaign._id.toString(),
              type: campaign.type,
              dedupeKey: dedupeBase,
              deepLink: deepLinkObj,
            },
          });
          msgMeta.push({ tokenDoc: t, userNotificationId: n._id });
        }
      }

      if (noTokenNotifIds.length > 0) {
        await UserNotification.updateMany(
          { _id: { $in: noTokenNotifIds } },
          { $set: { pushStatus: 'SKIPPED_NO_TOKEN' } }
        );
      }

      if (messages.length > 0) {
        totalPushAttempted += messages.length;
        const tickets = await provider.sendBatch(messages);
        const receiptDocs: Array<any> = [];
        const invalidTokenIds: Types.ObjectId[] = [];
        const acceptedNotifIds: Types.ObjectId[] = [];
        const failedNotifUpdates: Array<{ id: Types.ObjectId; err: string }> = [];

        for (let i = 0; i < tickets.length; i++) {
          const ticket = tickets[i];
          const meta = msgMeta[i];
          if (!meta) continue;

          if (ticket.status === 'ok' && ticket.ticketId) {
            totalPushAccepted++;
            acceptedNotifIds.push(meta.userNotificationId);
            receiptDocs.push({
              campaignId: campaign._id,
              userNotificationId: meta.userNotificationId,
              userId: meta.tokenDoc.userId,
              tokenId: meta.tokenDoc._id,
              provider: provider.name,
              ticketId: ticket.ticketId,
              status: 'PENDING_RECEIPT',
              attempts: 1,
              nextAttemptAt: new Date(Date.now() + 30 * 1000),
            });
          } else if (ticket.status === 'error') {
            totalPushFailed++;
            lastError = ticket.errorMessage || ticket.errorCode;
            if (ticket.transient) {
              hadTransientFailure = true;
            }
            if (ticket.invalidToken) {
              invalidTokenIds.push(meta.tokenDoc._id);
            }
            failedNotifUpdates.push({
              id: meta.userNotificationId,
              err: ticket.errorCode || 'PUSH_ERROR',
            });
            receiptDocs.push({
              campaignId: campaign._id,
              userNotificationId: meta.userNotificationId,
              userId: meta.tokenDoc.userId,
              tokenId: meta.tokenDoc._id,
              provider: provider.name,
              status: ticket.transient ? 'RETRY_SCHEDULED' : 'PERMANENT_FAILURE',
              errorCode: ticket.errorCode,
              errorMessage: ticket.errorMessage,
              attempts: 1,
              nextAttemptAt: ticket.transient
                ? new Date(Date.now() + computeBackoffMs(campaign.attemptCount))
                : undefined,
            });
          }
        }

        if (receiptDocs.length > 0) {
          await PushDeliveryReceipt.insertMany(receiptDocs, { ordered: false });
        }
        if (invalidTokenIds.length > 0) {
          const deactivateRes = await DevicePushToken.updateMany(
            { _id: { $in: invalidTokenIds }, active: true },
            {
              $set: {
                active: false,
                deactivatedAt: new Date(),
                deactivationReason: 'DEVICE_NOT_REGISTERED',
              },
            }
          );
          totalInvalidTokensCleaned += deactivateRes.modifiedCount || 0;
        }
        if (acceptedNotifIds.length > 0) {
          await UserNotification.updateMany(
            { _id: { $in: acceptedNotifIds } },
            { $set: { pushStatus: 'PROVIDER_ACCEPTED' } }
          );
        }
        for (const f of failedNotifUpdates) {
          await UserNotification.updateOne(
            { _id: f.id, pushStatus: { $ne: 'PROVIDER_ACCEPTED' } },
            { $set: { pushStatus: 'FAILED', pushError: f.err } }
          );
        }
      }
    }

    // Renew worker lease & persist cursor after every batch
    await NotificationCampaign.updateOne(
      { _id: campaign._id, workerId: options.workerId },
      {
        $set: {
          cursorLastUserId: cursorId,
          leaseExpiresAt: new Date(Date.now() + LEASE_DURATION_MS),
          'metrics.audienceCount': audienceCount,
        },
        $inc: {
          'metrics.inAppCreated': bulkRes.upsertedCount || 0,
        },
      }
    );

    if (users.length < batchSize) {
      break;
    }
  }

  let finalStatus: INotificationCampaign['status'] = 'COMPLETED';
  let nextRetryAt: Date | undefined;

  if (totalPushFailed > 0 && hadTransientFailure && campaign.attemptCount < campaign.maxAttempts) {
    finalStatus = 'SCHEDULED';
    nextRetryAt = new Date(Date.now() + computeBackoffMs(campaign.attemptCount));
  } else if (totalPushFailed > 0 && totalPushAccepted === 0 && totalInAppCreated === 0) {
    finalStatus = 'FAILED';
  } else if (totalPushFailed > 0) {
    finalStatus = 'PARTIAL_FAILURE';
  }

  await NotificationCampaign.updateOne(
    { _id: campaign._id },
    {
      $set: {
        status: finalStatus,
        completedAt: finalStatus === 'SCHEDULED' ? undefined : new Date(),
        leaseExpiresAt: undefined,
        workerId: undefined,
        nextRetryAt,
        lastError,
        'metrics.audienceCount': audienceCount,
      },
      $inc: {
        'metrics.pushAttempted': totalPushAttempted,
        'metrics.pushAccepted': totalPushAccepted,
        'metrics.pushFailed': totalPushFailed,
        'metrics.invalidTokensCleaned': totalInvalidTokensCleaned,
      },
    }
  );

  return {
    campaignId: campaign._id.toString(),
    status: finalStatus,
    inAppCreated: totalInAppCreated,
    pushAttempted: totalPushAttempted,
    pushAccepted: totalPushAccepted,
    pushFailed: totalPushFailed,
    invalidTokensCleaned: totalInvalidTokensCleaned,
    batchesProcessed,
  };
}

/**
 * Processes pending async push receipts and deactivates DeviceNotRegistered tokens.
 */
export async function processPendingPushReceipts(
  batchSize = 100
): Promise<{ checked: number; ok: number; errors: number; invalidTokensCleaned: number }> {
  const provider = getPushProvider();
  if (!provider.isEnabled) {
    return { checked: 0, ok: 0, errors: 0, invalidTokensCleaned: 0 };
  }

  const now = new Date();
  const pending = await PushDeliveryReceipt.find({
    status: 'PENDING_RECEIPT',
    provider: provider.name,
    ticketId: { $exists: true, $ne: null },
    $or: [{ nextAttemptAt: { $exists: false } }, { nextAttemptAt: { $lte: now } }],
  })
    .select('_id ticketId userNotificationId tokenId attempts')
    .limit(batchSize)
    .lean();

  if (pending.length === 0) {
    return { checked: 0, ok: 0, errors: 0, invalidTokensCleaned: 0 };
  }

  const ticketIds = pending.map((p) => String(p.ticketId));
  const results = await provider.fetchReceipts(ticketIds);
  const byTicket = new Map(results.map((r) => [r.ticketId, r]));

  let okCount = 0;
  let errorCount = 0;
  let invalidCleaned = 0;

  for (const row of pending) {
    const r = byTicket.get(String(row.ticketId));
    if (!r || r.status === 'pending') {
      await PushDeliveryReceipt.updateOne(
        { _id: row._id },
        { $set: { nextAttemptAt: new Date(Date.now() + 60 * 1000) } }
      );
      continue;
    }

    if (r.status === 'ok') {
      okCount++;
      await PushDeliveryReceipt.updateOne(
        { _id: row._id },
        { $set: { status: 'DELIVERED_TO_PROVIDER', checkedAt: now } }
      );
      await UserNotification.updateOne(
        { _id: row.userNotificationId },
        { $set: { pushStatus: 'RECEIPT_OK' } }
      );
    } else {
      errorCount++;
      await PushDeliveryReceipt.updateOne(
        { _id: row._id },
        {
          $set: {
            status: 'ERROR',
            errorCode: r.errorCode,
            errorMessage: r.errorMessage,
            checkedAt: now,
          },
        }
      );
      await UserNotification.updateOne(
        { _id: row.userNotificationId },
        { $set: { pushStatus: 'RECEIPT_ERROR', pushError: r.errorCode || 'RECEIPT_ERROR' } }
      );
      if (r.invalidToken) {
        const res = await DevicePushToken.updateOne(
          { _id: row.tokenId, active: true },
          {
            $set: {
              active: false,
              deactivatedAt: now,
              deactivationReason: 'DEVICE_NOT_REGISTERED',
            },
          }
        );
        invalidCleaned += res.modifiedCount || 0;
      }
    }
  }

  return {
    checked: pending.length,
    ok: okCount,
    errors: errorCount,
    invalidTokensCleaned: invalidCleaned,
  };
}

let schedulerTimer: NodeJS.Timeout | null = null;
let isTickRunning = false;

export async function runNotificationWorkerTick(options?: {
  workerId?: string;
  maxCampaigns?: number;
  batchSize?: number;
}): Promise<{ processed: ProcessCampaignResult[]; receiptsChecked: number }> {
  const workerId = options?.workerId || buildWorkerId();
  const maxCampaigns = options?.maxCampaigns ?? 3;
  const processed: ProcessCampaignResult[] = [];

  for (let i = 0; i < maxCampaigns; i++) {
    const claimed = await claimNextDueCampaign(workerId);
    if (!claimed) break;
    const res = await processClaimedCampaign(claimed, {
      workerId,
      batchSize: options?.batchSize,
    });
    processed.push(res);
  }

  const receiptRes = await processPendingPushReceipts();
  return { processed, receiptsChecked: receiptRes.checked };
}

export function startNotificationScheduler(): void {
  if (schedulerTimer || env.NODE_ENV === 'test' || !env.NOTIFICATION_WORKER_ENABLED) {
    return;
  }

  const intervalMs = env.NOTIFICATION_WORKER_INTERVAL_MS;
  schedulerTimer = setInterval(async () => {
    if (isTickRunning) return;
    isTickRunning = true;
    try {
      await runNotificationWorkerTick();
    } catch (err) {
      logger.error({ err }, 'Notification scheduler tick failed');
    } finally {
      isTickRunning = false;
    }
  }, intervalMs);
  schedulerTimer.unref?.();
  logger.info({ intervalMs }, 'Notification scheduler started');
}

export function stopNotificationScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
