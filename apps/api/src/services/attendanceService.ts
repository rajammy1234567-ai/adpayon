import { pointsToUsd } from '@adpayon/shared';

export const DEFAULT_ATTENDANCE_REWARDS = [5, 10, 15, 20, 25, 30, 50];
export const MAX_ATTENDANCE_REWARD_POINTS = 100000;
const IST_OFFSET_MS = 330 * 60 * 1000; // Asia/Kolkata is fixed UTC+05:30 (no DST)
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Returns the calendar date string (YYYY-MM-DD) in Asia/Kolkata (IST) for a given instant.
 */
export function getIstDateString(date: Date = new Date()): string {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Returns yesterday's calendar date string (YYYY-MM-DD) in Asia/Kolkata (IST) for a given instant.
 */
export function getIstYesterdayString(date: Date = new Date()): string {
  return getIstDateString(new Date(date.getTime() - DAY_MS));
}

/**
 * Returns the UTC ISO timestamp of the next midnight in Asia/Kolkata (IST).
 */
export function getNextIstMidnightIso(date: Date = new Date()): string {
  const istNow = new Date(date.getTime() + IST_OFFSET_MS);
  const nextMidnightIstAsUtcMs = Date.UTC(
    istNow.getUTCFullYear(),
    istNow.getUTCMonth(),
    istNow.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return new Date(nextMidnightIstAsUtcMs - IST_OFFSET_MS).toISOString();
}

export interface AttendanceRecordSnapshot {
  dayOfCycle: number;
  pointsAwarded: number;
  status?: string;
}

export interface AttendanceComputationInput {
  enabled: boolean;
  cycleRewards: number[];
  todayRecord: AttendanceRecordSnapshot | null;
  yesterdayRecord: AttendanceRecordSnapshot | null;
  storedStreakCount: number;
  now?: Date;
}

export interface AttendanceStatusComputation {
  enabled: boolean;
  currentStreak: number;
  claimedToday: boolean;
  dayOfCycle: number;
  cycleDays: Array<{
    day: number;
    points: number;
    usdValue: number;
    isClaimed: boolean;
    isToday: boolean;
    isLocked: boolean;
  }>;
  todayPoints: number;
  todayUsd: number;
  totalCycleReward: number;
  canClaim: boolean;
  serverDateIst: string;
  nextResetAtIst: string;
}

/**
 * Pure deterministic calculation of 7-day IST attendance cycle state.
 * - Day 1..7 advances consecutively when yesterday was claimed.
 * - Completes Day 7 and starts a new cycle at Day 1 the next day.
 * - Missed day resets dayOfCycle to 1 and active streak to 0 (prior history & wallet untouched).
 * - Preserves already-claimed todayRecord points even if admin updates future rewards.
 */
export function computeAttendanceStatus(
  input: AttendanceComputationInput
): AttendanceStatusComputation {
  const now = input.now ?? new Date();
  const rewards =
    Array.isArray(input.cycleRewards) && input.cycleRewards.length === 7
      ? input.cycleRewards
      : DEFAULT_ATTENDANCE_REWARDS;

  const validToday =
    input.todayRecord && input.todayRecord.status !== 'REJECTED'
      ? input.todayRecord
      : null;
  const validYesterday =
    input.yesterdayRecord && input.yesterdayRecord.status !== 'REJECTED'
      ? input.yesterdayRecord
      : null;

  const claimedToday = Boolean(validToday);

  let currentStreak = input.storedStreakCount || 0;
  if (claimedToday) {
    currentStreak = Math.max(1, currentStreak);
  } else if (!validYesterday) {
    currentStreak = 0;
  }

  let dayOfCycle = 1;
  if (validToday) {
    dayOfCycle = validToday.dayOfCycle;
  } else if (validYesterday) {
    dayOfCycle = (validYesterday.dayOfCycle % 7) + 1;
  } else {
    dayOfCycle = 1;
  }

  const cycleDays = rewards.map((configuredPoints, index) => {
    const dayNum = index + 1;
    const isClaimed = claimedToday ? dayNum <= dayOfCycle : dayNum < dayOfCycle;
    const isToday = dayNum === dayOfCycle;
    const isLocked = dayNum > dayOfCycle;
    // Preserve actual credited reward for today if already claimed before an admin config change
    const effectivePoints =
      claimedToday && validToday && dayNum === dayOfCycle
        ? validToday.pointsAwarded
        : configuredPoints;

    return {
      day: dayNum,
      points: effectivePoints,
      usdValue: pointsToUsd(effectivePoints),
      isClaimed,
      isToday,
      isLocked,
    };
  });

  const todayPoints = cycleDays[dayOfCycle - 1]?.points ?? rewards[dayOfCycle - 1] ?? 0;
  const totalCycleReward = rewards.reduce((sum, pts) => sum + pts, 0);

  return {
    enabled: input.enabled,
    currentStreak,
    claimedToday,
    dayOfCycle,
    cycleDays,
    todayPoints,
    todayUsd: pointsToUsd(todayPoints),
    totalCycleReward,
    canClaim: input.enabled && !claimedToday,
    serverDateIst: getIstDateString(now),
    nextResetAtIst: getNextIstMidnightIso(now),
  };
}

/**
 * Computes next streak & cycle day for an authoritative server check-in.
 */
export function computeNextClaimProgress(
  yesterdayRecord: AttendanceRecordSnapshot | null,
  storedStreakCount: number
): { newStreak: number; dayOfCycle: number } {
  const validYesterday =
    yesterdayRecord && yesterdayRecord.status !== 'REJECTED' ? yesterdayRecord : null;

  if (!validYesterday) {
    return { newStreak: 1, dayOfCycle: 1 };
  }

  const prevStreak = storedStreakCount && storedStreakCount >= 1 ? storedStreakCount : 1;
  return {
    newStreak: prevStreak + 1,
    dayOfCycle: (validYesterday.dayOfCycle % 7) + 1,
  };
}

/**
 * Validates admin-configured 7-day attendance reward amounts.
 */
export function validateAttendanceRewardsArray(
  rewards: unknown
): { valid: true; rewards: number[] } | { valid: false; message: string } {
  if (!Array.isArray(rewards) || rewards.length !== 7) {
    return {
      valid: false,
      message: 'Attendance rewards must contain exactly 7 values (Day 1 through Day 7).',
    };
  }
  for (let i = 0; i < 7; i++) {
    const val = rewards[i];
    if (
      typeof val !== 'number' ||
      !Number.isInteger(val) ||
      val < 0 ||
      val > MAX_ATTENDANCE_REWARD_POINTS
    ) {
      return {
        valid: false,
        message: `Day ${i + 1} reward must be a whole integer between 0 and ${MAX_ATTENDANCE_REWARD_POINTS.toLocaleString()} points.`,
      };
    }
  }
  return { valid: true, rewards: [...rewards] };
}
