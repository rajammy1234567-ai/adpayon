import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  AdvertiserAccount,
  AdvertiserBudgetLedger,
  Campaign,
  Sponsor,
  Task,
  User,
  WalletLedgerEntry,
} from '../src/models';
import {
  generateAdvertiserAccessToken,
  verifyAdvertiserAccessToken,
} from '../src/middleware/advertiserAuth';
import { verifyAccessToken } from '../src/services/tokenService';
import {
  BudgetOperationError,
  commitTaskSpend,
  creditAdvertiserBudget,
  releaseCampaignBudget,
  reserveCampaignBudget,
} from '../src/services/advertiser/budgetService';
import { createWithPublicIdRetry, generateSponsorId, generateTaskId } from '../src/utils/publicIds';

const TEST_URI =
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27027/adpayon_test?replicaSet=rs0&directConnection=true';

describe('Phase 2D — Advertiser Portal, Sponsor Identity & Atomic Budget Management', () => {
  let adminId: Types.ObjectId;

  before(async () => {
    assert.ok(
      TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'),
      'Safety guard: Phase 2D tests must run exclusively against local adpayon_test!'
    );
    await mongoose.connect(TEST_URI);
    await Promise.all([
      AdvertiserAccount.createIndexes(),
      AdvertiserBudgetLedger.createIndexes(),
      Sponsor.createIndexes(),
      Campaign.createIndexes(),
      Task.createIndexes(),
      WalletLedgerEntry.createIndexes(),
    ]);
    const admin = await User.create({
      mobile: '+919999770001',
      name: 'P2D Test Admin',
      passwordHash: 'argon2id$test$hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: 'P2DADM01',
    });
    adminId = admin._id;
  });

  after(async () => {
    await User.deleteMany({ mobile: /^\+91999977/ });
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      AdvertiserAccount.deleteMany({}),
      AdvertiserBudgetLedger.deleteMany({}),
      Task.deleteMany({ title: /^P2D / }),
      Campaign.deleteMany({ name: /^P2D / }),
      Sponsor.deleteMany({ displayName: /^P2D / }),
      WalletLedgerEntry.deleteMany({ idempotencyKey: /^p2d-/ }),
    ]);
  });

  async function createApprovedAdvertiser(label: string, mobile: string) {
    const { result: sponsor } = await createWithPublicIdRetry(async () =>
      Sponsor.create({
        sponsorId: generateSponsorId(),
        displayName: `P2D ${label}`,
        status: 'ACTIVE',
        createdBy: adminId,
      })
    );
    const adv = await AdvertiserAccount.create({
      businessName: `P2D ${label}`,
      contactPerson: `Owner ${label}`,
      mobile,
      passwordHash: 'argon2id$test$hash',
      status: 'ACTIVE',
      sponsorRef: sponsor._id,
      sponsorId: sponsor.sponsorId,
      budgetBalancePaise: 0,
      reservedBudgetPaise: 0,
      spentBudgetPaise: 0,
      approvedAt: new Date(),
      approvedBy: adminId,
    });
    return { adv, sponsor };
  }

  it('1. Strict JWT issuer isolation between Advertiser and Customer/Admin tokens', () => {
    const advToken = generateAdvertiserAccessToken({
      advertiserId: new Types.ObjectId().toString(),
      role: 'ADVERTISER',
      mobile: '+919999770010',
    });
    const decodedAdv = verifyAdvertiserAccessToken(advToken);
    assert.ok(decodedAdv);
    assert.equal(decodedAdv?.role, 'ADVERTISER');
    // Must NEVER verify as a customer/admin access token
    assert.equal(verifyAccessToken(advToken), null);
  });

  it('2. Advertiser isolation: canonical Sponsor ID uniqueness and campaign/task scoping', async () => {
    const { adv: advA, sponsor: spnA } = await createApprovedAdvertiser('Alpha', '+919999770011');
    const { adv: advB } = await createApprovedAdvertiser('Beta', '+919999770012');

    // Attempt to link Alpha's Sponsor to Beta must fail unique index
    await assert.rejects(
      () =>
        AdvertiserAccount.create({
          businessName: 'P2D Hijacker',
          contactPerson: 'Bad Actor',
          mobile: '+919999770013',
          passwordHash: 'hash',
          status: 'ACTIVE',
          sponsorRef: spnA._id,
          sponsorId: spnA.sponsorId,
        }),
      (err: any) => err?.code === 11000
    );

    const campA = await Campaign.create({
      sponsorRef: advA.sponsorRef,
      sponsorId: advA.sponsorId,
      name: 'P2D Alpha Campaign',
      advertiserName: advA.businessName,
      status: 'DRAFT',
      isSandbox: false,
      advertiserBudgetPaise: 50000,
      spentBudgetPaise: 0,
      authorizedAgreementRef: `ADV-${advA.sponsorId}`,
      webhookSecret: 'secret_alpha_1234567890',
      createdBy: advA._id,
    });

    await createWithPublicIdRetry(async () =>
      Task.create({
        taskCode: generateTaskId(),
        campaignId: campA._id,
        title: 'P2D Alpha Task',
        description: 'Alpha exclusive task',
        category: 'MANUAL_VERIFY',
        verificationMethod: 'MANUAL_REVIEW',
        rewardPoints: 50,
        status: 'DRAFT',
        totalCap: 100,
        completionsCount: 0,
        dailyCapPerUser: 1,
        dwellTimeSeconds: 10,
        createdBy: advA._id,
      })
    );

    // Advertiser B query MUST return 0 campaigns belonging to Alpha
    const bCampaigns = await Campaign.find({ sponsorRef: advB.sponsorRef }).lean();
    assert.equal(bCampaigns.length, 0);
  });

  it('3. Idempotent synthetic funding prevents duplicate credits', async () => {
    const { adv } = await createApprovedAdvertiser('FundingCo', '+919999770020');

    const r1 = await creditAdvertiserBudget({
      advertiserId: adv._id,
      amountPaise: 100_000, // ₹1,000.00
      entryType: 'SYNTHETIC_FUNDING',
      idempotencyKey: 'p2d-fund-001',
      reason: 'Initial synthetic UAT funding',
      actorId: adminId,
    });
    const r2 = await creditAdvertiserBudget({
      advertiserId: adv._id,
      amountPaise: 100_000,
      entryType: 'SYNTHETIC_FUNDING',
      idempotencyKey: 'p2d-fund-001',
      reason: 'Retry same key',
      actorId: adminId,
    });

    assert.equal(r1.duplicate, false);
    assert.equal(r2.duplicate, true);
    const fresh = await AdvertiserAccount.findById(adv._id).lean();
    assert.equal(fresh?.budgetBalancePaise, 100_000);
    assert.equal(await AdvertiserBudgetLedger.countDocuments({ advertiserId: adv._id }), 1);
  });

  it('4. Concurrent budget reservation race never overspends or goes negative', async () => {
    const { adv } = await createApprovedAdvertiser('RaceCo', '+919999770030');
    await creditAdvertiserBudget({
      advertiserId: adv._id,
      amountPaise: 100_000, // ₹1,000.00
      entryType: 'SYNTHETIC_FUNDING',
      idempotencyKey: 'p2d-race-fund',
      reason: 'Seed for concurrent race',
      actorId: adminId,
    });

    const camp1 = new Types.ObjectId();
    const camp2 = new Types.ObjectId();

    const outcomes = await Promise.allSettled([
      reserveCampaignBudget({
        advertiserId: adv._id,
        campaignId: camp1,
        amountPaise: 80_000, // ₹800.00
        idempotencyKey: 'p2d-reserve-c1',
        reason: 'Reserve C1',
        actorId: adminId,
        actorRole: 'ADMIN',
      }),
      reserveCampaignBudget({
        advertiserId: adv._id,
        campaignId: camp2,
        amountPaise: 80_000, // ₹800.00
        idempotencyKey: 'p2d-reserve-c2',
        reason: 'Reserve C2',
        actorId: adminId,
        actorRole: 'ADMIN',
      }),
    ]);

    const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
    const rejected = outcomes.filter((o) => o.status === 'rejected') as PromiseRejectedResult[];

    assert.equal(fulfilled.length, 1, 'Exactly one ₹800 reservation must succeed from ₹1,000 balance');
    assert.equal(rejected.length, 1);
    assert.ok(rejected[0].reason instanceof BudgetOperationError);
    assert.equal(rejected[0].reason.code, 'INSUFFICIENT_ADVERTISER_BUDGET');

    const fresh = await AdvertiserAccount.findById(adv._id).lean();
    assert.equal(fresh?.budgetBalancePaise, 20_000);
    assert.equal(fresh?.reservedBudgetPaise, 80_000);
    assert.equal(fresh?.spentBudgetPaise, 0);
  });

  it('5. Full reserve -> commit spend (idempotent) -> release -> exact ledger reconciliation', async () => {
    const { adv } = await createApprovedAdvertiser('ReconCo', '+919999770040');
    await creditAdvertiserBudget({
      advertiserId: adv._id,
      amountPaise: 50_000,
      entryType: 'SYNTHETIC_FUNDING',
      idempotencyKey: 'p2d-recon-fund',
      reason: 'Seed',
      actorId: adminId,
    });

    const campId = new Types.ObjectId();
    const taskId = new Types.ObjectId();
    const compId = new Types.ObjectId();

    await reserveCampaignBudget({
      advertiserId: adv._id,
      campaignId: campId,
      amountPaise: 30_000,
      idempotencyKey: 'p2d-recon-res',
      reason: 'Reserve',
      actorId: adminId,
      actorRole: 'ADMIN',
    });

    // Double commit with same completion key commits only once
    await commitTaskSpend({
      advertiserId: adv._id,
      campaignId: campId,
      taskId,
      taskCompletionId: compId,
      amountPaise: 10_000,
      idempotencyKey: `p2d-commit-${compId}`,
      reason: 'Task spend',
      actorId: adminId,
    });
    const dupCommit = await commitTaskSpend({
      advertiserId: adv._id,
      campaignId: campId,
      taskId,
      taskCompletionId: compId,
      amountPaise: 10_000,
      idempotencyKey: `p2d-commit-${compId}`,
      reason: 'Duplicate retry',
      actorId: adminId,
    });
    assert.equal(dupCommit.duplicate, true);

    // Release remaining reserved (20,000)
    await releaseCampaignBudget({
      advertiserId: adv._id,
      campaignId: campId,
      amountPaise: 20_000,
      idempotencyKey: 'p2d-recon-rel',
      reason: 'Release unused',
      actorId: adminId,
      actorRole: 'ADMIN',
    });

    const fresh = await AdvertiserAccount.findById(adv._id).lean();
    assert.equal(fresh?.budgetBalancePaise, 40_000);
    assert.equal(fresh?.reservedBudgetPaise, 0);
    assert.equal(fresh?.spentBudgetPaise, 10_000);
    // Conservation invariant: available + reserved + spent === total funded (50,000)
    assert.equal(
      (fresh?.budgetBalancePaise || 0) + (fresh?.reservedBudgetPaise || 0) + (fresh?.spentBudgetPaise || 0),
      50_000
    );
  });

  it('6. Customer wallet idempotency prevents duplicate rewards under concurrent writes', async () => {
    const cust = await User.create({
      mobile: '+919999770099',
      name: 'P2D Customer',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: 'P2DCST01',
    });

    const key = `p2d-wallet-reward-${new Types.ObjectId()}`;
    const writes = await Promise.allSettled([
      WalletLedgerEntry.create({
        userId: cust._id,
        entryType: 'TASK_REWARD',
        amountPaise: 0,
        pointsEquivalent: 100,
        status: 'CONFIRMED',
        balanceBeforePaise: 0,
        balanceAfterPaise: 0,
        idempotencyKey: key,
        metadata: { rewardPolicy: 'REDEEMABLE_V1', points: 100 },
      }),
      WalletLedgerEntry.create({
        userId: cust._id,
        entryType: 'TASK_REWARD',
        amountPaise: 0,
        pointsEquivalent: 100,
        status: 'CONFIRMED',
        balanceBeforePaise: 0,
        balanceAfterPaise: 0,
        idempotencyKey: key,
        metadata: { rewardPolicy: 'REDEEMABLE_V1', points: 100 },
      }),
    ]);

    assert.equal(writes.filter((w) => w.status === 'fulfilled').length, 1);
    assert.equal(await WalletLedgerEntry.countDocuments({ idempotencyKey: key }), 1);
  });
});
