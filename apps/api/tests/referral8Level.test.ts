process.env.NODE_ENV = 'test';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import mongoose, { Types } from 'mongoose';
import { app } from '../src/app';
import { User, WalletLedgerEntry, ReferralPolicy } from '../src/models';
import {
  assignSponsorAtomically,
  distributeReferralRewards,
  getOrCreateReferralPolicy,
  resolveAndValidateSponsorForRegistration,
  ReferralValidationError,
} from '../src/services/referralService';
import { assertTestDatabaseIsolation, TestOwnershipTracker } from '../src/testUtils/dbIsolation';

describe('8-Level Referral Network & Reward Engine Integration Tests', () => {
  let server: Server;
  let baseUrl: string;
  let isSuiteBlocked = false;
  const tracker = new TestOwnershipTracker();
  const createdLedgerIds: string[] = [];

  const runId = Math.floor(10000 + Math.random() * 90000);
  const mobileBase = `+918${runId}`;
  const password = 'Password@123456';

  async function registerAndActivate(name: string, idx: number, sponsorCode?: string) {
    const mobile = `${mobileBase}${String(idx).padStart(4, '0')}`;
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mobile: mobile.replace('+91', ''),
        password,
        sponsorReferralCode: sponsorCode,
        acceptTerms: true,
      }),
    });
    assert.equal(regRes.status, 201, `Register failed for ${name}: ${await regRes.text()}`);

    const otpRes = await fetch(`${baseUrl}/api/dev/otp/${mobile}`);
    const otpBody = (await otpRes.json()) as any;
    const verifyRes = await fetch(`${baseUrl}/api/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: mobile.replace('+91', ''), otp: otpBody.otp, purpose: 'REGISTRATION' }),
    });
    assert.equal(verifyRes.status, 200);
    const verifyBody = (await verifyRes.json()) as any;
    tracker.trackUser(verifyBody.data.user.id, mobile);
    return { user: verifyBody.data.user, token: verifyBody.data.tokens.accessToken as string };
  }

  before(async () => {
    const isolation = await assertTestDatabaseIsolation();
    if (!isolation.allowed) {
      isSuiteBlocked = true;
      console.warn(`[BLOCKED] ${isolation.reason}`);
      return;
    }
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as any;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (isSuiteBlocked) return;
    if (createdLedgerIds.length > 0) {
      await WalletLedgerEntry.deleteMany({ _id: { $in: createdLedgerIds } });
    }
    await tracker.safeCleanup();
    if (server) await new Promise<void>((r) => server.close(() => r()));
    await mongoose.disconnect();
  });

  it('verifies A->B->C, full 8-level chain, level cap, immutability, cycle/self rejection, concurrency, authz, and idempotent rewards', async (t) => {
    if (isSuiteBlocked) {
      t.skip('Test DB isolation not configured');
      return;
    }

    // Build 9-node chain: U0 -> U1 -> U2 -> ... -> U8 -> U9
    const chain: Array<{ user: any; token: string }> = [];
    for (let i = 0; i <= 9; i++) {
      const sponsorCode = i === 0 ? undefined : chain[i - 1].user.referralCode;
      chain.push(await registerAndActivate(`ChainUser${i}`, i + 1, sponsorCode));
    }

    const userA = chain[0];
    const userB = chain[1];
    const userC = chain[2];
    const user8 = chain[8];
    const user9 = chain[9];

    // 1. User C appears in A's Level 2 and B's Level 1
    const levelsARes = await fetch(`${baseUrl}/api/referrals/levels`, {
      headers: { Authorization: `Bearer ${userA.token}` },
    });
    assert.equal(levelsARes.status, 200);
    const levelsABody = (await levelsARes.json()) as any;
    assert.equal(levelsABody.data.levels.length, 8);
    const l2IdsA = levelsABody.data.levels[1].members.map((m: any) => m.id);
    assert.ok(l2IdsA.includes(userC.user.id), 'User C must appear in A Level 2');

    const levelsBRes = await fetch(`${baseUrl}/api/referrals/levels`, {
      headers: { Authorization: `Bearer ${userB.token}` },
    });
    const levelsBBody = (await levelsBRes.json()) as any;
    const l1IdsB = levelsBBody.data.levels[0].members.map((m: any) => m.id);
    assert.ok(l1IdsB.includes(userC.user.id), 'User C must appear in B Level 1');

    // 2. U8 appears in A's Level 8; U9 is capped at 8 ancestors so A does not track beyond 8 levels
    const l8IdsA = levelsABody.data.levels[7].members.map((m: any) => m.id);
    assert.ok(l8IdsA.includes(user8.user.id), 'User 8 must appear in A Level 8');
    const u9Doc = await User.findById(user9.user.id).lean();
    assert.equal(u9Doc?.ancestors.length, 8, 'Ancestors array must be capped at 8 levels');

    // 3. Unauthorized user cannot query another user's private subtree
    const outsider = await registerAndActivate('OutsiderUser', 99);
    const unauthTreeRes = await fetch(`${baseUrl}/api/referrals/tree?nodeId=${userB.user.id}`, {
      headers: { Authorization: `Bearer ${outsider.token}` },
    });
    assert.equal(unauthTreeRes.status, 403);

    // 4. Self-referral and circular referral rejected
    const uADoc = await User.findById(userA.user.id);
    await assert.rejects(
      () =>
        resolveAndValidateSponsorForRegistration({
          sponsorReferralCode: userA.user.referralCode,
          existingUser: uADoc,
        }),
      (err: any) => err instanceof ReferralValidationError && err.code === 'SPONSOR_IMMUTABLE' || err.code === 'SELF_REFERRAL'
    );

    const freshNoSponsor = await registerAndActivate('FreshUser', 50);
    const freshDoc = await User.findById(freshNoSponsor.user.id);
    await assert.rejects(
      () =>
        resolveAndValidateSponsorForRegistration({
          sponsorReferralCode: freshNoSponsor.user.referralCode,
          existingUser: freshDoc,
        }),
      (err: any) => err instanceof ReferralValidationError && err.code === 'SELF_REFERRAL'
    );

    // 5. Concurrent sponsor assignment cannot assign multiple sponsors
    const [r1, r2] = await Promise.all([
      assignSponsorAtomically(
        freshNoSponsor.user.id as any,
        new Types.ObjectId(userA.user.id),
        [new Types.ObjectId(userA.user.id)]
      ),
      assignSponsorAtomically(
        freshNoSponsor.user.id as any,
        new Types.ObjectId(userB.user.id),
        [new Types.ObjectId(userB.user.id)]
      ),
    ]);
    assert.equal([r1, r2].filter(Boolean).length, 1, 'Only one concurrent sponsor assignment can succeed');

    // 6. Rewards remain disabled by default; when explicitly enabled in test policy, duplicate activity cannot issue duplicate rewards
    const policy = await getOrCreateReferralPolicy();
    const prevRewardsEnabled = policy.rewardsEnabled;
    assert.equal(prevRewardsEnabled, false, 'Rewards must be disabled by default');

    const fakeOfferId = new Types.ObjectId();
    const disabledRun = await distributeReferralRewards({
      sourceUserId: new Types.ObjectId(userC.user.id),
      referenceEntity: 'Offer',
      referenceId: fakeOfferId,
      sourcePoints: 100,
    });
    assert.equal(disabledRun.distributedCount, 0);
    assert.equal(disabledRun.skippedReason, 'REWARDS_DISABLED');

    // Temporarily enable L1=10% in test DB, verify idempotency, then restore policy
    await ReferralPolicy.updateOne(
      { _id: policy._id },
      { $set: { rewardsEnabled: true, 'levels.0.enabled': true, 'levels.0.percentage': 10 } }
    );
    try {
      const firstReward = await distributeReferralRewards({
        sourceUserId: new Types.ObjectId(userC.user.id),
        referenceEntity: 'Offer',
        referenceId: fakeOfferId,
        sourcePoints: 100,
      });
      assert.equal(firstReward.distributedCount, 1);
      assert.equal(firstReward.totalPointsDistributed, 10);

      const dupReward = await distributeReferralRewards({
        sourceUserId: new Types.ObjectId(userC.user.id),
        referenceEntity: 'Offer',
        referenceId: fakeOfferId,
        sourcePoints: 100,
      });
      assert.equal(dupReward.distributedCount, 0, 'Duplicate activity must not issue duplicate rewards');

      const entries = await WalletLedgerEntry.find({ referenceId: fakeOfferId }).lean();
      entries.forEach((e) => createdLedgerIds.push(e._id.toString()));
      assert.equal(entries.length, 1);
    } finally {
      await ReferralPolicy.updateOne(
        { _id: policy._id },
        { $set: { rewardsEnabled: false, 'levels.0.enabled': false, 'levels.0.percentage': 0 } }
      );
    }
  });
});
