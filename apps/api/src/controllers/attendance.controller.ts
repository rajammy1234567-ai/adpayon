import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { pointsToUsd } from '@adpayon/shared';
import { AttendanceRecord } from '../models/AttendanceRecord';
import { AppConfig } from '../models/AppConfig';
import { AdminAuditLog } from '../models/AdminAuditLog';
import { User } from '../models/User';
import { WalletLedgerEntry } from '../models/WalletLedgerEntry';
import { AuthenticatedRequest } from '../middleware/auth.middleware';
import {
  DEFAULT_ATTENDANCE_REWARDS,
  computeAttendanceStatus,
  computeNextClaimProgress,
  getIstDateString,
  getIstYesterdayString,
  validateAttendanceRewardsArray,
} from '../services/attendanceService';

async function getAttendanceConfig(session?: mongoose.ClientSession): Promise<{
  enabled: boolean;
  rewards: number[];
  version: number;
}> {
  const cfg = await AppConfig.findOne({ key: 'global' }).session(session || null).lean();
  const enabled = cfg ? cfg.attendanceEnabled !== false : true;
  const rewards =
    cfg && Array.isArray(cfg.attendanceRewards) && cfg.attendanceRewards.length === 7
      ? cfg.attendanceRewards
      : DEFAULT_ATTENDANCE_REWARDS;
  return {
    enabled,
    rewards,
    version: cfg?.version ?? 1,
  };
}

export async function getAttendanceStatus(req: Request, res: Response): Promise<void> {
  try {
    const userId = (req as any).user?.id || (req as any).user?._id;
    if (!userId) {
      res.status(401).json({ success: false, error: { message: 'Authentication required' } });
      return;
    }

    const now = new Date();
    const todayStr = getIstDateString(now);
    const yesterdayStr = getIstYesterdayString(now);

    const [todayRecord, yesterdayRecord, userRecord, config] = await Promise.all([
      AttendanceRecord.findOne({ userId, date: todayStr }).lean(),
      AttendanceRecord.findOne({ userId, date: yesterdayStr }).lean(),
      User.findById(userId).select('streakCount').lean(),
      getAttendanceConfig(),
    ]);

    const statusData = computeAttendanceStatus({
      enabled: config.enabled,
      cycleRewards: config.rewards,
      todayRecord: todayRecord
        ? {
            dayOfCycle: todayRecord.dayOfCycle,
            pointsAwarded: todayRecord.pointsAwarded,
            status: todayRecord.status,
          }
        : null,
      yesterdayRecord: yesterdayRecord
        ? {
            dayOfCycle: yesterdayRecord.dayOfCycle,
            pointsAwarded: yesterdayRecord.pointsAwarded,
            status: yesterdayRecord.status,
          }
        : null,
      storedStreakCount: userRecord?.streakCount || 0,
      now,
    });

    res.json({
      success: true,
      data: statusData,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message || 'Internal server error' } });
  }
}

export async function claimAttendance(req: Request, res: Response): Promise<void> {
  const userId = (req as any).user?.id || (req as any).user?._id;
  if (!userId) {
    res.status(401).json({ success: false, error: { message: 'Authentication required' } });
    return;
  }

  const session = await mongoose.startSession();

  try {
    const now = new Date();
    const todayStr = getIstDateString(now);
    const yesterdayStr = getIstYesterdayString(now);

    type ClaimOutcome =
      | { status: 403 | 404 | 409; code: string; message: string }
      | {
          status: 201;
          data: {
            recordId: string;
            message: string;
            currentStreak: number;
            dayOfCycle: number;
            pointsAwarded: number;
            usdValue: number;
            status: string;
            claimedToday: boolean;
            attendanceDate: string;
            ledgerEntryId?: string;
          };
        };

    const outcome = await session.withTransaction(async (): Promise<ClaimOutcome> => {
      // Serialize per-user attendance/wallet mutations so concurrent claims cannot race
      const user = await User.findByIdAndUpdate(
        userId,
        { $inc: { walletMutationVersion: 1 } },
        { session, new: true }
      );
      if (!user) {
        return { status: 404, code: 'USER_NOT_FOUND', message: 'User not found' };
      }
      if (user.status !== 'ACTIVE') {
        return { status: 403, code: 'ACCOUNT_NOT_ACTIVE', message: 'Account is not active.' };
      }

      const config = await getAttendanceConfig(session);
      if (!config.enabled) {
        return {
          status: 403,
          code: 'ATTENDANCE_DISABLED',
          message: 'Daily attendance rewards are currently disabled by administrator.',
        };
      }

      // Check authoritative calendar day (Asia/Kolkata)
      const existingToday = await AttendanceRecord.findOne({ userId, date: todayStr }).session(session);
      if (existingToday) {
        return {
          status: 409,
          code: 'ALREADY_CLAIMED',
          message: "Today's attendance reward has already been claimed.",
        };
      }

      const yesterdayRecord = await AttendanceRecord.findOne({ userId, date: yesterdayStr })
        .session(session)
        .lean();

      const { newStreak, dayOfCycle } = computeNextClaimProgress(
        yesterdayRecord
          ? {
              dayOfCycle: yesterdayRecord.dayOfCycle,
              pointsAwarded: yesterdayRecord.pointsAwarded,
              status: yesterdayRecord.status,
            }
          : null,
        user.streakCount || 0
      );

      const pointsAwarded = config.rewards[dayOfCycle - 1] ?? 0;
      const usdValue = pointsToUsd(pointsAwarded);

      const [attendanceDoc] = await AttendanceRecord.create(
        [
          {
            userId: user._id,
            date: todayStr,
            dayOfCycle,
            pointsAwarded,
            usdValue,
            status: 'APPROVED',
            claimedAt: now,
          },
        ],
        { session }
      );

      let ledgerEntryId: string | undefined;
      if (pointsAwarded > 0) {
        const idempotencyKey = `DAILY_ATTENDANCE_${user._id.toString()}_${todayStr}`;
        const existingLedger = await WalletLedgerEntry.findOne({ idempotencyKey }).session(session);
        if (!existingLedger) {
          const [ledgerDoc] = await WalletLedgerEntry.create(
            [
              {
                userId: user._id,
                entryType: 'DAILY_ATTENDANCE',
                amountPaise: 0, // Points reward only; never auto-converted to cash
                pointsEquivalent: pointsAwarded,
                status: 'CONFIRMED',
                balanceBeforePaise: 0,
                balanceAfterPaise: 0,
                referenceEntity: 'AttendanceRecord',
                referenceId: attendanceDoc._id,
                idempotencyKey,
                notes: `Daily Attendance — Day ${dayOfCycle}/7 (${todayStr})`,
                metadata: {
                  activity: 'DAILY_ATTENDANCE',
                  attendanceDate: todayStr,
                  dayOfCycle,
                  currentStreak: newStreak,
                  rewardPolicy: 'REDEEMABLE_V1',
                  rewardClassification: 'PROMOTIONAL_POINTS',
                  unit: 'POINTS',
                  points: pointsAwarded,
                  usd: usdValue,
                  timezone: 'Asia/Kolkata',
                },
              },
            ],
            { session }
          );
          ledgerEntryId = ledgerDoc._id.toString();
        } else {
          ledgerEntryId = existingLedger._id.toString();
        }
      }

      user.streakCount = newStreak;
      await user.save({ session });

      return {
        status: 201,
        data: {
          recordId: attendanceDoc._id.toString(),
          message:
            pointsAwarded > 0
              ? `Daily Attendance Day ${dayOfCycle}/7 claimed! +${pointsAwarded} points credited.`
              : `Daily Attendance Day ${dayOfCycle}/7 recorded!`,
          currentStreak: newStreak,
          dayOfCycle,
          pointsAwarded,
          usdValue,
          status: 'APPROVED',
          claimedToday: true,
          attendanceDate: todayStr,
          ledgerEntryId,
        },
      };
    }) as ClaimOutcome | null;

    if (!outcome) {
      res.status(500).json({ success: false, error: { message: 'Failed to claim attendance' } });
      return;
    }

    if (outcome.status !== 201) {
      res.status(outcome.status).json({
        success: false,
        error: { code: outcome.code, message: outcome.message },
      });
      return;
    }

    res.status(201).json({
      success: true,
      data: outcome.data,
    });
  } catch (error: any) {
    if (error.code === 11000 || error.code === 112 || error.codeName === 'WriteConflict') {
      res.status(409).json({
        success: false,
        error: { code: 'ALREADY_CLAIMED', message: "Today's attendance reward has already been claimed." },
      });
      return;
    }
    res.status(500).json({ success: false, error: { message: error.message || 'Failed to claim attendance' } });
  } finally {
    await session.endSession();
  }
}

// Admin: Get Daily Attendance Settings
export async function adminGetAttendanceSettings(_req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    let config = await AppConfig.findOne({ key: 'global' }).lean();
    if (!config) {
      config = (
        await AppConfig.create({
          key: 'global',
          attendanceEnabled: true,
          attendanceRewards: [...DEFAULT_ATTENDANCE_REWARDS],
        })
      ).toObject();
    }

    const rewards =
      Array.isArray(config.attendanceRewards) && config.attendanceRewards.length === 7
        ? config.attendanceRewards
        : [...DEFAULT_ATTENDANCE_REWARDS];

    res.json({
      success: true,
      data: {
        attendanceEnabled: config.attendanceEnabled !== false,
        attendanceRewards: rewards,
        totalCycleReward: rewards.reduce((sum, pts) => sum + pts, 0),
        timezone: 'Asia/Kolkata',
        version: config.version ?? 1,
        updatedAt: config.updatedAt,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message || 'Failed to load attendance settings' } });
  }
}

// Admin: Update Daily Attendance Settings (prospective only)
export async function adminUpdateAttendanceSettings(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { attendanceEnabled, attendanceRewards } = req.body || {};

    if (attendanceEnabled !== undefined && typeof attendanceEnabled !== 'boolean') {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'attendanceEnabled must be a boolean.' },
      });
      return;
    }

    let validatedRewards: number[] | undefined;
    if (attendanceRewards !== undefined) {
      const check = validateAttendanceRewardsArray(attendanceRewards);
      if (!check.valid) {
        res.status(400).json({
          success: false,
          error: { code: 'VALIDATION_ERROR', message: check.message },
        });
        return;
      }
      validatedRewards = check.rewards;
    }

    if (attendanceEnabled === undefined && validatedRewards === undefined) {
      res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: 'Provide attendanceEnabled or attendanceRewards to update.' },
      });
      return;
    }

    const existing = await AppConfig.findOne({ key: 'global' }).lean();
    const previous = {
      attendanceEnabled: existing ? existing.attendanceEnabled !== false : true,
      attendanceRewards:
        existing && Array.isArray(existing.attendanceRewards) && existing.attendanceRewards.length === 7
          ? existing.attendanceRewards
          : [...DEFAULT_ATTENDANCE_REWARDS],
    };

    const updateSet: Record<string, any> = {};
    if (attendanceEnabled !== undefined) updateSet.attendanceEnabled = attendanceEnabled;
    if (validatedRewards !== undefined) updateSet.attendanceRewards = validatedRewards;

    const updated = await AppConfig.findOneAndUpdate(
      { key: 'global' },
      { $inc: { version: 1 }, $set: updateSet },
      { new: true, upsert: true, runValidators: true }
    );

    const nextRewards =
      Array.isArray(updated?.attendanceRewards) && updated.attendanceRewards.length === 7
        ? updated.attendanceRewards
        : [...DEFAULT_ATTENDANCE_REWARDS];

    await AdminAuditLog.create({
      adminId: req.user!._id,
      action: 'ATTENDANCE_SETTINGS_UPDATED',
      targetEntity: 'AppConfig',
      targetId: updated?._id?.toString() || 'global',
      details: {
        previous,
        next: {
          attendanceEnabled: updated?.attendanceEnabled !== false,
          attendanceRewards: nextRewards,
        },
        prospectiveOnly: true,
      },
      ipAddress: req.ip || 'unknown',
    });

    res.json({
      success: true,
      data: {
        attendanceEnabled: updated?.attendanceEnabled !== false,
        attendanceRewards: nextRewards,
        totalCycleReward: nextRewards.reduce((sum, pts) => sum + pts, 0),
        timezone: 'Asia/Kolkata',
        version: updated?.version ?? 1,
        updatedAt: updated?.updatedAt,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message || 'Failed to update attendance settings' } });
  }
}

// Admin: List attendance records
export async function adminListAttendance(req: Request, res: Response): Promise<void> {
  try {
    const { status, date, page = 1, limit = 20 } = req.query;
    const filter: any = {};
    if (status) filter.status = status;
    if (date) filter.date = date;

    const skip = (Number(page) - 1) * Number(limit);
    const [records, total] = await Promise.all([
      AttendanceRecord.find(filter)
        .populate('userId', 'name mobile')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      AttendanceRecord.countDocuments(filter),
    ]);

    res.json({ success: true, data: { records, total, page: Number(page), limit: Number(limit) } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: { message: error.message } });
  }
}

// Admin: Review legacy pending attendance record
export async function adminReviewAttendance(req: Request, res: Response): Promise<void> {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const adminId = (req as any).admin?.id || (req as any).admin?._id || (req as any).user?.id || (req as any).user?._id;
    const { id } = req.params;
    const { decision, rejectionReason } = req.body;

    if (!['APPROVE', 'REJECT'].includes(decision)) {
      await session.abortTransaction();
      res.status(400).json({ success: false, error: { message: 'Decision must be APPROVE or REJECT' } });
      return;
    }

    const record = await AttendanceRecord.findOne({ _id: id, status: 'PENDING_REVIEW' }).session(session);
    if (!record) {
      await session.abortTransaction();
      res.status(409).json({ success: false, error: { message: 'Attendance record not found or has already been reviewed.' } });
      return;
    }

    if (decision === 'APPROVE') {
      record.status = 'APPROVED';
      record.reviewedBy = adminId;
      await record.save({ session });

      if (record.pointsAwarded > 0) {
        const idempotencyKey = `DAILY_ATTENDANCE_${record.userId.toString()}_${record.date}`;
        const existing = await WalletLedgerEntry.findOne({ idempotencyKey }).session(session);
        if (!existing) {
          const ledger = new WalletLedgerEntry({
            userId: record.userId,
            entryType: 'DAILY_ATTENDANCE',
            amountPaise: 0,
            pointsEquivalent: record.pointsAwarded,
            status: 'CONFIRMED',
            referenceEntity: 'AttendanceRecord',
            referenceId: record._id,
            idempotencyKey,
            notes: `Daily Attendance — Day ${record.dayOfCycle}/7 (${record.date})`,
            metadata: {
              activity: 'DAILY_ATTENDANCE',
              attendanceDate: record.date,
              dayOfCycle: record.dayOfCycle,
              rewardPolicy: 'REDEEMABLE_V1',
              rewardClassification: 'PROMOTIONAL_POINTS',
              unit: 'POINTS',
              points: record.pointsAwarded,
              usd: record.usdValue,
              reviewedBy: adminId,
            },
          });
          await ledger.save({ session });
        }
      }
    } else {
      record.status = 'REJECTED';
      record.reviewNotes = rejectionReason || 'Rejected by admin';
      record.reviewedBy = adminId;
      await record.save({ session });
    }

    await session.commitTransaction();

    res.json({
      success: true,
      data: {
        id: record._id,
        status: record.status,
        pointsAwarded: decision === 'APPROVE' ? record.pointsAwarded : 0,
        usdValue: decision === 'APPROVE' ? record.usdValue : 0,
        rejectionReason: decision === 'REJECT' ? record.reviewNotes : undefined,
        message: decision === 'APPROVE'
          ? `Attendance approved! +${record.pointsAwarded} points ($${record.usdValue.toFixed(3)} USD) credited.`
          : `Attendance rejected: ${record.reviewNotes}. Zero points credited.`,
      },
    });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, error: { message: error.message } });
  } finally {
    session.endSession();
  }
}
