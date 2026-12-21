import { Request, Response } from 'express';
import { PlayEarnConfig, PlayEarnAttempt, PlayEarnActivityType } from '../models/PlayEarn';
import { WalletLedgerEntry } from '../models/WalletLedgerEntry';
import { pointsToUsd, pointsToPaise, coinsToPaise } from '@adpayon/shared';
import mongoose from 'mongoose';

function getTodayString(): string {
  return new Date().toISOString().slice(0, 10);
}

// Default initial configs if not in DB
const DEFAULT_CONFIGS: Record<PlayEarnActivityType, {
  title: string;
  description: string;
  dailyLimit: number;
  minPoints: number;
  maxPoints: number;
  spinSegments?: number[];
  quizQuestions?: any[];
  puzzleConfig?: any;
}> = {
  SPIN_WHEEL: {
    title: 'Lucky Spin Wheel',
    description: 'Spin the wheel daily to win mystery reward points!',
    dailyLimit: 3,
    minPoints: 5,
    maxPoints: 100,
    spinSegments: [5, 10, 15, 20, 25, 50, 75, 100],
  },
  SCRATCH_CARD: {
    title: 'Golden Scratch Card',
    description: 'Rub cards to reveal surprise cash gift points!',
    dailyLimit: 2,
    minPoints: 10,
    maxPoints: 150,
  },
  NUMBER_PUZZLE: {
    title: 'Sliding Number Puzzle',
    description: 'Solve the 3x3 sliding numbers puzzle in minimum moves!',
    dailyLimit: 2,
    minPoints: 25,
    maxPoints: 25,
    puzzleConfig: { rewardPoints: 25, timeLimitSeconds: 120 },
  },
  QUIZ: {
    title: 'Daily Mind Quiz',
    description: 'Answer questions correctly to earn bonus points!',
    dailyLimit: 1,
    minPoints: 30,
    maxPoints: 30,
    quizQuestions: [
      {
        id: 'q1',
        question: '1,000 Coins कितने रुपये के बराबर हैं?',
        options: ['₹1', '₹5', '₹10', '₹100'],
        correctOptionIndex: 2,
        rewardPoints: 10,
      },
      {
        id: 'q2',
        question: 'Adpayon में न्यूनतम निकासी (Minimum Withdrawal) कितनी है?',
        options: ['₹10 (1,000 coins)', '₹25 (2,500 coins)', '₹50 (5,000 coins)', '₹100 (10,000 coins)'],
        correctOptionIndex: 2,
        rewardPoints: 10,
      },
      {
        id: 'q3',
        question: 'भारत का केंद्रीय बैंक कौन सा है?',
        options: ['State Bank of India', 'Reserve Bank of India', 'Punjab National Bank', 'HDFC Bank'],
        correctOptionIndex: 1,
        rewardPoints: 10,
      },
    ],
  },
  GAME_ZONE: {
    title: 'Game Zone (Bubble Shooter, 2048, Memory, Word)',
    description: 'Score milestones par Points • har game ki daily limit!',
    dailyLimit: 5,
    minPoints: 5,
    maxPoints: 50,
  },
};

async function creditPlayEarnPoints(
  session: mongoose.ClientSession,
  userId: any,
  attempt: any,
  notes: string
) {
  if (!attempt.pointsAwarded || attempt.pointsAwarded <= 0) return;
  const idempotencyKey = `PLAY_EARN_REWARD_${attempt._id}`;
  const ledger = new WalletLedgerEntry({
    userId,
    entryType: 'TASK_REWARD',
    amountPaise: 0,
    pointsEquivalent: attempt.pointsAwarded,
    status: 'CONFIRMED',
    referenceEntity: 'PlayEarnAttempt',
    referenceId: attempt._id,
    idempotencyKey,
    notes,
    metadata: {
      activity: attempt.activityType,
      rewardPolicy: 'REDEEMABLE_V1',
      unit: 'POINTS',
      points: attempt.pointsAwarded,
    },
  });
  await ledger.save({ session });
}

function isSolvable3x3(board: number[]): boolean {
  let inversions = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === 0) continue;
    for (let j = i + 1; j < board.length; j++) {
      if (board[j] !== 0 && board[i] > board[j]) inversions++;
    }
  }
  return inversions % 2 === 0;
}

function isSolved3x3(board: number[]): boolean {
  const target = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  return board.length === 9 && board.every((v, i) => v === target[i]);
}

function generateSolvablePuzzleBoard(): number[] {
  const board = [1, 2, 3, 4, 5, 6, 7, 8, 0];
  // Perform 35 valid random empty-tile slides from solved state so it is guaranteed solvable & moderately shuffled
  let emptyIdx = 8;
  let prevIdx = -1;
  for (let step = 0; step < 35; step++) {
    const r = Math.floor(emptyIdx / 3);
    const c = emptyIdx % 3;
    const neighbors: number[] = [];
    if (r > 0) neighbors.push((r - 1) * 3 + c);
    if (r < 2) neighbors.push((r + 1) * 3 + c);
    if (c > 0) neighbors.push(r * 3 + (c - 1));
    if (c < 2) neighbors.push(r * 3 + (c + 1));
    const filtered = neighbors.filter((n) => n !== prevIdx);
    const pick = filtered[Math.floor(Math.random() * filtered.length)] ?? neighbors[0];
    board[emptyIdx] = board[pick];
    board[pick] = 0;
    prevIdx = emptyIdx;
    emptyIdx = pick;
  }
  if (isSolved3x3(board) || !isSolvable3x3(board)) {
    return [1, 2, 3, 4, 5, 6, 0, 7, 8];
  }
  return board;
}

async function getOrInitConfig(type: PlayEarnActivityType) {
  let config = await PlayEarnConfig.findOne({ activityType: type });
  if (!config) {
    const defaults = DEFAULT_CONFIGS[type];
    config = new PlayEarnConfig({
      activityType: type,
      title: defaults.title,
      description: defaults.description,
      dailyLimit: defaults.dailyLimit,
      minPoints: defaults.minPoints,
      maxPoints: defaults.maxPoints,
      enabled: true,
      spinSegments: defaults.spinSegments,
      quizQuestions: defaults.quizQuestions,
      puzzleConfig: defaults.puzzleConfig,
    });
    await config.save();
  }
  return config;
}

// User: Get all activities and current daily limits
export async function getActivitiesStatus(req: Request, res: Response): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const todayStr = getTodayString();
    const activityTypes: PlayEarnActivityType[] = ['SPIN_WHEEL', 'SCRATCH_CARD', 'NUMBER_PUZZLE', 'QUIZ', 'GAME_ZONE'];

    const activities = await Promise.all(
      activityTypes.map(async (type) => {
        const config = await getOrInitConfig(type);
        const usedCount = await PlayEarnAttempt.countDocuments({
          userId,
          activityType: type,
          date: todayStr,
        });

        const latestAttempt = await PlayEarnAttempt.findOne({
          userId,
          activityType: type,
          date: todayStr,
        }).sort({ createdAt: -1 });

        const icons: Record<PlayEarnActivityType, string> = {
          SPIN_WHEEL: '🎡',
          SCRATCH_CARD: '✨',
          NUMBER_PUZZLE: '🧩',
          QUIZ: '🧠',
          GAME_ZONE: '🎮',
        };

        return {
          activityType: type,
          title: config.title,
          description: config.description,
          icon: icons[type],
          dailyLimit: config.dailyLimit,
          attemptsUsedToday: usedCount,
          attemptsRemainingToday: Math.max(0, config.dailyLimit - usedCount),
          minPoints: config.minPoints,
          maxPoints: config.maxPoints,
          enabled: config.enabled,
          spinSegments: config.spinSegments && config.spinSegments.length > 0 ? config.spinSegments : [5, 10, 15, 20, 25, 50, 75, 100],
          latestAttempt: latestAttempt
            ? {
                pointsAwarded: latestAttempt.pointsAwarded,
                usdValue: latestAttempt.usdValue,
                status: latestAttempt.status,
                metadata: latestAttempt.metadata,
                createdAt: latestAttempt.createdAt,
              }
            : null,
        };
      })
    );

    res.json({ success: true, data: activities });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message || 'Internal server error' } });
  }
}

// User: Play Spin Wheel (Server-determined outcome)
export async function spinWheel(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      await session.abortTransaction();
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const todayStr = getTodayString();
    const config = await getOrInitConfig('SPIN_WHEEL');

    if (!config.enabled) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'Spin wheel is currently disabled.' } });
      return;
    }

    const usedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'SPIN_WHEEL',
      date: todayStr,
    }).session(session);

    if (usedCount >= config.dailyLimit) {
      await session.abortTransaction();
      res.status(429).json({
        success: false,
        error: { message: `Daily spin limit reached (${config.dailyLimit}/${config.dailyLimit}). Come back tomorrow!` },
      });
      return;
    }

    const segments = config.spinSegments && config.spinSegments.length > 0
      ? config.spinSegments
      : [5, 10, 15, 20, 25, 50, 75, 100];

    // Server determines the segment index
    const segmentIndex = Math.floor(Math.random() * segments.length);
    const pointsAwarded = segments[segmentIndex];
    const usdValue = pointsToUsd(pointsAwarded);
    const attemptNumber = usedCount + 1;

    const attempt = new PlayEarnAttempt({
      userId,
      activityType: 'SPIN_WHEEL',
      date: todayStr,
      attemptNumber,
      pointsAwarded,
      usdValue,
      status: 'COMPLETED',
      metadata: { segmentIndex, totalSegments: segments.length },
    });
    await attempt.save({ session });
    await creditPlayEarnPoints(session, userId, attempt, `Spin Wheel (+${pointsAwarded} Points)`);

    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        attemptId: attempt._id.toString(),
        segmentIndex,
        segments,
        pointsAwarded,
        status: 'COMPLETED',
        message: `Congratulations! You won ${pointsAwarded} Points!`,
        remainingAttempts: Math.max(0, config.dailyLimit - attemptNumber),
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message || 'Spin wheel failed' } });
  } finally {
    session.endSession();
  }
}

// User: Get today's Scratch & Win session state (persists remaining cards, revealed state & reward)
export async function getScratchState(req: Request, res: Response): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const todayStr = getTodayString();
    const config = await getOrInitConfig('SCRATCH_CARD');
    const attempts = await PlayEarnAttempt.find({
      userId,
      activityType: 'SCRATCH_CARD',
      date: todayStr,
    }).sort({ attemptNumber: 1 });

    const cards = attempts.map((a) => ({
      cardId: a._id.toString(),
      attemptNumber: a.attemptNumber,
      status: a.status,
      isRevealed: a.status === 'COMPLETED',
      rewardPoints: a.pointsAwarded,
    }));

    const completedCount = attempts.filter((a) => a.status === 'COMPLETED').length;
    const activeCard = cards.find((c) => c.status === 'IN_PROGRESS') || null;

    res.json({
      success: true,
      data: {
        enabled: config.enabled,
        dailyLimit: config.dailyLimit,
        minPoints: config.minPoints,
        maxPoints: config.maxPoints,
        attemptsUsedToday: attempts.length,
        completedCount,
        remainingCards: Math.max(0, config.dailyLimit - completedCount),
        activeCard,
        cards,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message || 'Failed to load scratch state' } });
  }
}

// User: Start or resume a Scratch Card session (server-bound reward, no reroll on reload)
export async function startScratchCard(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      await session.abortTransaction();
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const todayStr = getTodayString();
    const config = await getOrInitConfig('SCRATCH_CARD');

    if (!config.enabled) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'Scratch card is currently disabled.' } });
      return;
    }

    // Resume existing IN_PROGRESS card if user reloaded/reopened mid-scratch
    const existingInProgress = await PlayEarnAttempt.findOne({
      userId,
      activityType: 'SCRATCH_CARD',
      date: todayStr,
      status: 'IN_PROGRESS',
    }).session(session);

    const usedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'SCRATCH_CARD',
      date: todayStr,
    }).session(session);

    if (existingInProgress) {
      await session.commitTransaction();
      res.json({
        success: true,
        data: {
          cardId: existingInProgress._id.toString(),
          attemptNumber: existingInProgress.attemptNumber,
          rewardPoints: existingInProgress.pointsAwarded,
          isRevealed: false,
          status: 'IN_PROGRESS',
          remainingCards: Math.max(0, config.dailyLimit - (usedCount - 1)),
        },
      });
      return;
    }

    if (usedCount >= config.dailyLimit) {
      await session.abortTransaction();
      res.status(429).json({
        success: false,
        error: { message: `Daily scratch card limit reached (${config.dailyLimit}/${config.dailyLimit}).` },
      });
      return;
    }

    const min = Math.max(0, config.minPoints ?? 10);
    const max = Math.max(min, config.maxPoints ?? 100);
    const pointsAwarded = Math.floor(Math.random() * (max - min + 1)) + min;
    const usdValue = pointsToUsd(pointsAwarded);
    const attemptNumber = usedCount + 1;

    const attempt = new PlayEarnAttempt({
      userId,
      activityType: 'SCRATCH_CARD',
      date: todayStr,
      attemptNumber,
      pointsAwarded,
      usdValue,
      status: 'IN_PROGRESS',
      metadata: { min, max },
    });
    await attempt.save({ session });
    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        cardId: attempt._id.toString(),
        attemptNumber,
        rewardPoints: pointsAwarded,
        isRevealed: false,
        status: 'IN_PROGRESS',
        remainingCards: Math.max(0, config.dailyLimit - (attemptNumber - 1)),
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message || 'Scratch card start failed' } });
  } finally {
    session.endSession();
  }
}

// User: Complete Scratch Card after >=60% drag scratch (credits Points exactly once)
export async function completeScratchCard(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      await session.abortTransaction();
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const { cardId, scratchedPercent } = req.body || {};
    if (!cardId) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'cardId is required' } });
      return;
    }

    const pct = Number(scratchedPercent || 0);
    if (!Number.isFinite(pct) || pct < 60) {
      await session.abortTransaction();
      res.status(400).json({
        success: false,
        error: { message: 'Scratch at least 60% of the card to reveal and claim Points.' },
      });
      return;
    }

    const attempt = await PlayEarnAttempt.findOne({
      _id: cardId,
      userId,
      activityType: 'SCRATCH_CARD',
    }).session(session);

    if (!attempt) {
      await session.abortTransaction();
      res.status(404).json({ success: false, error: { message: 'Scratch card session not found.' } });
      return;
    }

    if (attempt.status !== 'IN_PROGRESS') {
      await session.abortTransaction();
      res.status(409).json({ success: false, error: { message: 'This scratch card has already been revealed.' } });
      return;
    }

    attempt.status = 'COMPLETED';
    attempt.metadata = {
      ...(attempt.metadata || {}),
      scratchedPercent: Math.min(100, Math.round(pct)),
      completedAt: new Date(),
    };
    await attempt.save({ session });

    await creditPlayEarnPoints(
      session,
      userId,
      attempt,
      `Scratch & Win • Card ${attempt.attemptNumber} (+${attempt.pointsAwarded} Points)`
    );

    const config = await getOrInitConfig('SCRATCH_CARD');
    const completedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'SCRATCH_CARD',
      date: attempt.date,
      status: 'COMPLETED',
    }).session(session);

    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        cardId: attempt._id.toString(),
        revealedPoints: attempt.pointsAwarded,
        isRevealed: true,
        status: 'COMPLETED',
        message: `Scratch reward revealed (+${attempt.pointsAwarded} Points)!`,
        remainingCards: Math.max(0, config.dailyLimit - completedCount),
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message || 'Scratch card completion failed' } });
  } finally {
    session.endSession();
  }
}

// Legacy single-step endpoint preserved for compatibility (no USD in message)
export async function scratchCard(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      await session.abortTransaction();
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const todayStr = getTodayString();
    const config = await getOrInitConfig('SCRATCH_CARD');

    if (!config.enabled) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'Scratch card is currently disabled.' } });
      return;
    }

    const usedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'SCRATCH_CARD',
      date: todayStr,
    }).session(session);

    if (usedCount >= config.dailyLimit) {
      await session.abortTransaction();
      res.status(429).json({
        success: false,
        error: { message: `Daily scratch card limit reached (${config.dailyLimit}/${config.dailyLimit}).` },
      });
      return;
    }

    // Determine random points within range
    const min = config.minPoints || 10;
    const max = config.maxPoints || 100;
    const pointsAwarded = Math.floor(Math.random() * (max - min + 1)) + min;
    const usdValue = pointsToUsd(pointsAwarded);
    const attemptNumber = usedCount + 1;

    const attempt = new PlayEarnAttempt({
      userId,
      activityType: 'SCRATCH_CARD',
      date: todayStr,
      attemptNumber,
      pointsAwarded,
      usdValue,
      status: 'PENDING_REVIEW',
      metadata: { min, max },
    });
    await attempt.save({ session });

    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        cardId: attempt._id.toString(),
        revealedPoints: pointsAwarded,
        usdValue,
        isRevealed: true,
        status: 'PENDING_REVIEW',
        message: `Scratch reward revealed (+${pointsAwarded} points / $${usdValue.toFixed(3)} USD) and submitted for verification.`,
        remainingAttempts: Math.max(0, config.dailyLimit - attemptNumber),
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message || 'Scratch card failed' } });
  } finally {
    session.endSession();
  }
}

// User: Start or resume a Photo Puzzle session (guaranteed solvable & initially unsolved)
export async function startPuzzle(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      await session.abortTransaction();
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const todayStr = getTodayString();
    const config = await getOrInitConfig('NUMBER_PUZZLE');

    if (!config.enabled) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'Photo puzzle is currently disabled.' } });
      return;
    }

    const existing = await PlayEarnAttempt.findOne({
      userId,
      activityType: 'NUMBER_PUZZLE',
      date: todayStr,
      status: 'IN_PROGRESS',
    }).session(session);

    const usedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'NUMBER_PUZZLE',
      date: todayStr,
    }).session(session);

    const rewardPoints = config.puzzleConfig?.rewardPoints || config.minPoints || 25;
    const timeLimitSeconds = config.puzzleConfig?.timeLimitSeconds || 120;

    if (existing) {
      await session.commitTransaction();
      res.json({
        success: true,
        data: {
          attemptId: existing._id.toString(),
          initialBoard: existing.metadata?.initialBoard || generateSolvablePuzzleBoard(),
          rewardPoints,
          timeLimitSeconds,
          dailyLimit: config.dailyLimit,
          remainingAttempts: Math.max(0, config.dailyLimit - (usedCount - 1)),
        },
      });
      return;
    }

    if (usedCount >= config.dailyLimit) {
      await session.abortTransaction();
      res.status(429).json({
        success: false,
        error: { message: `Daily puzzle limit reached (${config.dailyLimit}/${config.dailyLimit}).` },
      });
      return;
    }

    const initialBoard = generateSolvablePuzzleBoard();
    const attemptNumber = usedCount + 1;

    const attempt = new PlayEarnAttempt({
      userId,
      activityType: 'NUMBER_PUZZLE',
      date: todayStr,
      attemptNumber,
      pointsAwarded: 0,
      usdValue: 0,
      status: 'IN_PROGRESS',
      metadata: { initialBoard },
    });
    await attempt.save({ session });
    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        attemptId: attempt._id.toString(),
        initialBoard,
        rewardPoints,
        timeLimitSeconds,
        dailyLimit: config.dailyLimit,
        remainingAttempts: Math.max(0, config.dailyLimit - (attemptNumber - 1)),
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message || 'Failed to start puzzle' } });
  } finally {
    session.endSession();
  }
}

// User: Validate Sliding Photo Puzzle (Server-validated solution & duplicate protection)
export async function validatePuzzle(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      await session.abortTransaction();
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const { attemptId, finalBoard, moves, elapsedSeconds } = req.body;
    const todayStr = getTodayString();
    const config = await getOrInitConfig('NUMBER_PUZZLE');

    if (!config.enabled) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'Photo puzzle is currently disabled.' } });
      return;
    }

    // Server-side validation of solved target: [1, 2, 3, 4, 5, 6, 7, 8, 0]
    const target = [1, 2, 3, 4, 5, 6, 7, 8, 0];
    const isSolved = Array.isArray(finalBoard) &&
      finalBoard.length === 9 &&
      finalBoard.every((val, idx) => val === target[idx]);

    if (!isSolved) {
      await session.abortTransaction();
      res.status(400).json({
        success: false,
        error: { message: 'Invalid puzzle state: The puzzle has not been completely solved.' },
      });
      return;
    }

    if (!moves || moves < 1 || !elapsedSeconds || elapsedSeconds < 1) {
      await session.abortTransaction();
      res.status(400).json({
        success: false,
        error: { message: 'Invalid puzzle completion metrics.' },
      });
      return;
    }

    const pointsAwarded = config.puzzleConfig?.rewardPoints || config.minPoints || 25;
    const usdValue = pointsToUsd(pointsAwarded);

    let attempt: any = null;
    if (attemptId) {
      attempt = await PlayEarnAttempt.findOne({
        _id: attemptId,
        userId,
        activityType: 'NUMBER_PUZZLE',
      }).session(session);

      if (!attempt) {
        await session.abortTransaction();
        res.status(404).json({ success: false, error: { message: 'Puzzle session not found.' } });
        return;
      }

      if (attempt.status !== 'IN_PROGRESS') {
        await session.abortTransaction();
        res.status(409).json({ success: false, error: { message: 'Puzzle reward already claimed for this session.' } });
        return;
      }

      attempt.pointsAwarded = pointsAwarded;
      attempt.usdValue = usdValue;
      attempt.status = 'COMPLETED';
      attempt.metadata = { ...(attempt.metadata || {}), moves, elapsedSeconds, completedAt: new Date() };
      await attempt.save({ session });
    } else {
      const usedCount = await PlayEarnAttempt.countDocuments({
        userId,
        activityType: 'NUMBER_PUZZLE',
        date: todayStr,
      }).session(session);

      if (usedCount >= config.dailyLimit) {
        await session.abortTransaction();
        res.status(429).json({
          success: false,
          error: { message: `Daily puzzle limit reached (${config.dailyLimit}/${config.dailyLimit}).` },
        });
        return;
      }

      attempt = new PlayEarnAttempt({
        userId,
        activityType: 'NUMBER_PUZZLE',
        date: todayStr,
        attemptNumber: usedCount + 1,
        pointsAwarded,
        usdValue,
        status: 'COMPLETED',
        metadata: { moves, elapsedSeconds },
      });
      await attempt.save({ session });
    }

    await creditPlayEarnPoints(session, userId, attempt, `Photo Puzzle Solved (+${pointsAwarded} Points)`);

    const completedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'NUMBER_PUZZLE',
      date: attempt.date,
      status: 'COMPLETED',
    }).session(session);

    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        attemptId: attempt._id.toString(),
        pointsAwarded,
        status: 'COMPLETED',
        message: `Great job! Puzzle solved in ${moves} moves. +${pointsAwarded} Points credited!`,
        remainingAttempts: Math.max(0, config.dailyLimit - completedCount),
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message || 'Puzzle validation failed' } });
  } finally {
    session.endSession();
  }
}

// User: Start Game Zone session
export async function startGameZone(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      await session.abortTransaction();
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const { gameId } = req.body || {};
    const validGames = [
      'QUIZ_CHALLENGE',
      'MEMORY',
      '2048',
      'TIC_TAC_TOE',
      'MATH_CHALLENGE',
      'WORD',
      'SNAKE',
      'REACTION_TEST',
      'SLIDING_PUZZLE',
      'COLOR_MATCH',
      'BUBBLE',
    ];
    const normalizedGameId = validGames.includes(gameId) ? gameId : 'QUIZ_CHALLENGE';

    const todayStr = getTodayString();
    const config = await getOrInitConfig('GAME_ZONE');

    if (!config.enabled) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'Game Zone is currently disabled.' } });
      return;
    }

    const existing = await PlayEarnAttempt.findOne({
      userId,
      activityType: 'GAME_ZONE',
      date: todayStr,
      status: 'IN_PROGRESS',
    }).session(session);

    const usedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'GAME_ZONE',
      date: todayStr,
    }).session(session);

    if (existing) {
      existing.metadata = { ...(existing.metadata || {}), gameId: normalizedGameId };
      await existing.save({ session });
      await session.commitTransaction();
      res.json({
        success: true,
        data: {
          attemptId: existing._id.toString(),
          gameId: normalizedGameId,
          dailyLimit: config.dailyLimit,
          remainingAttempts: Math.max(0, config.dailyLimit - (usedCount - 1)),
          minPoints: config.minPoints,
          maxPoints: config.maxPoints,
        },
      });
      return;
    }

    if (usedCount >= config.dailyLimit) {
      await session.abortTransaction();
      res.status(429).json({
        success: false,
        error: { message: `Daily Game Zone limit reached (${config.dailyLimit}/${config.dailyLimit}).` },
      });
      return;
    }

    const attempt = new PlayEarnAttempt({
      userId,
      activityType: 'GAME_ZONE',
      date: todayStr,
      attemptNumber: usedCount + 1,
      pointsAwarded: 0,
      usdValue: 0,
      status: 'IN_PROGRESS',
      metadata: { gameId: normalizedGameId, startedAt: Date.now() },
    });
    await attempt.save({ session });
    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        attemptId: attempt._id.toString(),
        gameId: normalizedGameId,
        dailyLimit: config.dailyLimit,
        remainingAttempts: Math.max(0, config.dailyLimit - usedCount),
        minPoints: config.minPoints,
        maxPoints: config.maxPoints,
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message || 'Failed to start game' } });
  } finally {
    session.endSession();
  }
}

// User: Complete Game Zone session (Server-computed Points from score milestones)
export async function completeGameZone(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      await session.abortTransaction();
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const { attemptId, gameId, score, durationSeconds, stats } = req.body || {};
    if (!attemptId) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'attemptId is required' } });
      return;
    }

    const attempt = await PlayEarnAttempt.findOne({
      _id: attemptId,
      userId,
      activityType: 'GAME_ZONE',
    }).session(session);

    if (!attempt) {
      await session.abortTransaction();
      res.status(404).json({ success: false, error: { message: 'Game session not found.' } });
      return;
    }

    if (attempt.status !== 'IN_PROGRESS') {
      await session.abortTransaction();
      res.status(409).json({ success: false, error: { message: 'Reward already claimed for this game session.' } });
      return;
    }

    const config = await getOrInitConfig('GAME_ZONE');
    const numericScore = Math.max(0, Math.floor(Number(score) || 0));
    const duration = Math.max(0, Math.floor(Number(durationSeconds) || 0));
    const maxPts = Math.max(0, config.maxPoints || 50);
    const minPts = Math.max(0, config.minPoints || 5);

    let pointsAwarded = 0;
    if (duration >= 1 && numericScore >= 1500) {
      pointsAwarded = Math.min(maxPts, Math.max(minPts, 35));
    } else if (duration >= 1 && numericScore >= 800) {
      pointsAwarded = Math.min(maxPts, Math.max(minPts, 15));
    } else if (duration >= 1 && numericScore >= 300) {
      pointsAwarded = Math.min(maxPts, minPts);
    }

    attempt.pointsAwarded = pointsAwarded;
    attempt.usdValue = pointsToUsd(pointsAwarded);
    attempt.status = 'COMPLETED';
    attempt.metadata = {
      ...(attempt.metadata || {}),
      gameId: gameId || attempt.metadata?.gameId || 'BUBBLE',
      score: numericScore,
      durationSeconds: duration,
      stats: stats || {},
      completedAt: new Date(),
    };
    await attempt.save({ session });

    if (pointsAwarded > 0) {
      await creditPlayEarnPoints(
        session,
        userId,
        attempt,
        `Game Zone (${attempt.metadata.gameId}) • Score ${numericScore} (+${pointsAwarded} Points)`
      );
    }

    const completedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'GAME_ZONE',
      date: attempt.date,
      status: 'COMPLETED',
    }).session(session);

    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        attemptId: attempt._id.toString(),
        gameId: attempt.metadata.gameId,
        score: numericScore,
        pointsAwarded,
        status: 'COMPLETED',
        message: pointsAwarded > 0
          ? `Game completed! Score ${numericScore} earned +${pointsAwarded} Points!`
          : `Game completed with score ${numericScore}. Reach 300+ score to earn Points!`,
        remainingAttempts: Math.max(0, config.dailyLimit - completedCount),
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message || 'Game completion failed' } });
  } finally {
    session.endSession();
  }
}

// User: Get Quiz Questions (excludes correct answer index)
export async function getQuizQuestions(req: Request, res: Response): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const todayStr = getTodayString();
    const config = await getOrInitConfig('QUIZ');

    const usedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'QUIZ',
      date: todayStr,
    });

    if (usedCount >= config.dailyLimit) {
      res.status(429).json({
        success: false,
        error: { message: `Daily quiz limit reached (${config.dailyLimit}/${config.dailyLimit}).` },
      });
      return;
    }

    const questions = (config.quizQuestions || []).map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options,
      rewardPoints: q.rewardPoints,
    }));

    res.json({
      success: true,
      data: {
        questions,
        remainingAttempts: Math.max(0, config.dailyLimit - usedCount),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// User: Submit Quiz (Server-side answer validation & grading)
export async function submitQuizAnswers(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      await session.abortTransaction();
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const { answers } = req.body; // Map of questionId -> selectedIndex
    if (!answers || typeof answers !== 'object') {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'Answers object is required' } });
      return;
    }

    const todayStr = getTodayString();
    const config = await getOrInitConfig('QUIZ');

    const usedCount = await PlayEarnAttempt.countDocuments({
      userId,
      activityType: 'QUIZ',
      date: todayStr,
    }).session(session);

    if (usedCount >= config.dailyLimit) {
      await session.abortTransaction();
      res.status(429).json({
        success: false,
        error: { message: `Daily quiz limit reached (${config.dailyLimit}/${config.dailyLimit}).` },
      });
      return;
    }

    const questions = config.quizQuestions || [];
    let correctCount = 0;
    let earnedPoints = 0;

    for (const q of questions) {
      const selectedIndex = answers[q.id];
      if (selectedIndex !== undefined && selectedIndex === q.correctOptionIndex) {
        correctCount++;
        earnedPoints += q.rewardPoints || 10;
      }
    }

    const usdValue = pointsToUsd(earnedPoints);
    const attemptNumber = usedCount + 1;

    const attempt = new PlayEarnAttempt({
      userId,
      activityType: 'QUIZ',
      date: todayStr,
      attemptNumber,
      pointsAwarded: earnedPoints,
      usdValue,
      status: 'PENDING_REVIEW',
      metadata: { correctCount, totalQuestions: questions.length },
    });
    await attempt.save({ session });

    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        attemptId: attempt._id.toString(),
        correctCount,
        totalQuestions: questions.length,
        pointsAwarded: earnedPoints,
        usdValue,
        status: 'PENDING_REVIEW',
        message: `Quiz completed! Score: ${correctCount}/${questions.length}. +${earnedPoints} points ($${usdValue.toFixed(3)} USD) submitted for review.`,
        remainingAttempts: Math.max(0, config.dailyLimit - attemptNumber),
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message || 'Quiz submission failed' } });
  } finally {
    session.endSession();
  }
}

// Admin: Get all play & earn configs
export async function adminGetConfigs(req: Request, res: Response): Promise<void> {
  try {
    const activityTypes: PlayEarnActivityType[] = ['SPIN_WHEEL', 'SCRATCH_CARD', 'NUMBER_PUZZLE', 'QUIZ', 'GAME_ZONE'];
    const configs = await Promise.all(activityTypes.map((t) => getOrInitConfig(t)));
    res.json({ success: true, data: configs });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: Update config for an activity
export async function adminUpdateConfig(req: Request, res: Response): Promise<void> {
  try {
    const { activityType } = req.params;
    const { dailyLimit, minPoints, maxPoints, enabled, spinSegments, quizQuestions, puzzleConfig } = req.body;

    const config: any = await PlayEarnConfig.findOne({ activityType: activityType as PlayEarnActivityType });
    if (!config) {
      res.status(404).json({ success: false, error: { message: 'Config not found' } });
      return;
    }

    if (dailyLimit !== undefined) config.dailyLimit = Number(dailyLimit);
    if (minPoints !== undefined) config.minPoints = Number(minPoints);
    if (maxPoints !== undefined) config.maxPoints = Number(maxPoints);
    if (enabled !== undefined) config.enabled = Boolean(enabled);
    if (spinSegments !== undefined) config.spinSegments = spinSegments;
    if (quizQuestions !== undefined) config.quizQuestions = quizQuestions;
    if (puzzleConfig !== undefined) config.puzzleConfig = puzzleConfig;

    await config.save();
    res.json({ success: true, data: config });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: List play & earn attempts with status filter
export async function adminListAttempts(req: Request, res: Response): Promise<void> {
  try {
    const { status, activityType, page = 1, limit = 20 } = req.query;
    const filter: any = {};
    if (status) filter.status = status;
    if (activityType) filter.activityType = activityType;

    const skip = (Number(page) - 1) * Number(limit);
    const [attempts, total] = await Promise.all([
      PlayEarnAttempt.find(filter)
        .populate('userId', 'name mobile')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      PlayEarnAttempt.countDocuments(filter),
    ]);

    res.json({ success: true, data: { attempts, total, page: Number(page), limit: Number(limit) } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: Review and approve/reject a play & earn attempt
export async function adminReviewAttempt(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const adminId = (req as any).admin?.id || (req as any).admin?._id || (req as any).user?.id || (req as any).user?._id;
    const { id } = req.params;
    const { decision, adminNotes, rejectionReason } = req.body;

    if (!['APPROVE', 'REJECT'].includes(decision)) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'Decision must be APPROVE or REJECT' } });
      return;
    }

    const attempt = await PlayEarnAttempt.findOne({ _id: id, status: 'PENDING_REVIEW' }).session(session);
    if (!attempt) {
      await session.abortTransaction();
      res.status(409).json({ success: false, error: { message: 'Attempt not found or has already been reviewed.' } });
      return;
    }

    if (decision === 'APPROVE') {
      attempt.status = 'COMPLETED';
      attempt.metadata = {
        ...(attempt.metadata || {}),
        reviewedBy: adminId,
        reviewNotes: adminNotes,
        reviewedAt: new Date(),
      };
      await attempt.save({ session });

      if (attempt.pointsAwarded > 0) {
        const idempotencyKey = `PLAY_EARN_APPROVE_${attempt._id}`;
        const ledger = new WalletLedgerEntry({
          userId: attempt.userId,
          entryType: 'TASK_REWARD',
          amountPaise: 0,
          pointsEquivalent: attempt.pointsAwarded,
          status: 'CONFIRMED',
          referenceEntity: 'PlayEarnAttempt',
          referenceId: attempt._id,
          idempotencyKey,
          notes: `${attempt.activityType} Reward Approved (+${attempt.pointsAwarded} Points)`,
          metadata: {
            activity: attempt.activityType,
            rewardPolicy: 'REDEEMABLE_V1',
            unit: 'POINTS',
            points: attempt.pointsAwarded,
            reviewedBy: adminId,
          },
        });
        await ledger.save({ session });
      }
    } else {
      attempt.status = 'REJECTED';
      attempt.metadata = {
        ...(attempt.metadata || {}),
        reviewedBy: adminId,
        rejectionReason: rejectionReason || adminNotes || 'Rejected by admin verification',
        reviewedAt: new Date(),
      };
      await attempt.save({ session });
    }

    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        id: attempt._id,
        status: attempt.status,
        pointsAwarded: decision === 'APPROVE' ? attempt.pointsAwarded : 0,
        usdValue: decision === 'APPROVE' ? attempt.usdValue : 0,
        rejectionReason: decision === 'REJECT' ? attempt.metadata?.rejectionReason : undefined,
        message: decision === 'APPROVE'
          ? `Attempt approved! +${attempt.pointsAwarded} points ($${attempt.usdValue.toFixed(3)} USD) credited.`
          : `Attempt rejected: ${attempt.metadata?.rejectionReason}. Zero points credited.`,
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message } });
  } finally {
    session.endSession();
  }
}
