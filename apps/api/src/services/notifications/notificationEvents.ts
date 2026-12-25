import { Types } from 'mongoose';
import { NotificationCampaign } from '../../models';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { estimateAudienceCount } from './notificationWorker';

function getActiveEnvironment(): string {
  return env.APP_ENV || env.NODE_ENV || 'development';
}

function getTaskScreen(taskType?: string): string {
  switch (taskType) {
    case 'VIDEO_WATCH':
      return 'VideoWatchTask';
    case 'YOUTUBE_LEARNING':
      return 'YouTubeLearningTask';
    case 'ARTICLE_READ':
      return 'ArticleReadTask';
    case 'APP_INSTALL':
      return 'AppInstallTask';
    default:
      return 'Earn';
  }
}

async function createEventCampaignIdempotent(params: {
  dedupeKey: string;
  title: string;
  body: string;
  type:
    | 'TASK_PUBLISHED'
    | 'TASK_APPROVED'
    | 'TASK_REJECTED'
    | 'WALLET_CREDIT'
    | 'REFERRAL_JOINED'
    | 'RANK_UPGRADED'
    | 'ADMIN_ANNOUNCEMENT';
  audienceType: 'SINGLE_USER' | 'TASK_ELIGIBLE' | 'ALL_ELIGIBLE' | 'DOWNLINE';
  audienceFilter: Record<string, unknown>;
  deepLink: { screen: string; params?: Record<string, string> };
  scheduledFor?: Date;
  createdBy?: Types.ObjectId;
  sourceEntity?: { entityType: string; entityId: string };
}): Promise<{ created: boolean; campaignId?: string }> {
  try {
    const existing = await NotificationCampaign.findOne({ dedupeKey: params.dedupeKey })
      .select('_id')
      .lean();
    if (existing) {
      return { created: false, campaignId: existing._id.toString() };
    }

    const audienceCount = await estimateAudienceCount(
      params.audienceType,
      params.audienceFilter as any
    );

    const doc = await NotificationCampaign.create({
      title: params.title.slice(0, 120),
      body: params.body.slice(0, 500),
      type: params.type,
      status: 'SCHEDULED',
      dedupeKey: params.dedupeKey,
      deepLink: params.deepLink,
      audienceType: params.audienceType,
      audienceFilter: params.audienceFilter,
      environment: getActiveEnvironment(),
      scheduledFor: params.scheduledFor || new Date(),
      createdBy: params.createdBy,
      sourceEntity: params.sourceEntity,
      metrics: {
        audienceCount,
        inAppCreated: 0,
        pushAttempted: 0,
        pushAccepted: 0,
        pushFailed: 0,
        invalidTokensCleaned: 0,
      },
    });
    return { created: true, campaignId: doc._id.toString() };
  } catch (err: any) {
    if (err?.code === 11000) {
      return { created: false };
    }
    logger.warn({ err, dedupeKey: params.dedupeKey }, 'Failed to enqueue notification event');
    return { created: false };
  }
}

export async function notifyTaskPublished(
  task: {
    _id: Types.ObjectId;
    publicTaskId?: string;
    title: string;
    taskType?: string;
    rewardPoints?: number;
  },
  options?: {
    enabled?: boolean;
    customTitle?: string;
    customBody?: string;
    scheduledFor?: Date;
    adminUserId?: Types.ObjectId;
  }
): Promise<{ created: boolean; campaignId?: string }> {
  if (!options?.enabled) {
    return { created: false };
  }

  const taskIdStr = task._id.toString();
  const title = options.customTitle?.trim() || `New Task: ${task.title}`;
  const body =
    options.customBody?.trim() ||
    `Complete "${task.title}" to earn ${task.rewardPoints || 0} points.`;

  return createEventCampaignIdempotent({
    dedupeKey: `task-published:${taskIdStr}`,
    title,
    body,
    type: 'TASK_PUBLISHED',
    audienceType: 'TASK_ELIGIBLE',
    audienceFilter: { taskId: task._id },
    deepLink: {
      screen: getTaskScreen(task.taskType),
      params: {
        taskId: taskIdStr,
        ...(task.publicTaskId ? { publicTaskId: task.publicTaskId } : {}),
      },
    },
    scheduledFor: options.scheduledFor,
    createdBy: options.adminUserId,
    sourceEntity: { entityType: 'Task', entityId: taskIdStr },
  });
}

export async function notifyTaskReviewDecision(params: {
  completionId: Types.ObjectId;
  userId: Types.ObjectId;
  taskId: Types.ObjectId;
  status: 'VERIFIED' | 'REJECTED';
  rewardPoints?: number;
  reason?: string;
}): Promise<void> {
  const isApproved = params.status === 'VERIFIED';
  await createEventCampaignIdempotent({
    dedupeKey: `task-review:${params.completionId.toString()}:${params.status}`,
    title: isApproved ? 'Task Approved!' : 'Task Submission Rejected',
    body: isApproved
      ? `Your task submission was approved. You earned ${params.rewardPoints || 0} points.`
      : `Your task submission was rejected. Reason: ${params.reason || 'Please review task requirements.'}`,
    type: isApproved ? 'TASK_APPROVED' : 'TASK_REJECTED',
    audienceType: 'SINGLE_USER',
    audienceFilter: { userIds: [params.userId] },
    deepLink: { screen: isApproved ? 'Wallet' : 'Earn' },
    sourceEntity: { entityType: 'TaskCompletion', entityId: params.completionId.toString() },
  });
}

export async function notifyWalletCredit(params: {
  ledgerEntryId: string;
  userId: Types.ObjectId;
  points: number;
  entryType: string;
}): Promise<void> {
  await createEventCampaignIdempotent({
    dedupeKey: `wallet-credit:${params.ledgerEntryId}`,
    title: 'Points Credited',
    body: `${params.points} points have been added to your wallet (${params.entryType.replace(/_/g, ' ')}).`,
    type: 'WALLET_CREDIT',
    audienceType: 'SINGLE_USER',
    audienceFilter: { userIds: [params.userId] },
    deepLink: { screen: 'Wallet' },
    sourceEntity: { entityType: 'WalletLedgerEntry', entityId: params.ledgerEntryId },
  });
}

export async function notifyReferralJoined(params: {
  sponsorUserId: Types.ObjectId;
  newUserId: Types.ObjectId;
  newUserName?: string;
}): Promise<void> {
  const label = params.newUserName?.trim()
    ? `${params.newUserName.trim().split(' ')[0]} joined your team`
    : 'A new member joined your team';
  await createEventCampaignIdempotent({
    dedupeKey: `referral-joined:${params.newUserId.toString()}`,
    title: 'New Referral Joined!',
    body: `${label} using your referral link.`,
    type: 'REFERRAL_JOINED',
    audienceType: 'SINGLE_USER',
    audienceFilter: { userIds: [params.sponsorUserId] },
    deepLink: { screen: 'Team' },
    sourceEntity: { entityType: 'User', entityId: params.newUserId.toString() },
  });
}

export async function notifyRankUpgraded(params: {
  userId: Types.ObjectId;
  rankCode: string;
  rankName: string;
}): Promise<void> {
  await createEventCampaignIdempotent({
    dedupeKey: `rank-upgraded:${params.userId.toString()}:${params.rankCode}`,
    title: `Rank Upgraded: ${params.rankName}!`,
    body: `Congratulations! You have achieved the ${params.rankName} rank.`,
    type: 'RANK_UPGRADED',
    audienceType: 'SINGLE_USER',
    audienceFilter: { userIds: [params.userId] },
    deepLink: { screen: 'MyRank' },
    sourceEntity: { entityType: 'Rank', entityId: params.rankCode },
  });
}

export async function notifyCampaignPublished(params: {
  campaignId: string;
  name: string;
}): Promise<void> {
  await createEventCampaignIdempotent({
    dedupeKey: `campaign-published:${params.campaignId}`,
    title: 'New Advertiser Campaign',
    body: `${params.name} is now live. Explore the latest tasks and earn PTS.`,
    type: 'ADMIN_ANNOUNCEMENT',
    audienceType: 'ALL_ELIGIBLE',
    audienceFilter: {},
    deepLink: { screen: 'Earn' },
    sourceEntity: { entityType: 'Campaign', entityId: params.campaignId },
  });
}

export async function notifyOfferPublished(params: {
  offerId: string;
  title: string;
  rewardPoints?: number;
}): Promise<void> {
  await createEventCampaignIdempotent({
    dedupeKey: `offer-published:${params.offerId}`,
    title: 'New Offer Available',
    body: `Check out "${params.title}" and earn ${params.rewardPoints || 'promotional'} PTS.`,
    type: 'ADMIN_ANNOUNCEMENT',
    audienceType: 'ALL_ELIGIBLE',
    audienceFilter: {},
    deepLink: { screen: 'Offers' },
    sourceEntity: { entityType: 'Offer', entityId: params.offerId },
  });
}

export async function notifyShoppingPublished(params: {
  merchantId: string;
  name: string;
  cashbackTerms?: string;
}): Promise<void> {
  await createEventCampaignIdempotent({
    dedupeKey: `shopping-published:${params.merchantId}`,
    title: 'New Shopping Partner Available',
    body: `${params.name} is live in Shopping. ${params.cashbackTerms || 'Earn PTS on verified orders.'}`,
    type: 'ADMIN_ANNOUNCEMENT',
    audienceType: 'ALL_ELIGIBLE',
    audienceFilter: {},
    deepLink: { screen: 'ShoppingCashback' },
    sourceEntity: { entityType: 'ShoppingMerchant', entityId: params.merchantId },
  });
}

export async function notifyRechargeOutcome(params: {
  rechargeCode: string;
  userId: Types.ObjectId;
  status: 'SUCCESS' | 'REFUNDED';
  operatorCode: string;
  pointsRequired: number;
}): Promise<void> {
  const isSuccess = params.status === 'SUCCESS';
  await createEventCampaignIdempotent({
    dedupeKey: `recharge-${params.status.toLowerCase()}:${params.rechargeCode}`,
    title: isSuccess ? 'Mobile Recharge Completed' : 'Recharge Failed & Points Refunded',
    body: isSuccess
      ? `Your ${params.operatorCode} recharge (${params.rechargeCode}) succeeded using ${params.pointsRequired.toLocaleString('en-US')} PTS.`
      : `Your ${params.operatorCode} recharge (${params.rechargeCode}) failed. ${params.pointsRequired.toLocaleString('en-US')} PTS have been refunded.`,
    type: 'WALLET_CREDIT',
    audienceType: 'SINGLE_USER',
    audienceFilter: { userIds: [params.userId] },
    deepLink: { screen: 'MobileRecharge' },
    sourceEntity: { entityType: 'RechargeTransaction', entityId: params.rechargeCode },
  });
}

export async function notifyMeetingAnnounced(params: {
  meetingId: string;
  title: string;
  platform: 'GOOGLE_MEET' | 'ZOOM';
  scheduledAt: Date;
  audienceType: 'ALL_USERS' | 'SELECTED_USERS' | 'DOWNLINE';
  targetUserIds?: Types.ObjectId[];
  hostUserId?: Types.ObjectId | null;
  announceVersion: number;
  createdBy?: Types.ObjectId;
}): Promise<{ created: boolean; campaignId?: string }> {
  const platformLabel = params.platform === 'GOOGLE_MEET' ? 'Google Meet' : 'Zoom';
  const whenText = params.scheduledAt.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  });

  if (params.audienceType === 'DOWNLINE') {
    if (!params.hostUserId) {
      return { created: false };
    }
    return createEventCampaignIdempotent({
      dedupeKey: `meeting-announced:${params.meetingId}:v${params.announceVersion}`,
      title: `Team Live Meeting: ${params.title}`,
      body: `Join your team session via ${platformLabel} on ${whenText}. Tap to open Live Meetings.`,
      type: 'ADMIN_ANNOUNCEMENT',
      audienceType: 'DOWNLINE',
      audienceFilter: { hostUserId: params.hostUserId },
      deepLink: { screen: 'LiveMeetings', params: { meetingId: params.meetingId } },
      createdBy: params.createdBy,
      sourceEntity: { entityType: 'LiveMeeting', entityId: params.meetingId },
    });
  }

  if (params.audienceType === 'SELECTED_USERS') {
    const userIds = params.targetUserIds || [];
    if (userIds.length === 0) {
      return { created: false };
    }
    return createEventCampaignIdempotent({
      dedupeKey: `meeting-announced:${params.meetingId}:v${params.announceVersion}`,
      title: `Live Training: ${params.title}`,
      body: `Join via ${platformLabel} on ${whenText}. Tap to open Live Meetings & Training.`,
      type: 'ADMIN_ANNOUNCEMENT',
      audienceType: 'SINGLE_USER',
      audienceFilter: { userIds },
      deepLink: { screen: 'LiveMeetings', params: { meetingId: params.meetingId } },
      createdBy: params.createdBy,
      sourceEntity: { entityType: 'LiveMeeting', entityId: params.meetingId },
    });
  }

  return createEventCampaignIdempotent({
    dedupeKey: `meeting-announced:${params.meetingId}:v${params.announceVersion}`,
    title: `Live Training: ${params.title}`,
    body: `Join via ${platformLabel} on ${whenText}. Tap to open Live Meetings & Training.`,
    type: 'ADMIN_ANNOUNCEMENT',
    audienceType: 'ALL_ELIGIBLE',
    audienceFilter: {},
    deepLink: { screen: 'LiveMeetings', params: { meetingId: params.meetingId } },
    createdBy: params.createdBy,
    sourceEntity: { entityType: 'LiveMeeting', entityId: params.meetingId },
  });
}

export async function notifySocialReviewDecision(params: {
  submissionId: string;
  userId: Types.ObjectId;
  taskTitle: string;
  decision: 'APPROVED' | 'REJECTED' | 'RESUBMISSION_REQUESTED';
  rewardPoints?: number;
  reason?: string;
}): Promise<void> {
  const dedupeKey = `social-review:${params.submissionId}:${params.decision}:${Date.now().toString(36)}`;
  if (params.decision === 'APPROVED') {
    await createEventCampaignIdempotent({
      dedupeKey,
      title: 'Social Media Proof Approved',
      body:
        (params.rewardPoints || 0) > 0
          ? `"${params.taskTitle}" approved! +${params.rewardPoints} Points credited to your wallet.`
          : `"${params.taskTitle}" verification completed.`,
      type: 'TASK_APPROVED',
      audienceType: 'SINGLE_USER',
      audienceFilter: { userIds: [params.userId] },
      deepLink: { screen: 'SocialMedia' },
      sourceEntity: { entityType: 'SocialMediaSubmission', entityId: params.submissionId },
    });
    return;
  }

  const isResubmit = params.decision === 'RESUBMISSION_REQUESTED';
  await createEventCampaignIdempotent({
    dedupeKey,
    title: isResubmit ? 'Resubmission Requested (Social Task)' : 'Social Media Proof Rejected',
    body: `"${params.taskTitle}": ${params.reason || 'Please review verifier feedback and upload clear proof.'}`,
    type: 'TASK_REJECTED',
    audienceType: 'SINGLE_USER',
    audienceFilter: { userIds: [params.userId] },
    deepLink: { screen: 'SocialMedia' },
    sourceEntity: { entityType: 'SocialMediaSubmission', entityId: params.submissionId },
  });
}
