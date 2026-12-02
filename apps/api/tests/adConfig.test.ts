process.env.NODE_ENV = 'test';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { app } from '../src/app';
import { User, AdConfig, AdminAuditLog } from '../src/models';
import { env } from '../src/config/env';
import { assertTestDatabaseIsolation, TestOwnershipTracker } from '../src/testUtils/dbIsolation';
import { hashPassword } from '../src/services/passwordService';

describe('AdMob Configuration, Hard Safety Limits & Admin Authorization Tests', () => {
  let server: Server;
  let baseUrl: string;
  let isSuiteBlocked = false;
  const tracker = new TestOwnershipTracker();
  let adminToken = '';

  const runId = Math.floor(10000 + Math.random() * 90000);
  const adminMobile = `+917${runId}9999`;

  before(async () => {
    const isolation = await assertTestDatabaseIsolation();
    if (!isolation.allowed) {
      isSuiteBlocked = true;
      return;
    }

    const passwordHash = await hashPassword('AdMobTest@1234');
    const adminUser = await User.create({
      mobile: adminMobile,
      name: 'AdMob Test Admin',
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: `ADM${runId}`,
    });
    tracker.trackUser(adminUser._id.toString(), adminMobile);

    adminToken = jwt.sign(
      { userId: adminUser._id.toString(), role: 'ADMIN', sessionId: new mongoose.Types.ObjectId().toString() },
      env.JWT_ACCESS_SECRET,
      { algorithm: 'HS256', expiresIn: '15m', issuer: 'adpayon-api' }
    );

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (isSuiteBlocked) return;
    await AdConfig.deleteOne({ key: 'global' });
    await AdminAuditLog.deleteMany({ action: 'AD_CONFIG_UPDATED' });
    await tracker.safeCleanup();
    if (server) await new Promise<void>((r) => server.close(() => r()));
    await mongoose.disconnect();
  });

  it('enforces safe OFF defaults, rejects unauthorized admin access, validates limits, and syncs public config', async (t) => {
    if (isSuiteBlocked) {
      t.skip('Test DB isolation not configured');
      return;
    }

    // 1. Public config defaults to all ads OFF
    const pubRes = await fetch(`${baseUrl}/api/ads/config`);
    assert.equal(pubRes.status, 200);
    const pubJson = (await pubRes.json()) as any;
    assert.equal(pubJson.data.adsEnabled, false);
    assert.equal(pubJson.data.formats.appOpen, false);
    assert.equal(pubJson.data.formats.rewarded, false);
    assert.equal(pubJson.data.nativeInterval, 6);
    assert.equal(pubJson.data.interstitialCooldownSeconds, 300);

    // 2. Unauthorized access rejected
    const unauthRes = await fetch(`${baseUrl}/api/admin/ads/config`);
    assert.equal(unauthRes.status, 401);

    // 3. Rejects invalid safety bounds (appOpen: true, cooldown < 300, invalid unit ID)
    const badRes = await fetch(`${baseUrl}/api/admin/ads/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        formats: { appOpen: true },
        interstitialCooldownSeconds: 30,
      }),
    });
    assert.equal(badRes.status, 400);

    // 4. Valid update (testPreviewMode=true, adsEnabled=false) syncs to public endpoint
    const okRes = await fetch(`${baseUrl}/api/admin/ads/config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        adsEnabled: false,
        testPreviewMode: true,
        formats: { banner: true, native: true, interstitial: false },
        placements: { homeBanner: true, newsFeedNative: true },
      }),
    });
    assert.equal(okRes.status, 200);

    const pubRes2 = await fetch(`${baseUrl}/api/ads/config`);
    const pubJson2 = (await pubRes2.json()) as any;
    assert.equal(pubJson2.data.adsEnabled, false);
    assert.equal(pubJson2.data.testPreviewMode, true);
    assert.equal(pubJson2.data.placements.homeBanner, true);
    assert.equal(pubJson2.data.placements.newsFeedNative, true);
  });
});
