process.env.NODE_ENV = 'test';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { app } from '../src/app';
import {
  User,
  AuthSession,
  OTPChallenge,
  DevicePushToken,
  WalletLedgerEntry,
  AuthSecurityEvent,
} from '../src/models';
import { hashPassword } from '../src/services/passwordService';
import { createAuthSession, rotateAuthSession, revokeAllUserSessions } from '../src/services/tokenService';
import { createAndSendOtp } from '../src/services/otpService';
import { assertTestDatabaseIsolation, TestOwnershipTracker } from '../src/testUtils/dbIsolation';

describe('Phase 1 & 2: Persistent Login, Concurrent Refresh & Secure Permanent Account Deletion', () => {
  let server: Server;
  let baseUrl: string;
  let isSuiteBlocked = false;
  const tracker = new TestOwnershipTracker();

  const suffix = crypto.randomInt(100000, 999999);
  const userAMobile = `+919111${suffix}`;
  const userBMobile = `+919222${suffix}`;
  const adminMobile = `+919333${suffix}`;

  let userAId = '';
  let userBId = '';
  let adminId = '';

  let userAAccess = '';
  let userARefresh = '';
  let userBAccess = '';
  let adminAccess = '';

  before(async () => {
    const isolation = await assertTestDatabaseIsolation();
    if (!isolation.allowed) {
      isSuiteBlocked = true;
      return;
    }

    const pwHash = await hashPassword('TestPass!2026');
    const [admin, userA] = await User.create([
      {
        name: 'Protected Test Admin',
        mobile: adminMobile,
        passwordHash: pwHash,
        role: 'ADMIN',
        status: 'ACTIVE',
        mobileVerified: true,
        referralCode: `ADM${suffix}`,
        metadata: { accountType: 'OWNER_ADMIN', kycStatus: 'VERIFIED' },
      },
      {
        name: 'Disposable Customer A',
        mobile: userAMobile,
        passwordHash: pwHash,
        role: 'USER',
        status: 'ACTIVE',
        mobileVerified: true,
        referralCode: `USA${suffix}`,
        directReferralsCount: 1,
        metadata: { accountType: 'USER', kycStatus: 'NOT_SUBMITTED' },
      },
    ]);
    const userB = await User.create({
      name: 'Disposable Customer B',
      mobile: userBMobile,
      passwordHash: pwHash,
      role: 'USER',
      status: 'ACTIVE',
      mobileVerified: true,
      referralCode: `USB${suffix}`,
      sponsorId: userA._id,
      ancestors: [userA._id],
      metadata: { accountType: 'USER', kycStatus: 'NOT_SUBMITTED' },
    });

    adminId = admin._id.toString();
    userAId = userA._id.toString();
    userBId = userB._id.toString();
    tracker.trackUser(adminId, adminMobile);
    tracker.trackUser(userAId, userAMobile);
    tracker.trackUser(userBId, userBMobile);

    // Seed immutable wallet ledger entry and push token for User A
    await WalletLedgerEntry.create({
      userId: userA._id,
      entryType: 'DAILY_ATTENDANCE',
      amountPaise: 0,
      pointsEquivalent: 150,
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 0,
      idempotencyKey: `del-test-${suffix}`,
      notes: 'Test attendance reward',
    });

    await DevicePushToken.create({
      userId: userA._id,
      token: `ExponentPushToken[test-${suffix}]`,
      platform: 'android',
      environment: 'test',
      active: true,
      pushEnabled: true,
    });

    const [sessA, sessB, sessAdmin] = await Promise.all([
      createAuthSession(userA._id, 'USER', userAMobile),
      createAuthSession(userB._id, 'USER', userBMobile),
      createAuthSession(admin._id, 'ADMIN', adminMobile),
    ]);
    userAAccess = sessA.accessToken;
    userARefresh = sessA.refreshToken;
    userBAccess = sessB.accessToken;
    adminAccess = sessAdmin.accessToken;

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await AuthSession.deleteMany({
      userId: { $in: [userAId, userBId, adminId].filter(Boolean) },
    }).catch(() => {});
    await OTPChallenge.deleteMany({
      mobile: { $in: [userAMobile, userBMobile, adminMobile] },
    }).catch(() => {});
    await WalletLedgerEntry.deleteMany({ userId: userAId }).catch(() => {});
    await DevicePushToken.deleteMany({ userId: userAId }).catch(() => {});
    await AuthSecurityEvent.deleteMany({
      userId: { $in: [userAId, userBId, adminId].filter(Boolean) },
    }).catch(() => {});
    await tracker.safeCleanup();
    await mongoose.disconnect();
  });

  it('1. Persistent login after cold restart: refresh token restores access token and /auth/me', async () => {
    if (isSuiteBlocked) return;
    const res = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: userARefresh }),
    });
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.ok(body.data?.tokens?.accessToken);
    assert.ok(body.data?.tokens?.refreshToken);

    userAAccess = body.data.tokens.accessToken;
    userARefresh = body.data.tokens.refreshToken;

    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${userAAccess}` },
    });
    assert.equal(meRes.status, 200);
    const meBody = (await meRes.json()) as any;
    assert.equal(meBody.data.user.id, userAId);
  });

  it('2. Concurrent refresh rotation race is handled atomically without false reuse revocation', async () => {
    if (isSuiteBlocked) return;
    const [r1, r2] = await Promise.all([
      rotateAuthSession(userARefresh),
      rotateAuthSession(userARefresh),
    ]);
    const successes = [r1, r2].filter((r) => r.success);
    assert.equal(successes.length, 1);
    const winner = successes[0]!;
    userAAccess = winner.tokens!.accessToken;
    userARefresh = winner.tokens!.refreshToken;
  });

  it('3. Revoked sessions cannot refresh or access protected endpoints', async () => {
    if (isSuiteBlocked) return;
    const tempSess = await createAuthSession(new mongoose.Types.ObjectId(userBId), 'USER', userBMobile);
    await revokeAllUserSessions(new mongoose.Types.ObjectId(userBId));

    const refreshRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: tempSess.refreshToken }),
    });
    assert.equal(refreshRes.status, 401);

    // Re-issue clean session for User B
    const freshB = await createAuthSession(new mongoose.Types.ObjectId(userBId), 'USER', userBMobile);
    userBAccess = freshB.accessToken;
  });

  it('4. Admin account protection: ADMIN / OWNER_ADMIN cannot use customer deletion endpoints', async () => {
    if (isSuiteBlocked) return;
    const res = await fetch(`${baseUrl}/auth/account/delete/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminAccess}`,
      },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as any;
    assert.equal(body.error.code, 'ADMIN_ACCOUNT_PROTECTED');
  });

  it('5. Cross-account deletion prevention: User B cannot request deletion for User A', async () => {
    if (isSuiteBlocked) return;
    const res = await fetch(`${baseUrl}/auth/account/delete/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userBAccess}`,
      },
      body: JSON.stringify({ userId: userAId }),
    });
    assert.equal(res.status, 403);
    const body = (await res.json()) as any;
    assert.equal(body.error.code, 'CROSS_ACCOUNT_FORBIDDEN');
  });

  it('6. Incorrect OTP purpose: LOGIN/AUTH OTP cannot be used for ACCOUNT_DELETION', async () => {
    if (isSuiteBlocked) return;
    const loginOtp = await createAndSendOtp(userAMobile, 'AUTH', '127.0.0.1', { skipRateLimit: true });
    assert.equal(loginOtp.success, true);

    const res = await fetch(`${baseUrl}/auth/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAAccess}`,
      },
      body: JSON.stringify({
        otp: loginOtp.rawOtp,
        requestId: loginOtp.requestId,
        confirmDeletion: true,
      }),
    });
    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.equal(body.error.code, 'EXPIRED_OR_NOT_FOUND');
  });

  it('7. Invalid and expired deletion OTPs are rejected', async () => {
    if (isSuiteBlocked) return;
    const delOtp = await createAndSendOtp(userAMobile, 'ACCOUNT_DELETION', '127.0.0.1', {
      skipRateLimit: true,
      userId: new mongoose.Types.ObjectId(userAId),
    });
    assert.equal(delOtp.success, true);

    // Invalid OTP
    const badRes = await fetch(`${baseUrl}/auth/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAAccess}`,
      },
      body: JSON.stringify({
        otp: '000000',
        requestId: delOtp.requestId,
        confirmDeletion: true,
      }),
    });
    assert.equal(badRes.status, 400);
    const badBody = (await badRes.json()) as any;
    assert.equal(badBody.error.code, 'INVALID_OTP');

    // Expire challenge manually and verify rejection
    await OTPChallenge.updateOne(
      { requestId: delOtp.requestId },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    const expRes = await fetch(`${baseUrl}/auth/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAAccess}`,
      },
      body: JSON.stringify({
        otp: delOtp.rawOtp,
        requestId: delOtp.requestId,
        confirmDeletion: true,
      }),
    });
    assert.equal(expRes.status, 400);
    const expBody = (await expRes.json()) as any;
    assert.equal(expBody.error.code, 'EXPIRED_OR_NOT_FOUND');
  });

  it('8. Successful customer deletion, OTP replay prevention, session revocation, & data integrity', async () => {
    if (isSuiteBlocked) return;
    const delOtp = await createAndSendOtp(userAMobile, 'ACCOUNT_DELETION', '127.0.0.1', {
      skipRateLimit: true,
      userId: new mongoose.Types.ObjectId(userAId),
    });
    assert.equal(delOtp.success, true);

    const delRes = await fetch(`${baseUrl}/auth/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAAccess}`,
      },
      body: JSON.stringify({
        otp: delOtp.rawOtp,
        requestId: delOtp.requestId,
        confirmDeletion: true,
      }),
    });
    assert.equal(delRes.status, 200);

    // Old access token is immediately rejected
    const meAfter = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${userAAccess}` },
    });
    assert.equal(meAfter.status, 401);

    // Old refresh token cannot restore deleted account
    const refreshAfter = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: userARefresh }),
    });
    assert.equal(refreshAfter.status, 401);

    // OTP replay prevention
    const replayRes = await fetch(`${baseUrl}/auth/account/delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${userAAccess}`,
      },
      body: JSON.stringify({
        otp: delOtp.rawOtp,
        requestId: delOtp.requestId,
        confirmDeletion: true,
      }),
    });
    assert.equal(replayRes.status, 401);

    // Verify PII anonymized, push tokens removed, financial ledger & referral tree preserved
    const [deletedUser, pushCount, ledgerCount, downlineUser] = await Promise.all([
      User.findById(userAId).lean(),
      DevicePushToken.countDocuments({ userId: userAId }),
      WalletLedgerEntry.countDocuments({ userId: userAId }),
      User.findById(userBId).lean(),
    ]);

    assert.equal(deletedUser?.name, 'Deleted User');
    assert.equal(deletedUser?.mobile, undefined);
    assert.equal(deletedUser?.metadata?.accountDeleted, true);
    assert.equal(pushCount, 0);
    assert.equal(ledgerCount, 1);
    assert.equal(downlineUser?.sponsorId?.toString(), userAId);
  });

  it('9. Public account deletion & privacy pages respond HTTP 200 and web OTP deletion works', async () => {
    if (isSuiteBlocked) return;
    const rootUrl = baseUrl.replace(/\/api$/, '');
    const [delPage, privPage] = await Promise.all([
      fetch(`${rootUrl}/account-deletion`),
      fetch(`${rootUrl}/privacy`),
    ]);
    assert.equal(delPage.status, 200);
    assert.equal(privPage.status, 200);

    // Admin mobile is protected on web deletion endpoint too
    const adminWebRes = await fetch(`${baseUrl}/privacy/delete-account/send-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: adminMobile }),
    });
    assert.equal(adminWebRes.status, 403);

    // Disposable Customer B can delete via web OTP flow
    const webOtp = await createAndSendOtp(userBMobile, 'ACCOUNT_DELETION', '127.0.0.1', {
      skipRateLimit: true,
      userId: new mongoose.Types.ObjectId(userBId),
    });
    assert.equal(webOtp.success, true);

    const webConfirmRes = await fetch(`${baseUrl}/privacy/delete-account/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mobile: userBMobile,
        otp: webOtp.rawOtp,
        requestId: webOtp.requestId,
        confirmDeletion: true,
      }),
    });
    assert.equal(webConfirmRes.status, 200);
  });
});
