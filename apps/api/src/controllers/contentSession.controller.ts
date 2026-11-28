import crypto from 'node:crypto';
import { Response } from 'express';
import mongoose, { Types } from 'mongoose';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import { ContentSession, ContentSessionType } from '../models/ContentSession';
import { NewsArticle } from '../models/NewsArticle';
import { VideoContent } from '../models/VideoContent';
import { WalletLedgerEntry } from '../models/WalletLedgerEntry';

const MAX_HEARTBEAT_STEP_SECONDS = 10;
const EARLY_RETURN_MESSAGE = 'Aap jaldi wapas aa gaye. Video dobara kholkar 60 seconds baad lautein.';

async function loadPublishedContent(contentType: ContentSessionType, id: string) {
  if (!Types.ObjectId.isValid(id)) return null;
  if (contentType === 'NEWS') {
    const doc = await NewsArticle.findOne({ _id: id, isPublished: true })
      .select('title url source readDurationSeconds rewardPoints')
      .lean();
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      title: doc.title,
      url: doc.url,
      source: doc.source,
      requiredSeconds: Math.max(5, Number((doc as any).readDurationSeconds) || 30),
      rewardPoints: Math.max(0, Number((doc as any).rewardPoints) || 10),
    };
  }
  const doc = await VideoContent.findOne({ _id: id, isPublished: true })
    .select('title videoUrl category instructions durationSeconds rewardPoints')
    .lean();
  if (!doc) return null;
  return {
    id: doc._id.toString(),
    title: doc.title,
    url: doc.videoUrl,
    source: doc.category || 'Video',
    instructions: Array.isArray(doc.instructions) ? doc.instructions : [],
    requiredSeconds: Math.max(60, Number(doc.durationSeconds) || 60),
    rewardPoints: Math.max(0, Number(doc.rewardPoints) || 20),
  };
}

export function createContentSessionHandlers(contentType: ContentSessionType) {
  const startSession = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?._id;
    const { id } = req.params;
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const content = await loadPublishedContent(contentType, id);
    if (!content) {
      res.status(404).json({ success: false, error: { message: `${contentType} item not found or unpublished` } });
      return;
    }

    const existing = await ContentSession.findOne({ userId, contentType, contentId: content.id })
      .select('_id status attemptId lifecycleState startedAt requiredSeconds rewardPoints accumulatedSeconds lastHeartbeatAt')
      .lean();
    if (existing && existing.status === 'COMPLETED') {
      res.status(409).json({ success: false, error: { code: 'ALREADY_COMPLETED', message: 'Reward already claimed for this item.' } });
      return;
    }

    const now = new Date();
    let session = existing;

    // Every Watch / Article Reader open starts a fresh attempt
    const newAttemptId = crypto.randomUUID();
    try {
      session = await ContentSession.findOneAndUpdate(
        { userId, contentType, contentId: new Types.ObjectId(content.id), status: { $ne: 'COMPLETED' } },
        {
          $set: {
            attemptId: newAttemptId,
            lifecycleState: 'LAUNCHED',
            backgroundStartedAt: null,
            eligibleAt: null,
            invalidatedReason: null,
            startedAt: now,
            lastHeartbeatAt: now,
            requiredSeconds: content.requiredSeconds,
            rewardPoints: content.rewardPoints,
          },
          $setOnInsert: {
            userId,
            contentType,
            contentId: new Types.ObjectId(content.id),
            accumulatedSeconds: 0,
            lastPlayerTime: 0,
            status: 'IN_PROGRESS',
          },
        },
        { upsert: true, returnDocument: 'after' }
      )
        .select('_id status attemptId lifecycleState startedAt requiredSeconds rewardPoints accumulatedSeconds lastHeartbeatAt')
        .lean();
    } catch (err: any) {
      if (err?.code === 11000) {
        res.status(409).json({ success: false, error: { code: 'ALREADY_COMPLETED', message: 'Reward already claimed for this item.' } });
        return;
      }
      throw err;
    }

    res.json({
      success: true,
      data: {
        sessionId: session!._id.toString(),
        attemptId: session!.attemptId || null,
        lifecycleState: session!.lifecycleState || 'LAUNCHED',
        contentId: content.id,
        title: content.title,
        url: content.url,
        source: content.source,
        instructions: (content as any).instructions || [],
        startedAt: session!.startedAt.toISOString(),
        serverNow: now.toISOString(),
        elapsedSeconds: 0,
        remainingSeconds: session!.requiredSeconds,
        canClaim: false,
        accumulatedSeconds: 0,
        requiredSeconds: session!.requiredSeconds,
        rewardPoints: session!.rewardPoints,
      },
    });
  };

  const getSessionStatus = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?._id;
    const { id } = req.params;
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }
    const content = await loadPublishedContent(contentType, id);
    if (!content) {
      res.status(404).json({ success: false, error: { message: `${contentType} item not found or unpublished` } });
      return;
    }
    const now = new Date();
    const session = await ContentSession.findOne({ userId, contentType, contentId: content.id })
      .select('_id status attemptId lifecycleState backgroundStartedAt eligibleAt invalidatedReason startedAt requiredSeconds rewardPoints')
      .lean();

    if (contentType === 'VIDEO') {
      // App kill/restart while IN_BACKGROUND (without live /return) invalidates the attempt
      let lifecycleState = session?.lifecycleState || null;
      if (session && session.status === 'IN_PROGRESS' && lifecycleState === 'IN_BACKGROUND') {
        await ContentSession.updateOne(
          { _id: session._id, status: 'IN_PROGRESS', lifecycleState: 'IN_BACKGROUND' },
          { $set: { lifecycleState: 'INVALIDATED', backgroundStartedAt: null, eligibleAt: null, invalidatedReason: 'APP_RESTART' } }
        );
        lifecycleState = 'INVALIDATED';
      }
      const reqSec = session ? session.requiredSeconds : content.requiredSeconds;
      const canClaim = Boolean(session && session.status === 'IN_PROGRESS' && lifecycleState === 'READY_TO_CLAIM');
      res.json({
        success: true,
        data: {
          sessionId: session ? session._id.toString() : null,
          attemptId: session?.attemptId || null,
          status: session ? session.status : 'NOT_STARTED',
          lifecycleState,
          contentId: content.id,
          title: content.title,
          url: content.url,
          source: content.source,
          instructions: (content as any).instructions || [],
          startedAt: session ? session.startedAt.toISOString() : null,
          serverNow: now.toISOString(),
          elapsedSeconds: canClaim ? reqSec : 0,
          remainingSeconds: session?.status === 'COMPLETED' || canClaim ? 0 : reqSec,
          canClaim,
          requiredSeconds: reqSec,
          rewardPoints: session ? session.rewardPoints : content.rewardPoints,
        },
      });
      return;
    }

    const elapsedSeconds = session
      ? Math.max(0, Math.floor((now.getTime() - session.startedAt.getTime()) / 1000))
      : 0;
    const reqSec = session ? session.requiredSeconds : content.requiredSeconds;
    const remainingSeconds = session
      ? session.status === 'COMPLETED'
        ? 0
        : Math.max(0, reqSec - elapsedSeconds)
      : reqSec;

    res.json({
      success: true,
      data: {
        sessionId: session ? session._id.toString() : null,
        status: session ? session.status : 'NOT_STARTED',
        contentId: content.id,
        title: content.title,
        url: content.url,
        source: content.source,
        instructions: (content as any).instructions || [],
        startedAt: session ? session.startedAt.toISOString() : null,
        serverNow: now.toISOString(),
        elapsedSeconds,
        remainingSeconds,
        canClaim: Boolean(session && session.status === 'IN_PROGRESS' && elapsedSeconds >= reqSec),
        requiredSeconds: reqSec,
        rewardPoints: session ? session.rewardPoints : content.rewardPoints,
      },
    });
  };

  const leaveSession = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?._id;
    const { id } = req.params;
    const { sessionId, attemptId } = req.body || {};
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }
    if (
      typeof sessionId !== 'string' ||
      !Types.ObjectId.isValid(sessionId) ||
      !Types.ObjectId.isValid(id) ||
      typeof attemptId !== 'string' ||
      !attemptId.trim()
    ) {
      res.status(400).json({ success: false, error: { message: 'Valid sessionId, attemptId, and content id are required' } });
      return;
    }

    const now = new Date();
    const updated = await ContentSession.findOneAndUpdate(
      {
        _id: sessionId,
        userId,
        contentType: 'VIDEO',
        contentId: id,
        attemptId,
        status: 'IN_PROGRESS',
        lifecycleState: 'LAUNCHED',
      },
      {
        $set: {
          lifecycleState: 'IN_BACKGROUND',
          backgroundStartedAt: now,
          eligibleAt: null,
          invalidatedReason: null,
        },
      },
      { returnDocument: 'after' }
    )
      .select('_id attemptId lifecycleState backgroundStartedAt requiredSeconds')
      .lean();

    if (!updated) {
      // Idempotent if already IN_BACKGROUND for the same attemptId (do NOT reset backgroundStartedAt)
      const existing = await ContentSession.findOne({
        _id: sessionId,
        userId,
        contentType: 'VIDEO',
        contentId: id,
        attemptId,
        status: 'IN_PROGRESS',
      })
        .select('_id attemptId lifecycleState backgroundStartedAt requiredSeconds')
        .lean();

      if (!existing) {
        res.status(404).json({ success: false, error: { message: 'Active video attempt not found' } });
        return;
      }
      res.json({
        success: true,
        data: {
          sessionId: existing._id.toString(),
          attemptId: existing.attemptId,
          lifecycleState: existing.lifecycleState,
          serverNow: now.toISOString(),
        },
      });
      return;
    }

    res.json({
      success: true,
      data: {
        sessionId: updated._id.toString(),
        attemptId: updated.attemptId,
        lifecycleState: updated.lifecycleState,
        serverNow: now.toISOString(),
      },
    });
  };

  const returnSession = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?._id;
    const { id } = req.params;
    const { sessionId, attemptId } = req.body || {};
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }
    if (
      typeof sessionId !== 'string' ||
      !Types.ObjectId.isValid(sessionId) ||
      !Types.ObjectId.isValid(id) ||
      typeof attemptId !== 'string' ||
      !attemptId.trim()
    ) {
      res.status(400).json({ success: false, error: { message: 'Valid sessionId, attemptId, and content id are required' } });
      return;
    }

    const session = await ContentSession.findOne({
      _id: sessionId,
      userId,
      contentType: 'VIDEO',
      contentId: id,
      attemptId,
      status: 'IN_PROGRESS',
    })
      .select('_id attemptId lifecycleState backgroundStartedAt requiredSeconds rewardPoints')
      .lean();

    if (!session) {
      res.status(404).json({ success: false, error: { message: 'Active video attempt not found' } });
      return;
    }

    const now = new Date();
    if (session.lifecycleState === 'READY_TO_CLAIM') {
      res.json({
        success: true,
        data: {
          sessionId: session._id.toString(),
          attemptId: session.attemptId,
          lifecycleState: 'READY_TO_CLAIM',
          canClaim: true,
          remainingSeconds: 0,
          requiredSeconds: session.requiredSeconds,
          rewardPoints: session.rewardPoints,
        },
      });
      return;
    }

    if (session.lifecycleState === 'INVALIDATED') {
      res.json({
        success: true,
        data: {
          sessionId: session._id.toString(),
          attemptId: session.attemptId,
          lifecycleState: 'INVALIDATED',
          canClaim: false,
          remainingSeconds: session.requiredSeconds,
          requiredSeconds: session.requiredSeconds,
          message: EARLY_RETURN_MESSAGE,
        },
      });
      return;
    }

    if (session.lifecycleState !== 'IN_BACKGROUND' || !session.backgroundStartedAt) {
      // No true background transition happened (e.g. notification shade / blur)
      res.json({
        success: true,
        data: {
          sessionId: session._id.toString(),
          attemptId: session.attemptId,
          lifecycleState: 'LAUNCHED',
          canClaim: false,
          remainingSeconds: session.requiredSeconds,
          requiredSeconds: session.requiredSeconds,
        },
      });
      return;
    }

    const bgElapsedSeconds = (now.getTime() - session.backgroundStartedAt.getTime()) / 1000;
    if (bgElapsedSeconds < session.requiredSeconds) {
      await ContentSession.findOneAndUpdate(
        {
          _id: session._id,
          userId,
          attemptId,
          status: 'IN_PROGRESS',
          lifecycleState: 'IN_BACKGROUND',
        },
        {
          $set: {
            lifecycleState: 'INVALIDATED',
            backgroundStartedAt: null,
            eligibleAt: null,
            invalidatedReason: 'EARLY_RETURN',
          },
        }
      );
      res.json({
        success: true,
        data: {
          sessionId: session._id.toString(),
          attemptId: session.attemptId,
          lifecycleState: 'INVALIDATED',
          canClaim: false,
          remainingSeconds: session.requiredSeconds,
          requiredSeconds: session.requiredSeconds,
          message: EARLY_RETURN_MESSAGE,
        },
      });
      return;
    }

    const ready = await ContentSession.findOneAndUpdate(
      {
        _id: session._id,
        userId,
        attemptId,
        status: 'IN_PROGRESS',
        lifecycleState: 'IN_BACKGROUND',
      },
      {
        $set: {
          lifecycleState: 'READY_TO_CLAIM',
          eligibleAt: now,
          invalidatedReason: null,
        },
      },
      { returnDocument: 'after' }
    )
      .select('_id attemptId lifecycleState requiredSeconds rewardPoints')
      .lean();

    if (!ready) {
      res.status(409).json({ success: false, error: { message: 'Attempt state changed. Please refresh.' } });
      return;
    }

    res.json({
      success: true,
      data: {
        sessionId: ready._id.toString(),
        attemptId: ready.attemptId,
        lifecycleState: 'READY_TO_CLAIM',
        canClaim: true,
        remainingSeconds: 0,
        requiredSeconds: ready.requiredSeconds,
        rewardPoints: ready.rewardPoints,
      },
    });
  };

  const cancelSession = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?._id;
    const { id } = req.params;
    const { sessionId } = req.body || {};
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }
    if (!Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, error: { message: 'Valid content id is required' } });
      return;
    }
    if (sessionId !== undefined && (typeof sessionId !== 'string' || !Types.ObjectId.isValid(sessionId))) {
      res.status(400).json({ success: false, error: { message: 'Valid sessionId is required' } });
      return;
    }
    const query: Record<string, any> = {
      userId,
      contentType,
      contentId: id,
      status: 'IN_PROGRESS',
    };
    if (sessionId) {
      query._id = sessionId;
    }
    const result = await ContentSession.deleteOne(query);
    if (result.deletedCount === 0) {
      res.status(404).json({ success: false, error: { message: 'Active IN_PROGRESS session not found for this user' } });
      return;
    }
    res.json({ success: true, message: 'Session rolled back.' });
  };

  const heartbeatSession = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?._id;
    const { id } = req.params;
    const { sessionId, isVisible, isLoaded, isPlaying, currentTime } = req.body || {};

    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }
    if (!sessionId || !Types.ObjectId.isValid(sessionId) || !Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, error: { message: 'Valid sessionId and content id are required' } });
      return;
    }

    const session = await ContentSession.findOne({
      _id: sessionId,
      userId,
      contentType,
      contentId: id,
    });
    if (!session) {
      res.status(404).json({ success: false, error: { message: 'Session not found for this user and content' } });
      return;
    }
    if (session.status === 'COMPLETED') {
      res.status(409).json({ success: false, error: { code: 'ALREADY_COMPLETED', message: 'Session already completed' } });
      return;
    }

    const now = new Date();
    const wallDelta = Math.max(0, (now.getTime() - session.lastHeartbeatAt.getTime()) / 1000);
    const boundedDelta = Math.min(wallDelta, MAX_HEARTBEAT_STEP_SECONDS);

    let activeOk = false;
    if (contentType === 'NEWS') {
      activeOk = isVisible === true && isLoaded === true;
    } else {
      // Video: must be actively playing & visible, and reject huge seek-ahead jumps
      const playerTime = Number(currentTime);
      const seekJump =
        Number.isFinite(playerTime) && playerTime > session.lastPlayerTime + wallDelta + 3;
      activeOk = isVisible === true && isPlaying === true && !seekJump;
      if (Number.isFinite(playerTime) && playerTime >= 0) {
        session.lastPlayerTime = playerTime;
      }
    }

    if (activeOk && boundedDelta > 0) {
      session.accumulatedSeconds = Math.min(
        session.requiredSeconds + 5,
        session.accumulatedSeconds + boundedDelta
      );
    }
    session.lastHeartbeatAt = now;
    await session.save();

    res.json({
      success: true,
      data: {
        accumulatedSeconds: Math.floor(session.accumulatedSeconds),
        requiredSeconds: session.requiredSeconds,
        canClaim: session.accumulatedSeconds >= session.requiredSeconds,
      },
    });
  };

  const claimSession = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?._id;
    const { id } = req.params;
    const { sessionId, attemptId } = req.body || {};

    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }
    if (typeof sessionId !== 'string' || !Types.ObjectId.isValid(sessionId) || !Types.ObjectId.isValid(id)) {
      res.status(400).json({ success: false, error: { message: 'Valid sessionId and content id are required' } });
      return;
    }
    if (typeof attemptId !== 'string' || !attemptId.trim()) {
      res.status(400).json({ success: false, error: { code: 'ATTEMPT_REQUIRED', message: 'Valid attemptId is required' } });
      return;
    }

    // Fast pre-check without opening a DB transaction for invalid/already-completed/early claims
    const preCheck = await ContentSession.findOne({
      _id: sessionId,
      userId,
      contentType,
      contentId: id,
    })
      .select('status attemptId lifecycleState backgroundStartedAt eligibleAt startedAt requiredSeconds accumulatedSeconds')
      .lean();

    if (!preCheck) {
      res.status(404).json({ success: false, error: { message: 'Session not found for this user and content' } });
      return;
    }
    if (preCheck.status === 'COMPLETED') {
      res.status(409).json({ success: false, error: { code: 'ALREADY_CLAIMED', message: 'Reward already claimed.' } });
      return;
    }
    if (preCheck.attemptId !== attemptId) {
      res.status(409).json({
        success: false,
        error: {
          code: 'STALE_ATTEMPT',
          message: contentType === 'VIDEO' ? EARLY_RETURN_MESSAGE : 'Article session reset ho gaya hai. Dobara load karein.',
        },
      });
      return;
    }

    if (contentType === 'VIDEO') {
      const bgElapsed =
        preCheck.backgroundStartedAt && preCheck.eligibleAt
          ? (preCheck.eligibleAt.getTime() - preCheck.backgroundStartedAt.getTime()) / 1000
          : 0;
      if (preCheck.lifecycleState !== 'READY_TO_CLAIM' || bgElapsed < preCheck.requiredSeconds) {
        res.status(400).json({
          success: false,
          error: {
            code: 'EARLY_CLAIM',
            message: EARLY_RETURN_MESSAGE,
          },
        });
        return;
      }
    } else {
      const preNow = new Date();
      const preReadElapsed = (preNow.getTime() - preCheck.startedAt.getTime()) / 1000;
      if (preCheck.lifecycleState !== 'IN_READING' || preReadElapsed < preCheck.requiredSeconds) {
        res.status(400).json({
          success: false,
          error: {
            code: 'EARLY_CLAIM',
            message: `${preCheck.requiredSeconds} seconds continuous reading ke baad hi claim kar sakte hain.`,
          },
        });
        return;
      }
    }

    const mongoSession = await mongoose.startSession();
    mongoSession.startTransaction();
    try {
      const existing = await ContentSession.findOne({
        _id: sessionId,
        userId,
        contentType,
        contentId: id,
      }).session(mongoSession);

      if (!existing) {
        await mongoSession.abortTransaction();
        res.status(404).json({ success: false, error: { message: 'Session not found for this user and content' } });
        return;
      }

      if (existing.status === 'COMPLETED') {
        await mongoSession.abortTransaction();
        res.status(409).json({ success: false, error: { code: 'ALREADY_CLAIMED', message: 'Reward already claimed.' } });
        return;
      }
      if (existing.attemptId !== attemptId) {
        await mongoSession.abortTransaction();
        res.status(409).json({
          success: false,
          error: {
            code: 'STALE_ATTEMPT',
            message: contentType === 'VIDEO' ? EARLY_RETURN_MESSAGE : 'Article session reset ho gaya hai. Dobara load karein.',
          },
        });
        return;
      }

      const now = new Date();
      if (contentType === 'VIDEO') {
        const bgElapsed =
          existing.backgroundStartedAt && existing.eligibleAt
            ? (existing.eligibleAt.getTime() - existing.backgroundStartedAt.getTime()) / 1000
            : 0;
        if (existing.lifecycleState !== 'READY_TO_CLAIM' || bgElapsed < existing.requiredSeconds) {
          await mongoSession.abortTransaction();
          res.status(400).json({
            success: false,
            error: {
              code: 'EARLY_CLAIM',
              message: EARLY_RETURN_MESSAGE,
            },
          });
          return;
        }
      } else {
        const readElapsed = (now.getTime() - existing.startedAt.getTime()) / 1000;
        if (existing.lifecycleState !== 'IN_READING' || readElapsed < existing.requiredSeconds) {
          await mongoSession.abortTransaction();
          res.status(400).json({
            success: false,
            error: {
              code: 'EARLY_CLAIM',
              message: `${existing.requiredSeconds} seconds continuous reading ke baad hi claim kar sakte hain.`,
            },
          });
          return;
        }
      }

      const atomicFilter: Record<string, any> = {
        _id: existing._id,
        userId,
        attemptId,
        status: 'IN_PROGRESS',
        lifecycleState: contentType === 'VIDEO' ? 'READY_TO_CLAIM' : 'IN_READING',
      };

      const claimed = await ContentSession.findOneAndUpdate(
        atomicFilter,
        { $set: { status: 'COMPLETED', completedAt: now } },
        { returnDocument: 'after', session: mongoSession }
      );

      if (!claimed) {
        await mongoSession.abortTransaction();
        res.status(409).json({ success: false, error: { code: 'ALREADY_CLAIMED', message: 'Reward already claimed.' } });
        return;
      }

      if (claimed.rewardPoints > 0) {
        await WalletLedgerEntry.create(
          [
            {
              userId,
              entryType: 'TASK_REWARD',
              amountPaise: 0,
              pointsEquivalent: claimed.rewardPoints,
              status: 'CONFIRMED',
              referenceEntity: contentType === 'NEWS' ? 'NewsArticle' : 'VideoContent',
              referenceId: claimed.contentId,
              idempotencyKey: `${contentType}_REWARD_${userId}_${claimed.contentId}`,
              notes: `${contentType === 'NEWS' ? 'Article Open Duration' : 'Video Watch'} Reward (+${claimed.rewardPoints} Points)`,
              metadata: {
                contentType,
                rewardPolicy: 'REDEEMABLE_V1',
                unit: 'POINTS',
                points: claimed.rewardPoints,
              },
            },
          ],
          { session: mongoSession }
        );
      }

      await mongoSession.commitTransaction();
      res.json({
        success: true,
        data: {
          pointsAwarded: claimed.rewardPoints,
          status: 'COMPLETED',
          message: `+${claimed.rewardPoints} Points credited!`,
        },
      });
    } catch (err: any) {
      try { await mongoSession.abortTransaction(); } catch {}
      // 11000 = duplicate key (idempotency), 112 = WriteConflict (concurrent transaction)
      if (err?.code === 11000 || err?.code === 112 || err?.codeName === 'WriteConflict') {
        res.status(409).json({ success: false, error: { code: 'ALREADY_CLAIMED', message: 'Reward already claimed.' } });
        return;
      }
      res.status(500).json({ success: false, error: { message: err.message || 'Claim failed' } });
    } finally {
      try { mongoSession.endSession(); } catch {}
    }
  };

  const readerLoadedSession = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?._id;
    const { id } = req.params;
    const { sessionId, attemptId } = req.body || {};
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }
    if (
      typeof sessionId !== 'string' ||
      !Types.ObjectId.isValid(sessionId) ||
      !Types.ObjectId.isValid(id) ||
      typeof attemptId !== 'string' ||
      !attemptId.trim()
    ) {
      res.status(400).json({ success: false, error: { message: 'Valid sessionId, attemptId, and content id are required' } });
      return;
    }

    const now = new Date();
    const updated = await ContentSession.findOneAndUpdate(
      {
        _id: sessionId,
        userId,
        contentType: 'NEWS',
        contentId: id,
        attemptId,
        status: 'IN_PROGRESS',
        lifecycleState: 'LAUNCHED',
      },
      {
        $set: {
          lifecycleState: 'IN_READING',
          startedAt: now,
          invalidatedReason: null,
        },
      },
      { returnDocument: 'after' }
    )
      .select('_id attemptId lifecycleState requiredSeconds')
      .lean();

    if (!updated) {
      const existing = await ContentSession.findOne({
        _id: sessionId,
        userId,
        contentType: 'NEWS',
        contentId: id,
        attemptId,
        status: 'IN_PROGRESS',
      })
        .select('_id attemptId lifecycleState requiredSeconds')
        .lean();
      if (!existing) {
        res.status(404).json({ success: false, error: { message: 'Active article attempt not found' } });
        return;
      }
      res.json({
        success: true,
        data: {
          sessionId: existing._id.toString(),
          attemptId: existing.attemptId,
          lifecycleState: existing.lifecycleState,
          requiredSeconds: existing.requiredSeconds,
        },
      });
      return;
    }

    res.json({
      success: true,
      data: {
        sessionId: updated._id.toString(),
        attemptId: updated.attemptId,
        lifecycleState: updated.lifecycleState,
        requiredSeconds: updated.requiredSeconds,
      },
    });
  };

  const resetReaderSession = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = req.user?._id;
    const { id } = req.params;
    const { sessionId, attemptId, reason } = req.body || {};
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }
    if (
      typeof sessionId !== 'string' ||
      !Types.ObjectId.isValid(sessionId) ||
      !Types.ObjectId.isValid(id) ||
      typeof attemptId !== 'string' ||
      !attemptId.trim()
    ) {
      res.status(400).json({ success: false, error: { message: 'Valid sessionId, attemptId, and content id are required' } });
      return;
    }

    const updated = await ContentSession.findOneAndUpdate(
      {
        _id: sessionId,
        userId,
        contentType: 'NEWS',
        contentId: id,
        attemptId,
        status: 'IN_PROGRESS',
      },
      {
        $set: {
          lifecycleState: 'INVALIDATED',
          invalidatedReason: typeof reason === 'string' ? reason.slice(0, 60) : 'INTERRUPTED',
        },
      },
      { returnDocument: 'after' }
    )
      .select('_id attemptId lifecycleState')
      .lean();

    if (!updated) {
      res.status(404).json({ success: false, error: { message: 'Active article attempt not found' } });
      return;
    }

    res.json({
      success: true,
      data: {
        sessionId: updated._id.toString(),
        attemptId: updated.attemptId,
        lifecycleState: updated.lifecycleState,
      },
    });
  };

  return {
    startSession,
    getSessionStatus,
    leaveSession,
    returnSession,
    readerLoadedSession,
    resetReaderSession,
    cancelSession,
    heartbeatSession,
    claimSession,
  };
}
