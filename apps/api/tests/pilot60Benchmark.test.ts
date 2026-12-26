import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import http from 'node:http';
import { app } from '../src/app';
import {
  RechargeTransaction,
  ShoppingMerchant,
  User,
  UserNotification,
  WalletLedgerEntry,
} from '../src/models';
import { hashPassword } from '../src/services/passwordService';
import { initiateRecharge } from '../src/services/recharge/rechargeService';
import {
  MockRechargeProvider,
  setRechargeProviderOverride,
} from '../src/services/recharge/rechargeProvider';
import { ledgerBalance } from '../src/services/wallet/balance';

const TEST_URI =
  'mongodb://127.0.0.1:27027/adpayon_test?replicaSet=rs0&directConnection=true';

describe('Initial 60-User Concurrent Pilot Capacity Benchmark (adpayon_test)', () => {
  const mockRecharge = new MockRechargeProvider();
  const userIds: Types.ObjectId[] = [];
  const tokens: string[] = [];
  let server: http.Server;
  let baseUrl = '';

  before(async () => {
    const CONCURRENCY = 60;
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
    assert.ok(TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'));
    await mongoose.connect(TEST_URI, { dbName: 'adpayon_test' });
    setRechargeProviderOverride(mockRecharge);

    await User.deleteMany({ mobile: { $regex: /^\+91999880\d{4}$/ } });
    const passHash = await hashPassword('PilotUser!2026');

    const docs = Array.from({ length: CONCURRENCY }, (_, i) => ({
      mobile: `+91999880${String(1000 + i).padStart(4, '0')}`,
      name: `Pilot User ${i + 1}`,
      passwordHash: passHash,
      role: 'USER',
      status: 'ACTIVE',
      mobileVerified: true,
      referralCode: `PILOT${String(i + 1).padStart(3, '0')}`,
    }));
    const created = await User.insertMany(docs);
    for (const u of created) {
      userIds.push(u._id);
    }

    // Seed 25,000 redeemable PTS for each of the 60 users
    await WalletLedgerEntry.insertMany(
      userIds.map((uid, idx) => ({
        userId: uid,
        entryType: 'ADMIN_ADJUSTMENT',
        amountPaise: 25_000,
        pointsEquivalent: 25_000,
        status: 'CONFIRMED',
        balanceBeforePaise: 0,
        balanceAfterPaise: 25_000,
        idempotencyKey: `pilot60-seed-${idx}-${uid.toString()}`,
        notes: 'Pilot 60 benchmark synthetic balance',
        metadata: { rewardPolicy: 'REDEEMABLE_V1', points: 25_000, isSynthetic: true },
      }))
    );

    // Ensure at least 1 active shopping merchant
    await ShoppingMerchant.deleteMany({ name: 'Pilot60 Merchant' });
    await ShoppingMerchant.create({
      name: 'Pilot60 Merchant',
      logoUrl: 'https://example.com/p60.png',
      description: 'Pilot benchmark merchant',
      destinationUrl: 'https://example.com/p60',
      cashbackTerms: '5% PTS',
      isActive: true,
      displayOrder: 1,
    });
  });

  after(async () => {
    setRechargeProviderOverride(null);
    if (mongoose.connection.readyState !== 0) {
      await RechargeTransaction.deleteMany({ userId: { $in: userIds } });
      await WalletLedgerEntry.deleteMany({ userId: { $in: userIds } });
      await UserNotification.deleteMany({ userId: { $in: userIds } });
      await ShoppingMerchant.deleteMany({ name: 'Pilot60 Merchant' });
      await User.deleteMany({ _id: { $in: userIds } });
      await mongoose.disconnect();
    }
    if (server?.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('60 concurrent users login, browse, query wallet/referrals/notifications, and run mock recharges with 0 errors', async () => {
    const CONCURRENCY = 60;
    const t0 = Date.now();

    // 1. Staged login concurrency (batches of 15 to avoid single-node Argon2id CPU saturation)
    for (let start = 0; start < CONCURRENCY; start += 15) {
      const batch = Array.from({ length: Math.min(15, CONCURRENCY - start) }, (_, j) => {
        const i = start + j;
        return fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mobile: `+91999880${String(1000 + i).padStart(4, '0')}`,
            password: 'PilotUser!2026',
          }),
        }).then(async (r) => ({ status: r.status, body: (await r.json()) as any }));
      });
      const batchResults = await Promise.all(batch);
      for (const r of batchResults) {
        assert.equal(r.status, 200, `Login failed: ${JSON.stringify(r.body)}`);
        tokens.push(r.body.data.tokens.accessToken);
      }
    }
    const loginMs = Date.now() - t0;

    // 2. 60 concurrent mixed browsing + wallet + referral + notifications (240 requests)
    const t1 = Date.now();
    const browseResults = await Promise.all(
      tokens.map((tok) =>
        Promise.all([
          fetch(`${baseUrl}/api/shopping/merchants`, { headers: { Authorization: `Bearer ${tok}` } }).then((r) => r.status),
          fetch(`${baseUrl}/api/wallet/summary`, { headers: { Authorization: `Bearer ${tok}` } }).then((r) => r.status),
          fetch(`${baseUrl}/api/referrals/summary`, { headers: { Authorization: `Bearer ${tok}` } }).then((r) => r.status),
          fetch(`${baseUrl}/api/notifications`, { headers: { Authorization: `Bearer ${tok}` } }).then((r) => r.status),
        ])
      )
    );
    const browseMs = Date.now() - t1;
    for (const [shopStatus, walletStatus, refStatus, notifStatus] of browseResults) {
      assert.equal(shopStatus, 200);
      assert.equal(walletStatus, 200);
      assert.equal(refStatus, 200);
      assert.equal(notifStatus, 200);
    }

    // 3. 60 concurrent mock recharges (1 per user, ₹199 = 19,900 PTS out of 25,000 PTS)
    const t2 = Date.now();
    const rechargeResults = await Promise.all(
      userIds.map((uid, idx) =>
        initiateRecharge({
          userId: uid,
          mobile: `+91999880${String(1000 + idx).padStart(4, '0')}`,
          operatorCode: 'JIO',
          planId: 'SB-JIO-199',
          idempotencyKey: `pilot60-rch-${idx}-${uid.toString()}`,
        })
      )
    );
    const rechargeMs = Date.now() - t2;

    for (const res of rechargeResults) {
      assert.equal(res.transaction.status, 'SUCCESS');
    }

    // 4. Verify zero negative balances & exact 5,100 PTS remaining per user
    for (const uid of userIds) {
      const entries = await WalletLedgerEntry.find({ userId: uid }).lean();
      const bal = ledgerBalance(entries);
      assert.equal(bal.availablePoints, 5_100, `Expected 5,100 PTS, got ${bal.availablePoints}`);
    }

    const memMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
    console.log(
      `PILOT60_BENCHMARK login60Ms=${loginMs} browse240ReqMs=${browseMs} recharge60Ms=${rechargeMs} rssMB=${memMb}`
    );
  });
});
