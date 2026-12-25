import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import mongoose, { Types } from 'mongoose';
import { app } from '../src/app';
import {
  User,
  AppConfig,
  AttendanceRecord,
  WalletLedgerEntry,
  AdminAuditLog,
} from '../src/models';
import { createAuthSession } from '../src/services/tokenService';
import {
  getIstDateString,
  getIstYesterdayString,
  getNextIstMidnightIso,
  computeAttendanceStatus,
  computeNextClaimProgress,
  validateAttendanceRewardsArray,
} from '../src/services/attendanceService';
import { ledgerBalance } from '../src/services/wallet/balance';
import { isDemoAdminRouteAllowed } from '../src/services/stagingDemoAdmin';
import { assertTestDatabaseIsolation, TestOwnershipTracker } from '../src/testUtils/dbIsolation';

describe('Daily Attendance & Points Reward System — Unit Tests', () => {
  it('1. Computes IST (Asia/Kolkata) calendar dates and midnight rollover accurately', () => {
    // 2026-12-25 18:29:59.999 UTC === 2026-12-25 23:59:59.999 IST
    const beforeMidnightIst = new Date('2026-12-25T18:29:59.999Z');
    // 2026-12-25 18:30:00.000 UTC === 2026-12-26 00:00:00.000 IST
    const atMidnightIst = new Date('2026-12-25T18:30:00.000Z');

    assert.equal(getIstDateString(beforeMidnightIst), '2026-12-25');
    assert.equal(getIstDateString(atMidnightIst), '2026-12-26');
    assert.equal(getIstYesterdayString(atMidnightIst), '2026-12-25');
    assert.equal(getNextIstMidnightIso(beforeMidnightIst), '2026-12-25T18:30:00.000Z');
    assert.equal(getNextIstMidnightIso(atMidnightIst), '2026-12-26T18:30:00.000Z');
  });

  it('2. Advances 7-day cycle consecutively, restarts after Day 7, and resets on missed day', () => {
    const rewards = [5, 10, 15, 20, 25, 30, 50];

    // Fresh user (no yesterday, no today)
    const fresh = computeAttendanceStatus({
      enabled: true,
      cycleRewards: rewards,
      todayRecord: null,
      yesterdayRecord: null,
      storedStreakCount: 0,
    });
    assert.equal(fresh.dayOfCycle, 1);
    assert.equal(fresh.currentStreak, 0);
    assert.equal(fresh.todayPoints, 5);
    assert.equal(fresh.totalCycleReward, 155);
    assert.equal(fresh.canClaim, true);

    // Consecutive Day 7 claimable
    const day7Ready = computeAttendanceStatus({
      enabled: true,
      cycleRewards: rewards,
      todayRecord: null,
      yesterdayRecord: { dayOfCycle: 6, pointsAwarded: 30, status: 'APPROVED' },
      storedStreakCount: 6,
    });
    assert.equal(day7Ready.dayOfCycle, 7);
    assert.equal(day7Ready.todayPoints, 50);
    assert.equal(day7Ready.canClaim, true);

    // Day 7 completed -> next day starts new cycle at Day 1 while streak keeps counting
    const newCycle = computeAttendanceStatus({
      enabled: true,
      cycleRewards: rewards,
      todayRecord: null,
      yesterdayRecord: { dayOfCycle: 7, pointsAwarded: 50, status: 'APPROVED' },
      storedStreakCount: 7,
    });
    assert.equal(newCycle.dayOfCycle, 1);
    assert.equal(newCycle.currentStreak, 7);
    assert.equal(newCycle.todayPoints, 5);

    const nextProgress = computeNextClaimProgress(
      { dayOfCycle: 7, pointsAwarded: 50, status: 'APPROVED' },
      7
    );
    assert.deepEqual(nextProgress, { newStreak: 8, dayOfCycle: 1 });

    // Missed day -> active streak resets to 0/1 and cycle resets to Day 1
    const missed = computeAttendanceStatus({
      enabled: true,
      cycleRewards: rewards,
      todayRecord: null,
      yesterdayRecord: null,
      storedStreakCount: 5,
    });
    assert.equal(missed.currentStreak, 0);
    assert.equal(missed.dayOfCycle, 1);
    assert.deepEqual(computeNextClaimProgress(null, 5), { newStreak: 1, dayOfCycle: 1 });
  });

  it('3. Applies admin reward updates prospectively and respects disabled state', () => {
    const claimedEarlier = computeAttendanceStatus({
      enabled: true,
      cycleRewards: [100, 200, 300, 400, 500, 600, 700],
      todayRecord: { dayOfCycle: 1, pointsAwarded: 5, status: 'APPROVED' },
      yesterdayRecord: null,
      storedStreakCount: 1,
    });
    assert.equal(claimedEarlier.claimedToday, true);
    assert.equal(claimedEarlier.todayPoints, 5); // Today's claimed record is preserved
    assert.equal(claimedEarlier.cycleDays[1].points, 200); // Future days reflect new config

    const disabled = computeAttendanceStatus({
      enabled: false,
      cycleRewards: [5, 10, 15, 20, 25, 30, 50],
      todayRecord: null,
      yesterdayRecord: null,
      storedStreakCount: 0,
    });
    assert.equal(disabled.enabled, false);
    assert.equal(disabled.canClaim, false);
  });

  it('4. Validates admin 7-day attendance rewards strictly', () => {
    assert.equal(validateAttendanceRewardsArray([0, 10, 20, 30, 40, 50, 100]).valid, true);
    assert.equal(validateAttendanceRewardsArray([5, 10, 15]).valid, false);
    assert.equal(validateAttendanceRewardsArray([-1, 10, 15, 20, 25, 30, 50]).valid, false);
    assert.equal(validateAttendanceRewardsArray([5.5, 10, 15, 20, 25, 30, 50]).valid, false);
    assert.equal(validateAttendanceRewardsArray([5, 10, 15, 20, 25, 30, 100001]).valid, false);
  });

  it('5. Reconciles DAILY_ATTENDANCE ledger entries without converting points to cash', () => {
    const bal = ledgerBalance([
      {
        status: 'CONFIRMED',
        entryType: 'DAILY_ATTENDANCE',
        amountPaise: 0,
        pointsEquivalent: 15,
        metadata: { rewardPolicy: 'REDEEMABLE_V1', attendanceDate: '2026-12-25', dayOfCycle: 3 },
      },
      {
        status: 'CONFIRMED',
        entryType: 'TASK_REWARD',
        amountPaise: 0,
        pointsEquivalent: 50,
      },
    ]);

    assert.equal(bal.availablePoints, 15);
    assert.equal(bal.totalEarnedPoints, 15);
    assert.equal(bal.pointsBalance, 50); // Legacy promotional points remain separated
    assert.equal(bal.availableBalancePaise, 0);
    assert.equal(bal.confirmedBalancePaise, 0);

    // Demo admin RBAC allows GET attendance settings but blocks mutations
    assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/attendance/settings').allowed, true);
    assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/attendance/settings').allowed, false);
  });
});

describe('Daily Attendance & Wallet Integration Tests (Isolated Test DB)', () => {
  let server: Server;
  let baseUrl: string;
  let isSuiteBlocked = false;
  let blockReason = '';
  const tracker = new TestOwnershipTracker();

  let adminUser: any;
  let adminToken: string;
  let userA: any;
  let tokenA: string;
  let userB: any;
  let tokenB: string;
  let createdRecordIds: Types.ObjectId[] = [];
  let createdLedgerIds: Types.ObjectId[] = [];
  let createdAuditIds: Types.ObjectId[] = [];
  let originalConfig: any = null;

  before(async () => {
    const isolation = await assertTestDatabaseIsolation();
    if (!isolation.allowed) {
      isSuiteBlocked = true;
      blockReason = isolation.reason || 'Test DB isolation not configured';
      console.warn(`\n[BLOCKED INTEGRATION TEST] Daily Attendance Suite: ${blockReason}\n`);
      return;
    }

    await Promise.all([
      User.createIndexes(),
      AppConfig.createIndexes(),
      AttendanceRecord.createIndexes(),
      WalletLedgerEntry.createIndexes(),
    ]);

    originalConfig = await AppConfig.findOne({ key: 'global' }).lean();
    await AppConfig.findOneAndUpdate(
      { key: 'global' },
      { $set: { attendanceEnabled: true, attendanceRewards: [5, 10, 15, 20, 25, 30, 50] } },
      { upsert: true }
    );

    const suffix = Math.floor(10000 + Math.random() * 90000);
    adminUser = await User.create({
      mobile: `+9198${suffix}001`,
      name: 'Attendance Test Admin',
      passwordHash: 'hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: `ATADM${suffix}`,
    });
    userA = await User.create({
      mobile: `+9198${suffix}002`,
      name: 'Attendance User A',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `ATUSA${suffix}`,
    });
    userB = await User.create({
      mobile: `+9198${suffix}003`,
      name: 'Attendance User B',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `ATUSB${suffix}`,
    });

    tracker.trackUser(adminUser._id, adminUser.mobile);
    tracker.trackUser(userA._id, userA.mobile);
    tracker.trackUser(userB._id, userB.mobile);

    const [admSess, sessA, sessB] = await Promise.all([
      createAuthSession(adminUser._id, adminUser.role, adminUser.mobile),
      createAuthSession(userA._id, userA.role, userA.mobile),
      createAuthSession(userB._id, userB.role, userB.mobile),
    ]);
    adminToken = admSess.accessToken;
    tokenA = sessA.accessToken;
    tokenB = sessB.accessToken;

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (isSuiteBlocked) return;

    if (createdRecordIds.length > 0) {
      await AttendanceRecord.deleteMany({ _id: { $in: createdRecordIds } });
    }
    if (createdLedgerIds.length > 0) {
      await WalletLedgerEntry.deleteMany({ _id: { $in: createdLedgerIds } });
    }
    if (createdAuditIds.length > 0) {
      await AdminAuditLog.deleteMany({ _id: { $in: createdAuditIds } });
    }
    if (originalConfig) {
      await AppConfig.replaceOne({ key: 'global' }, originalConfig);
    } else {
      await AppConfig.deleteOne({ key: 'global' });
    }
    await tracker.safeCleanup();

    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it('1. Independent users claim attendance atomically with DAILY_ATTENDANCE ledger entry & concurrent duplicate defense', async (t) => {
    if (isSuiteBlocked) {
      t.skip(blockReason);
      return;
    }

    // Concurrent requests for User A -> exactly 1 succeeds, 1 rejected (409)
    const [resA1, resA2] = await Promise.all([
      fetch(`${baseUrl}/api/attendance/check-in`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      }),
      fetch(`${baseUrl}/api/attendance/check-in`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA}` },
      }),
    ]);

    const statuses = [resA1.status, resA2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    const winnerBody = (await (resA1.status === 201 ? resA1 : resA2).json()) as any;
    assert.equal(winnerBody.success, true);
    assert.equal(winnerBody.data.dayOfCycle, 1);
    assert.equal(winnerBody.data.status, 'APPROVED');

    // User B remains independently eligible
    const statusBRes = await fetch(`${baseUrl}/api/attendance/status`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    const statusBJson = (await statusBRes.json()) as any;
    assert.equal(statusBJson.data.claimedToday, false);
    assert.equal(statusBJson.data.canClaim, true);

    // Wallet summary & transactions for User A reflect exact credited points and zero cash conversion
    const [walletRes, txRes] = await Promise.all([
      fetch(`${baseUrl}/api/wallet/summary`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      }),
      fetch(`${baseUrl}/api/wallet/transactions?type=DAILY_ATTENDANCE`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      }),
    ]);
    const walletJson = (await walletRes.json()) as any;
    const txJson = (await txRes.json()) as any;

    assert.equal(walletJson.data.availablePoints, winnerBody.data.pointsAwarded);
    assert.equal(walletJson.data.availableBalancePaise, 0);
    assert.equal(txJson.data.transactions.length, 1);
    assert.equal(txJson.data.transactions[0].type, 'DAILY_ATTENDANCE');
    assert.equal(txJson.data.transactions[0].dayOfCycle, 1);
    assert.equal(txJson.data.transactions[0].attendanceDate, winnerBody.data.attendanceDate);
    assert.equal(txJson.data.transactions[0].pointsEquivalent, winnerBody.data.pointsAwarded);

    const recs = await AttendanceRecord.find({ userId: userA._id }).lean();
    createdRecordIds.push(...recs.map((r) => r._id));
    const ledgers = await WalletLedgerEntry.find({ userId: userA._id }).lean();
    createdLedgerIds.push(...ledgers.map((l) => l._id));
  });

  it('2. Admin updates attendance settings with audit logging and prospective application', async (t) => {
    if (isSuiteBlocked) {
      t.skip(blockReason);
      return;
    }

    // Non-admin user must be rejected
    const forbiddenRes = await fetch(`${baseUrl}/api/admin/attendance/settings`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ attendanceEnabled: false }),
    });
    assert.equal(forbiddenRes.status, 403);

    // Admin updates rewards prospectively
    const updateRes = await fetch(`${baseUrl}/api/admin/attendance/settings`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        attendanceEnabled: true,
        attendanceRewards: [10, 20, 30, 40, 50, 60, 100],
      }),
    });
    assert.equal(updateRes.status, 200);
    const updateJson = (await updateRes.json()) as any;
    assert.equal(updateJson.data.totalCycleReward, 310);

    const audit = await AdminAuditLog.findOne({
      adminId: adminUser._id,
      action: 'ATTENDANCE_SETTINGS_UPDATED',
    }).lean();
    assert.ok(audit);
    createdAuditIds.push(audit._id);

    // User A already claimed Day 1 earlier -> old ledger entry unchanged
    const walletRes = await fetch(`${baseUrl}/api/wallet/summary`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const walletJson = (await walletRes.json()) as any;
    assert.equal(walletJson.data.availablePoints, 5);

    // User B claims under new settings -> receives 10 points
    const claimBRes = await fetch(`${baseUrl}/api/attendance/check-in`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(claimBRes.status, 201);
    const claimBJson = (await claimBRes.json()) as any;
    assert.equal(claimBJson.data.pointsAwarded, 10);

    const recsB = await AttendanceRecord.find({ userId: userB._id }).lean();
    createdRecordIds.push(...recsB.map((r) => r._id));
    const ledgersB = await WalletLedgerEntry.find({ userId: userB._id }).lean();
    createdLedgerIds.push(...ledgersB.map((l) => l._id));
  });
});
