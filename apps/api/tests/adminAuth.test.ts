import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import {
  User,
  Campaign,
  AdminAuditLog,
  AuthSecurityEvent,
} from '../src/models';
import { hashPassword } from '../src/services/passwordService';
import { generateAccessToken } from '../src/services/tokenService';
import {
  TestOwnershipTracker,
  assertTestDatabaseIsolation,
} from '../src/testUtils/dbIsolation';

describe('Admin Authentication, Account Management & RBAC Integration Tests', () => {
  const app = createApp();
  let server: Server;
  let baseUrl: string;

  const tracker = new TestOwnershipTracker();
  let isSuiteBlocked = false;
  let blockReason = '';

  const runHex = crypto.randomBytes(4).toString('hex');
  const adminMobile = `+919777${crypto.randomInt(100000, 999999)}`;
  const adminEmail = `superadmin.${runHex}@adpayon.test`;
  const regularMobile = `+919666${crypto.randomInt(100000, 999999)}`;
  const lockoutMobile = `+919755${crypto.randomInt(100000, 999999)}`;
  const scopedAdminMobile = `+919744${crypto.randomInt(100000, 999999)}`;
  const subAdminMobile = `+919733${crypto.randomInt(100000, 999999)}`;
  const adminPassword = 'AdminPassword123!';
  const rotatedPassword = 'RotatedAdmin999!';

  let adminUser: any;
  let regularUser: any;
  let lockoutUser: any;
  let adminAccessToken: string;
  let adminRefreshToken: string;
  let scopedAdminToken: string;
  let subAdminToken: string;
  let testCampaignId: string;

  before(async () => {
    const isolation = await assertTestDatabaseIsolation();
    if (!isolation.allowed) {
      isSuiteBlocked = true;
      blockReason = isolation.reason || 'Database isolation not configured';
      console.warn(`\n[BLOCKED INTEGRATION TEST] Admin Auth Suite: ${blockReason}\n`);
      return;
    }

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });

    const [adminHash, regularHash] = await Promise.all([
      hashPassword(adminPassword),
      hashPassword('RegularUser123!'),
    ]);

    adminUser = await User.create({
      mobile: adminMobile,
      email: adminEmail,
      name: 'Super Admin Engineer',
      passwordHash: adminHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: `ADM_${runHex}1`,
      metadata: { kycStatus: 'VERIFIED', language: 'en', accountType: 'OWNER_ADMIN' },
    });
    tracker.trackUser(adminUser._id, adminMobile);

    lockoutUser = await User.create({
      mobile: lockoutMobile,
      name: 'Lockout Test Admin',
      passwordHash: adminHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: `LCK_${runHex}3`,
      metadata: { kycStatus: 'VERIFIED', language: 'en' },
    });
    tracker.trackUser(lockoutUser._id, lockoutMobile);

    regularUser = await User.create({
      mobile: regularMobile,
      name: 'Regular Earner',
      passwordHash: regularHash,
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `USR_${runHex}2`,
      metadata: { kycStatus: 'VERIFIED', language: 'en' },
    });
    tracker.trackUser(regularUser._id, regularMobile);

    const campaign = await Campaign.create({
      name: `Admin Auth Test Campaign ${runHex}`,
      advertiserName: 'Brand Test Partner',
      advertiserBudgetPaise: 5000000,
      authorizedAgreementRef: `AGR-AUTH-${runHex}`,
      webhookSecret: 'secret_admin_test_webhook_key_xyz',
      status: 'ACTIVE',
      createdBy: adminUser._id,
    });
    testCampaignId = campaign._id.toString();
    tracker.trackCampaign(campaign._id);
  });

  after(async () => {
    if (isSuiteBlocked) return;

    await tracker.safeCleanup();

    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it('1. POST /api/admin/auth/login rejects requests with missing credentials (HTTP 400)', async (t) => {
    if (isSuiteBlocked) return t.skip(blockReason);

    const res = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    assert.equal(res.status, 400);
    const body = (await res.json()) as any;
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });

  it('2. POST /api/admin/auth/login rejects standard user with HTTP 403 Forbidden', async (t) => {
    if (isSuiteBlocked) return t.skip(blockReason);

    const res = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mobile: regularMobile,
        password: 'RegularUser123!',
      }),
    });

    assert.equal(res.status, 403);
    const body = (await res.json()) as any;
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'FORBIDDEN');
  });

  it('3. POST /api/admin/auth/login enforces invalid password check and locks account after 5 failures (HTTP 423)', async (t) => {
    if (isSuiteBlocked) return t.skip(blockReason);

    for (let i = 1; i <= 4; i += 1) {
      const failRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: lockoutMobile, password: 'WrongAdminPassword999!' }),
      });
      assert.equal(failRes.status, 401);
      const b = (await failRes.json()) as any;
      assert.equal(b.error.code, 'INVALID_CREDENTIALS');
    }

    const lockRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: lockoutMobile, password: 'WrongAdminPassword999!' }),
    });
    assert.equal(lockRes.status, 423);
    const lockBody = (await lockRes.json()) as any;
    assert.equal(lockBody.error.code, 'ACCOUNT_LOCKED');

    // Even valid password must remain blocked while locked
    const blockedValid = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: lockoutMobile, password: adminPassword }),
    });
    assert.equal(blockedValid.status, 423);
  });

  it('4. Super Admin logs in directly via ID + Password with no MFA/OTP and legacy mfa-verify is removed', async (t) => {
    if (isSuiteBlocked) return t.skip(blockReason);

    const res = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: adminEmail,
        password: adminPassword,
      }),
    });

    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.success, true);
    assert.equal(body.data.mfaRequired, false);
    assert.ok(body.data.accessToken);
    assert.ok(body.data.refreshToken);
    assert.equal(body.data.admin.role, 'ADMIN');
    assert.equal(body.data.admin.isSuperAdmin, true);

    adminAccessToken = body.data.accessToken;
    adminRefreshToken = body.data.refreshToken;

    const mfaRes = await fetch(`${baseUrl}/api/admin/auth/mfa-verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mfaSessionToken: 'dummy', otp: '123456' }),
    });
    assert.equal(mfaRes.status, 404);

    const auditRecord = await AdminAuditLog.findOne({
      adminId: adminUser._id,
      action: 'ADMIN_LOGIN_SUCCESS',
    });
    assert.ok(auditRecord);
    tracker.trackAuditLog(auditRecord._id);
  });

  it('5. Super Admin creates Scoped Admin & Sub-Admin for direct password login while enforcing strict RBAC', async (t) => {
    if (isSuiteBlocked) return t.skip(blockReason);

    const createScoped = await fetch(`${baseUrl}/api/admin/accounts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        mobile: scopedAdminMobile,
        name: 'Scoped Ops Admin',
        role: 'ADMIN',
        fullAccess: false,
        password: 'ScopedAdmin!2026',
        permissions: ['SOCIAL_MEDIA_REVIEW', 'SOCIAL_MEDIA_VIEW'],
      }),
    });
    assert.equal(createScoped.status, 201);
    const scopedJson = (await createScoped.json()) as any;
    tracker.trackUser(scopedJson.data.subAdmin.id, scopedAdminMobile);

    const createSub = await fetch(`${baseUrl}/api/admin/accounts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        mobile: subAdminMobile,
        name: 'Academy Sub-Admin',
        role: 'SUB_ADMIN',
        password: 'SubAdmin!2026',
        permissions: ['ACADEMY_MANAGE'],
      }),
    });
    assert.equal(createSub.status, 201);
    const subJson = (await createSub.json()) as any;
    tracker.trackUser(subJson.data.subAdmin.id, subAdminMobile);

    // Direct login works for both Scoped Admin and Sub-Admin without MFA
    const [sLogin, subLogin] = await Promise.all([
      fetch(`${baseUrl}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: scopedAdminMobile, password: 'ScopedAdmin!2026' }),
      }),
      fetch(`${baseUrl}/api/admin/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: subAdminMobile, password: 'SubAdmin!2026' }),
      }),
    ]);
    assert.equal(sLogin.status, 200);
    assert.equal(subLogin.status, 200);
    const [sBody, subBody]: any[] = await Promise.all([sLogin.json(), subLogin.json()]);
    assert.equal(sBody.data.mfaRequired, false);
    assert.equal(subBody.data.mfaRequired, false);
    scopedAdminToken = sBody.data.accessToken;
    subAdminToken = subBody.data.accessToken;

    // Scoped Admin & Sub-Admin are blocked from Super Admin account provisioning & withdrawals
    const [deniedAcct, deniedWithdraw, allowedSocial] = await Promise.all([
      fetch(`${baseUrl}/api/admin/accounts`, { headers: { Authorization: `Bearer ${scopedAdminToken}` } }),
      fetch(`${baseUrl}/api/admin/withdrawals`, { headers: { Authorization: `Bearer ${scopedAdminToken}` } }),
      fetch(`${baseUrl}/api/admin/social-media/submissions`, { headers: { Authorization: `Bearer ${scopedAdminToken}` } }),
    ]);
    assert.equal(deniedAcct.status, 403);
    assert.equal(deniedWithdraw.status, 403);
    assert.equal(allowedSocial.status, 200);

    // Sub-Admin without SOCIAL_MEDIA_REVIEW is rejected on social submissions
    const subDenied = await fetch(`${baseUrl}/api/admin/social-media/submissions`, {
      headers: { Authorization: `Bearer ${subAdminToken}` },
    });
    assert.equal(subDenied.status, 403);
  });

  it('6. Authenticated Admin rotates own password, old sessions and legacy tokens without sv are revoked, and old password is rejected', async (t) => {
    if (isSuiteBlocked) return t.skip(blockReason);

    const oldAccessToken = adminAccessToken;
    const oldRefreshToken = adminRefreshToken;

    const meBeforeRes = await fetch(`${baseUrl}/api/admin/auth/me`, {
      headers: { Authorization: `Bearer ${oldAccessToken}` },
    });
    assert.equal(meBeforeRes.status, 200);
    const superAdminId = ((await meBeforeRes.json()) as any).data.admin.id as string;

    // Simulate a legacy token lacking the `sv` claim before password rotation
    const legacyAdminToken = generateAccessToken({
      userId: superAdminId,
      role: 'ADMIN',
      mobile: adminMobile,
    });

    const rotRes = await fetch(`${baseUrl}/api/admin/auth/change-password`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        currentPassword: adminPassword,
        newPassword: rotatedPassword,
      }),
    });
    assert.equal(rotRes.status, 200);

    // Old access, legacy token without sv, and refresh tokens must all be invalidated immediately
    const [revokedMeRes, legacyPostRes, revokedRefreshRes] = await Promise.all([
      fetch(`${baseUrl}/api/admin/auth/me`, {
        headers: { Authorization: `Bearer ${oldAccessToken}` },
      }),
      fetch(`${baseUrl}/api/admin/auth/me`, {
        headers: { Authorization: `Bearer ${legacyAdminToken}` },
      }),
      fetch(`${baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: oldRefreshToken }),
      }),
    ]);
    assert.equal(revokedMeRes.status, 401);
    const revokedMeBody = (await revokedMeRes.json()) as any;
    assert.equal(revokedMeBody.error.code, 'SESSION_REVOKED');
    assert.equal(legacyPostRes.status, 401);
    assert.equal(((await legacyPostRes.json()) as any).error.code, 'SESSION_REVOKED');
    assert.equal(revokedRefreshRes.status, 401);

    const oldTry = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: adminMobile, password: adminPassword }),
    });
    assert.equal(oldTry.status, 401);

    const newTry = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: adminMobile, password: rotatedPassword }),
    });
    assert.equal(newTry.status, 200);
    const newBody = (await newTry.json()) as any;
    adminAccessToken = newBody.data.accessToken;
    adminRefreshToken = newBody.data.refreshToken;
  });

  it('7. Profile, metrics, secret reveal, audit logs, and logout work with direct Admin session', async (t) => {
    if (isSuiteBlocked) return t.skip(blockReason);

    const meRes = await fetch(`${baseUrl}/api/admin/auth/me`, {
      headers: { Authorization: `Bearer ${adminAccessToken}` },
    });
    assert.equal(meRes.status, 200);

    const metRes = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: `Bearer ${adminAccessToken}` },
    });
    assert.equal(metRes.status, 200);

    const revRes = await fetch(`${baseUrl}/api/admin/campaigns/${testCampaignId}/reveal-secret`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAccessToken}` },
    });
    assert.equal(revRes.status, 200);
    assert.equal(((await revRes.json()) as any).data.webhookSecret, 'secret_admin_test_webhook_key_xyz');

    const logRes = await fetch(`${baseUrl}/api/admin/audit-logs?limit=10`, {
      headers: { Authorization: `Bearer ${adminAccessToken}` },
    });
    assert.equal(logRes.status, 200);

    const outRes = await fetch(`${baseUrl}/api/admin/auth/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminAccessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ refreshToken: adminRefreshToken }),
    });
    assert.equal(outRes.status, 200);
  });
});
