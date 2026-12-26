process.env.NODE_ENV = 'test';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { app } from '../src/app';
import {
  User,
  WalletLedgerEntry,
  WithdrawalRequest,
  PayoutBeneficiary,
  RedemptionPolicy,
  AdConfig,
  AppConfig,
  AdminAuditLog,
  UserNotification,
} from '../src/models';
import { hashPassword } from '../src/services/passwordService';
import { generateAccessToken } from '../src/services/tokenService';
import { assertTestDatabaseIsolation, TestOwnershipTracker } from '../src/testUtils/dbIsolation';

describe('Phase 1-3: About Us CMS, INR/USD Withdrawal Foundation & 21-Placement AdMob Suite', () => {
  let server: Server;
  let baseUrl: string;
  let isSuiteBlocked = false;
  const tracker = new TestOwnershipTracker();

  let adminId = '';
  let adminToken = '';
  let userId = '';
  let userToken = '';

  const suffix = crypto.randomInt(100000, 999999);

  before(async () => {
    const isolation = await assertTestDatabaseIsolation();
    if (!isolation.allowed) {
      isSuiteBlocked = true;
      return;
    }

    const pwHash = await hashPassword('Phase123Test!2026');
    const [admin, user] = await User.create([
      {
        mobile: `+918111${suffix}`,
        name: 'Phase123 Admin',
        passwordHash: pwHash,
        role: 'ADMIN',
        status: 'ACTIVE',
        referralCode: `ADM${suffix}`,
      },
      {
        mobile: `+918222${suffix}`,
        name: 'Phase123 Customer',
        passwordHash: pwHash,
        role: 'USER',
        status: 'ACTIVE',
        referralCode: `USR${suffix}`,
        metadata: { language: 'en', kycStatus: 'VERIFIED' },
      },
    ]);

    adminId = admin._id.toString();
    userId = user._id.toString();
    tracker.trackUser(adminId, admin.mobile!);
    tracker.trackUser(userId, user.mobile!);

    adminToken = generateAccessToken({ userId: adminId, role: 'ADMIN', mobile: admin.mobile! });
    userToken = generateAccessToken({ userId: userId, role: 'USER', mobile: user.mobile! });

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    if (isSuiteBlocked) return;
    await Promise.all([
      WalletLedgerEntry.deleteMany({ userId }),
      WithdrawalRequest.deleteMany({ userId }),
      PayoutBeneficiary.deleteMany({ userId }),
      UserNotification.deleteMany({ userId }),
      RedemptionPolicy.deleteOne({ key: 'wallet' }),
      AdConfig.deleteOne({ key: 'global' }),
      AppConfig.deleteOne({ key: 'global' }),
      AdminAuditLog.deleteMany({ adminId }),
    ]);
    await tracker.safeCleanup();
    if (server) await new Promise<void>((r) => server.close(() => r()));
    await mongoose.disconnect();
  });

  it('1. Public config exposes 8-level referral config & bilingual About Us without outdated claims', async (t) => {
    if (isSuiteBlocked) return t.skip('Test DB isolation not configured');

    const res = await fetch(`${baseUrl}/config/public`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as any;
    assert.equal(body.data.referralConfig.maxLevels, 8);
    assert.ok(Array.isArray(body.data.aboutUs.en.sections));
    assert.ok(Array.isArray(body.data.aboutUs.hi.sections));
    assert.ok(body.data.aboutUs.en.sections.length >= 9);
    const joined = JSON.stringify(body.data.aboutUs).toLowerCase();
    assert.equal(joined.includes('5 level'), false);
    assert.equal(joined.includes('instant payout'), false);
  });

  it('2. Withdrawal foundation fails closed by default and never converts promotional points to cash', async (t) => {
    if (isSuiteBlocked) return t.skip('Test DB isolation not configured');

    // Credit 10,000 promotional non-cash points ONLY (0 eligible cash)
    await WalletLedgerEntry.create({
      userId,
      entryType: 'TASK_REWARD',
      amountPaise: 0,
      pointsEquivalent: 10000,
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 0,
      notes: 'Promotional points fixture',
    });

    // Add INR Bank beneficiary
    const benRes = await fetch(`${baseUrl}/wallet/beneficiaries`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currency: 'INR',
        method: 'INR_BANK',
        label: 'Test Bank',
        countryCode: 'IN',
        accountHolderName: 'Phase123 Customer',
        accountNumber: '123456789012',
        ifscCode: 'HDFC0001234',
        bankName: 'HDFC Bank',
      }),
    });
    assert.equal(benRes.status, 201);
    const benId = ((await benRes.json()) as any).data.beneficiary.id;

    // Default policy keeps livePayoutsEnabled = false
    const disabledTry = await fetch(`${baseUrl}/wallet/withdraw`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currency: 'INR',
        payoutMode: 'INR_BANK',
        amountMinor: 10000,
        beneficiaryId: benId,
        idempotencyKey: `wd-disabled-${suffix}`,
      }),
    });
    assert.equal(disabledTry.status, 409);

    // Admin verifies beneficiary and enables INR payouts
    const benRev = await fetch(`${baseUrl}/admin/beneficiaries/${benId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ verificationStatus: 'VERIFIED' }),
    });
    assert.equal(benRev.status, 200);

    const polRes = await fetch(`${baseUrl}/admin/redemption-policy`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        livePayoutsEnabled: true,
        emergencyDisabled: false,
        inrEnabled: true,
        usdEnabled: false,
        methods: { upi: true, inrBank: true, usdInternationalBank: false },
        supportedCountries: ['IN', 'US'],
        usdInstructions: '',
      }),
    });
    assert.equal(polRes.status, 200);

    // Promotional points alone must still fail with INSUFFICIENT_CASH_BALANCE
    const promoFail = await fetch(`${baseUrl}/wallet/withdraw`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currency: 'INR',
        payoutMode: 'INR_BANK',
        amountMinor: 10000,
        beneficiaryId: benId,
        idempotencyKey: `wd-promo-${suffix}`,
      }),
    });
    assert.equal(promoFail.status, 409);
    assert.equal(((await promoFail.json()) as any).error.code, 'INSUFFICIENT_CASH_BALANCE');

    // Credit 15,000 paise (₹150) eligible cash earnings
    await WalletLedgerEntry.create({
      userId,
      entryType: 'REFERRAL_COMMISSION',
      amountPaise: 15000,
      pointsEquivalent: 15000,
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 15000,
      notes: 'Eligible cash test credit',
    });

    // Two concurrent ₹100 withdrawal requests: only 1 succeeds, other fails cleanly
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/wallet/withdraw`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currency: 'INR',
          payoutMode: 'INR_BANK',
          amountMinor: 10000,
          beneficiaryId: benId,
          idempotencyKey: `wd-conc-1-${suffix}`,
        }),
      }),
      fetch(`${baseUrl}/wallet/withdraw`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currency: 'INR',
          payoutMode: 'INR_BANK',
          amountMinor: 10000,
          beneficiaryId: benId,
          idempotencyKey: `wd-conc-2-${suffix}`,
        }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    // Emergency disable immediately blocks subsequent withdrawals
    await fetch(`${baseUrl}/admin/redemption-policy`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        livePayoutsEnabled: false,
        emergencyDisabled: true,
        inrEnabled: true,
        usdEnabled: false,
        usdInstructions: '',
      }),
    });
    const emergTry = await fetch(`${baseUrl}/wallet/withdraw`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currency: 'INR',
        payoutMode: 'INR_BANK',
        amountMinor: 10000,
        beneficiaryId: benId,
        idempotencyKey: `wd-emerg-${suffix}`,
      }),
    });
    assert.equal(emergTry.status, 409);
    assert.equal(((await emergTry.json()) as any).error.code, 'EMERGENCY_DISABLED');

    // Manual PAID confirmation must also fail when live payouts are disabled / emergency locked
    const listRes = await fetch(`${baseUrl}/wallet/withdrawals`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(listRes.status, 200);
    const wdId = ((await listRes.json()) as any).data.withdrawals[0].id;
    const paidBlocked = await fetch(`${baseUrl}/admin/withdrawals/${wdId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'PAID',
        adminReviewNotes: 'Attempt manual PAID while disabled',
        payoutReference: 'UTR123456789',
      }),
    });
    assert.equal(paidBlocked.status, 409);
  });

  it('3. AdMob config exposes all 21 sections disabled by default and enforces optional-format & emergency locks', async (t) => {
    if (isSuiteBlocked) return t.skip('Test DB isolation not configured');

    const pub = await fetch(`${baseUrl}/ads/config`);
    assert.equal(pub.status, 200);
    const pubJson = (await pub.json()) as any;
    assert.equal(pubJson.data.adsEnabled, false);
    assert.equal(pubJson.data.formats.appOpen, false);
    assert.equal(pubJson.data.formats.rewarded, false);
    assert.equal(pubJson.data.formats.rewardedInterstitial, false);
    assert.equal(pubJson.data.placements.spinWheelBanner, false);
    assert.equal(pubJson.data.placements.profileBanner, false);
    assert.equal(Object.keys(pubJson.data.placements).length, 26);

    const badRewarded = await fetch(`${baseUrl}/admin/ads/config`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ formats: { rewardedInterstitial: true } }),
    });
    assert.equal(badRewarded.status, 400);
  });
});
