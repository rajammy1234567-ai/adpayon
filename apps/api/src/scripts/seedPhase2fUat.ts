import mongoose from 'mongoose';
import {
  AdvertiserAccount,
  AdvertiserBudgetLedger,
  Campaign,
  NotificationCampaign,
  RechargeTransaction,
  Sponsor,
  Task,
  User,
  UserNotification,
  WalletLedgerEntry,
} from '../models';
import { hashPassword } from '../services/passwordService';
import { createWithPublicIdRetry, generateSponsorId, generateTaskId } from '../utils/publicIds';
import { creditAdvertiserBudget, reserveCampaignBudget } from '../services/advertiser/budgetService';

const SANDBOX_URI =
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27027/adpayon_sandbox?replicaSet=rs0&directConnection=true';
const TARGET_DB = 'adpayon_sandbox';

/**
 * Strictly additive, idempotent Phase 2F manual UAT seed for adpayon_sandbox.
 * NEVER deletes or resets existing records.
 */
async function run() {
  if (!SANDBOX_URI.includes('127.0.0.1:27027') || !SANDBOX_URI.includes(TARGET_DB)) {
    throw new Error(`FAIL-CLOSED: Refusing non-sandbox URI: ${SANDBOX_URI}`);
  }
  await mongoose.connect(SANDBOX_URI, { dbName: TARGET_DB });
  if (mongoose.connection.db?.databaseName !== TARGET_DB) {
    throw new Error(`FAIL-CLOSED: Connected to ${mongoose.connection.db?.databaseName}`);
  }

  const admin = await User.findOne({ mobile: '+919000000001' });
  const customer = await User.findOne({ referralCode: 'UATROOT1' });
  if (!admin || !customer) {
    throw new Error('Existing UAT Super Admin (+919000000001) or UATROOT1 customer not found.');
  }

  const advPassHash = await hashPassword('UatAdv!2026');

  // 1. Advertiser A (ACTIVE, ₹5,000 synthetic budget)
  let advA = await AdvertiserAccount.findOne({ mobile: '+919000000101' });
  if (!advA) {
    const { result: spnA } = await createWithPublicIdRetry(async () =>
      Sponsor.create({
        sponsorId: generateSponsorId(),
        displayName: 'Alpha Brand (UAT)',
        status: 'ACTIVE',
        createdBy: admin._id,
      })
    );
    advA = await AdvertiserAccount.create({
      businessName: 'Alpha Brand (UAT)',
      contactPerson: 'Rohit Mehta',
      mobile: '+919000000101',
      email: 'alpha.uat@adpayon.test',
      passwordHash: advPassHash,
      website: 'https://example.com',
      status: 'ACTIVE',
      sponsorRef: spnA._id,
      sponsorId: spnA.sponsorId,
      approvedAt: new Date(),
      approvedBy: admin._id,
    });
    await creditAdvertiserBudget({
      advertiserId: advA._id,
      amountPaise: 500_000, // ₹5,000.00
      entryType: 'SYNTHETIC_FUNDING',
      idempotencyKey: 'uat-seed-fund-alpha-5000',
      reason: 'Synthetic UAT initial funding (no real money)',
      actorId: admin._id,
    });
  }

  // Advertiser A approved campaign + published task + draft campaign
  let campA = await Campaign.findOne({ name: 'Alpha UAT Active Campaign', sponsorRef: advA.sponsorRef });
  if (!campA) {
    campA = await Campaign.create({
      sponsorRef: advA.sponsorRef!,
      sponsorId: advA.sponsorId!,
      name: 'Alpha UAT Active Campaign',
      advertiserName: advA.businessName,
      description: 'Approved synthetic campaign for owner UAT.',
      status: 'ACTIVE',
      isSandbox: true,
      advertiserBudgetPaise: 100_000, // ₹1,000.00 reserved
      spentBudgetPaise: 0,
      authorizedAgreementRef: `UAT-${advA.sponsorId}`,
      webhookSecret: 'uat_alpha_webhook_secret_32chars_ok',
      createdBy: advA._id,
    });
    await reserveCampaignBudget({
      advertiserId: advA._id,
      campaignId: campA._id,
      amountPaise: 100_000,
      idempotencyKey: 'uat-seed-reserve-alpha-camp1',
      reason: 'Synthetic UAT campaign budget reservation',
      actorId: admin._id,
      actorRole: 'ADMIN',
    });
    await createWithPublicIdRetry(async () =>
      Task.create({
        taskCode: generateTaskId(),
        campaignId: campA!._id,
        title: 'Alpha UAT Watch Task',
        description: 'Synthetic published advertiser task for owner UAT.',
        category: 'MANUAL_VERIFY',
        verificationMethod: 'MANUAL_REVIEW',
        rewardPoints: 50,
        status: 'PUBLISHED',
        totalCap: 100,
        completionsCount: 0,
        dailyCapPerUser: 1,
        dwellTimeSeconds: 10,
        createdBy: advA!._id,
      })
    );
  }

  // 2. Advertiser B (ACTIVE, ₹2,000 synthetic budget)
  let advB = await AdvertiserAccount.findOne({ mobile: '+919000000102' });
  if (!advB) {
    const { result: spnB } = await createWithPublicIdRetry(async () =>
      Sponsor.create({
        sponsorId: generateSponsorId(),
        displayName: 'Beta Retail (UAT)',
        status: 'ACTIVE',
        createdBy: admin._id,
      })
    );
    advB = await AdvertiserAccount.create({
      businessName: 'Beta Retail (UAT)',
      contactPerson: 'Neha Singh',
      mobile: '+919000000102',
      email: 'beta.uat@adpayon.test',
      passwordHash: advPassHash,
      status: 'ACTIVE',
      sponsorRef: spnB._id,
      sponsorId: spnB.sponsorId,
      approvedAt: new Date(),
      approvedBy: admin._id,
    });
    await creditAdvertiserBudget({
      advertiserId: advB._id,
      amountPaise: 200_000, // ₹2,000.00
      entryType: 'SYNTHETIC_FUNDING',
      idempotencyKey: 'uat-seed-fund-beta-2000',
      reason: 'Synthetic UAT initial funding (no real money)',
      actorId: admin._id,
    });
  }

  // 3. Pending Advertiser (for approval workflow UAT)
  const pendingExists = await AdvertiserAccount.findOne({ mobile: '+919000000103' });
  if (!pendingExists) {
    await AdvertiserAccount.create({
      businessName: 'Gamma Pending Ads (UAT)',
      contactPerson: 'Vikram Patel',
      mobile: '+919000000103',
      email: 'gamma.uat@adpayon.test',
      passwordHash: advPassHash,
      status: 'PENDING_APPROVAL',
    });
  }

  // 4. Seed synthetic redeemable points for UATROOT1 (if not already seeded)
  const uatSeedKey = 'uat-seed-wallet-uatroot1-100000';
  const existingWalletSeed = await WalletLedgerEntry.findOne({ idempotencyKey: uatSeedKey });
  if (!existingWalletSeed) {
    await WalletLedgerEntry.create({
      userId: customer._id,
      entryType: 'ADMIN_ADJUSTMENT',
      amountPaise: 100_000,
      pointsEquivalent: 100_000, // ₹1,000.00 redeemable in sandbox mock mode
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 100_000,
      idempotencyKey: uatSeedKey,
      notes: 'Synthetic UAT redeemable balance (no real money)',
      metadata: { rewardPolicy: 'REDEEMABLE_V1', points: 100_000, isSynthetic: true },
    });
  }

  // 5. Seed 3 sample notifications for UATROOT1
  const campKey = 'uat-seed-notif-welcome';
  let notifCamp = await NotificationCampaign.findOne({ dedupeKey: campKey });
  if (!notifCamp) {
    notifCamp = await NotificationCampaign.create({
      title: 'Welcome to ADPAYON Phase 2 UAT',
      body: 'Your notification center, referral network, and sandbox recharge portal are ready for testing.',
      type: 'ADMIN_ANNOUNCEMENT',
      status: 'COMPLETED',
      dedupeKey: campKey,
      audienceType: 'SINGLE_USER',
      audienceFilter: { userIds: [customer._id] },
      deepLink: { screen: 'Notifications' },
      environment: 'sandbox',
      scheduledFor: new Date(),
      completedAt: new Date(),
      metrics: { audienceCount: 1, inAppCreated: 1, pushAttempted: 0, pushAccepted: 0, pushFailed: 0, invalidTokensCleaned: 0 },
    });
    await UserNotification.updateOne(
      { userId: customer._id, dedupeKey: campKey },
      {
        $setOnInsert: {
          userId: customer._id,
          campaignId: notifCamp._id,
          dedupeKey: campKey,
          title: notifCamp.title,
          body: notifCamp.body,
          type: 'ADMIN_ANNOUNCEMENT',
          deepLink: { screen: 'Notifications' },
          pushStatus: 'SKIPPED_DISABLED',
        },
      },
      { upsert: true }
    );
  }

  // 6. Seed 3 mock recharge transactions (SUCCESS, PENDING, REFUNDED) with consistent ledger entries
  const policySnapshot = { policyKey: 'wallet', policyVersion: 1, pointsPerRupee: 100 };
  if (!(await RechargeTransaction.findOne({ idempotencyKey: 'uat-seed-rch-success' }))) {
    const rchOk = await RechargeTransaction.create({
      userId: customer._id,
      mobile: '+919000000010',
      operatorCode: 'JIO',
      planId: 'SB-JIO-199',
      planTitle: '1.5 GB/day • 28 Days (Sandbox)',
      amountPaise: 19_900,
      pointsRequired: 19_900,
      policySnapshot,
      idempotencyKey: 'uat-seed-rch-success',
      providerName: 'mock',
      providerRef: 'MOCK-UAT-OK1',
      status: 'SUCCESS',
      isSynthetic: true,
      attempts: 1,
      settledAt: new Date(),
    });
    await WalletLedgerEntry.create({
      userId: customer._id,
      entryType: 'WITHDRAWAL_PAID',
      amountPaise: -19_900,
      pointsEquivalent: -19_900,
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 0,
      referenceEntity: 'RechargeTransaction',
      referenceId: rchOk._id,
      idempotencyKey: `rch-settle:${rchOk.rechargeCode}`,
      notes: `Sandbox mock recharge ${rchOk.rechargeCode} settled`,
      metadata: { isSynthetic: true, points: 19_900 },
    });
  }

  if (!(await RechargeTransaction.findOne({ idempotencyKey: 'uat-seed-rch-pending' }))) {
    const rchPend = await RechargeTransaction.create({
      userId: customer._id,
      mobile: '+919000000010',
      operatorCode: 'AIRTEL',
      planId: 'SB-AIRTEL-199',
      planTitle: '2 GB Total • 28 Days (Sandbox)',
      amountPaise: 19_900,
      pointsRequired: 19_900,
      policySnapshot,
      idempotencyKey: 'uat-seed-rch-pending',
      providerName: 'mock',
      providerRef: 'MOCK-UAT-PEND',
      status: 'PENDING',
      isSynthetic: true,
      attempts: 1,
      submittedAt: new Date(),
    });
    await WalletLedgerEntry.create({
      userId: customer._id,
      entryType: 'WITHDRAWAL_HOLD',
      amountPaise: -19_900,
      pointsEquivalent: -19_900,
      status: 'PENDING',
      balanceBeforePaise: 0,
      balanceAfterPaise: 0,
      referenceEntity: 'RechargeTransaction',
      referenceId: rchPend._id,
      idempotencyKey: `rch-reserve:${rchPend.rechargeCode}`,
      notes: `Sandbox mock recharge ${rchPend.rechargeCode} held`,
      metadata: { isSynthetic: true, points: 19_900 },
    });
  }

  if (!(await RechargeTransaction.findOne({ idempotencyKey: 'uat-seed-rch-refunded' }))) {
    const rchRef = await RechargeTransaction.create({
      userId: customer._id,
      mobile: '+919000000010',
      operatorCode: 'VI',
      planId: 'SB-VI-199',
      planTitle: '2 GB Total • 28 Days (Sandbox)',
      amountPaise: 19_900,
      pointsRequired: 19_900,
      policySnapshot,
      idempotencyKey: 'uat-seed-rch-refunded',
      providerName: 'mock',
      providerRef: 'MOCK-UAT-FAIL',
      status: 'REFUNDED',
      failureReason: 'Simulated operator rejection (Sandbox)',
      isSynthetic: true,
      attempts: 1,
      refundedAt: new Date(),
    });
    await WalletLedgerEntry.create({
      userId: customer._id,
      entryType: 'WITHDRAWAL_REVERSED',
      amountPaise: 0,
      pointsEquivalent: 19_900,
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 0,
      referenceEntity: 'RechargeTransaction',
      referenceId: rchRef._id,
      idempotencyKey: `rch-refund:${rchRef.rechargeCode}`,
      notes: `Sandbox mock recharge ${rchRef.rechargeCode} refunded`,
      metadata: { isSynthetic: true, points: 19_900 },
    });
  }

  console.log(
    JSON.stringify({
      status: 'UAT_SEED_COMPLETE',
      db: TARGET_DB,
      advertisers: await AdvertiserAccount.countDocuments({}),
      advertiserLedger: await AdvertiserBudgetLedger.countDocuments({}),
      recharges: await RechargeTransaction.countDocuments({}),
      notifications: await UserNotification.countDocuments({ userId: customer._id }),
      alphaSponsorId: advA.sponsorId,
      betaSponsorId: advB.sponsorId,
    })
  );
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
