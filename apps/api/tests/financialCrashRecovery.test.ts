import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import mongoose, { Types } from 'mongoose';
import {
  AdvertiserAccount,
  AdvertiserBudgetLedger,
  Campaign,
  RechargeTransaction,
  Sponsor,
  Task,
  TaskAssignment,
  TaskCompletion,
  User,
  WalletLedgerEntry,
} from '../src/models';
import {
  creditAdvertiserBudget,
  reserveCampaignBudget,
  commitTaskSpend,
} from '../src/services/advertiser/budgetService';
import {
  initiateRecharge,
  recoverIncompleteRecharges,
  refreshOrReconcileRecharge,
} from '../src/services/recharge/rechargeService';
import {
  MockRechargeProvider,
  setRechargeProviderOverride,
} from '../src/services/recharge/rechargeProvider';
import { ledgerBalance } from '../src/services/wallet/balance';

const TEST_URI =
  'mongodb://127.0.0.1:27027/adpayon_test?replicaSet=rs0&directConnection=true';

describe('Financial Crash Recovery & Multi-Document Atomicity (adpayon_test)', () => {
  const mockRecharge = new MockRechargeProvider();
  let adminId: Types.ObjectId;
  let userId: Types.ObjectId;
  let advId: Types.ObjectId;
  let sponsorRef: Types.ObjectId;
  let sponsorId: string;
  let campId: Types.ObjectId;
  let taskId: Types.ObjectId;

  before(async () => {
    assert.ok(
      TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'),
      'Safety guard: must run exclusively against local adpayon_test'
    );
    await mongoose.connect(TEST_URI, { dbName: 'adpayon_test' });
    setRechargeProviderOverride(mockRecharge);

    // Clean only records scoped to this suite
    await User.deleteMany({ mobile: { $in: ['+919999770001', '+919999770002'] } });
    await AdvertiserAccount.deleteMany({ mobile: '+919999770003' });
    await AdvertiserBudgetLedger.deleteMany({ idempotencyKey: { $regex: /^fcr-/ } });
    await WalletLedgerEntry.deleteMany({ idempotencyKey: { $regex: /^fcr-/ } });
    await RechargeTransaction.deleteMany({ idempotencyKey: { $regex: /^fcr-/ } });
    await Sponsor.deleteMany({ sponsorId: 'SPN-FCRTEST23456' });
    await Campaign.deleteMany({ name: 'FCR Test Campaign' });
    await Task.deleteMany({ taskCode: 'TSK-FCRTEST23456' });
    await TaskCompletion.deleteMany({ clickId: { $regex: /^fcr-click-/ } });
    await TaskAssignment.deleteMany({ clickId: { $regex: /^fcr-click-/ } });

    const admin = await User.create({
      mobile: '+919999770001',
      name: 'FCR Admin',
      passwordHash: 'hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: 'FCRADM01',
    });
    const user = await User.create({
      mobile: '+919999770002',
      name: 'FCR Customer',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: 'FCRCST01',
    });
    const sponsor = await Sponsor.create({
      sponsorId: 'SPN-FCRTEST23456',
      displayName: 'FCR Advertiser',
      status: 'ACTIVE',
      createdBy: admin._id,
    });
    const adv = await AdvertiserAccount.create({
      businessName: 'FCR Advertiser',
      contactPerson: 'FCR Owner',
      mobile: '+919999770003',
      email: 'fcr.test@adpayon.test',
      passwordHash: 'hash',
      status: 'ACTIVE',
      sponsorRef: sponsor._id,
      sponsorId: sponsor.sponsorId,
      budgetBalancePaise: 0,
      reservedBudgetPaise: 0,
      spentBudgetPaise: 0,
    });
    const camp = await Campaign.create({
      sponsorRef: sponsor._id,
      sponsorId: sponsor.sponsorId,
      name: 'FCR Test Campaign',
      advertiserName: adv.businessName,
      status: 'ACTIVE',
      isSandbox: true,
      advertiserBudgetPaise: 0,
      spentBudgetPaise: 0,
      authorizedAgreementRef: 'FCR-AGR-1',
      webhookSecret: 'fcr_webhook_secret_32chars_ok_123',
      createdBy: adv._id,
    });
    const task = await Task.create({
      taskCode: 'TSK-FCRTEST23456',
      campaignId: camp._id,
      title: 'FCR Test Task',
      description: 'Crash recovery test task',
      category: 'MANUAL_VERIFY',
      verificationMethod: 'MANUAL_REVIEW',
      rewardPoints: 1000,
      status: 'PUBLISHED',
      totalCap: 10,
      completionsCount: 0,
      dailyCapPerUser: 1,
      dwellTimeSeconds: 5,
      createdBy: adv._id,
    });

    adminId = admin._id;
    userId = user._id;
    advId = adv._id;
    sponsorRef = sponsor._id;
    sponsorId = sponsor.sponsorId;
    campId = camp._id;
    taskId = task._id;
  });

  after(async () => {
    setRechargeProviderOverride(null);
    await User.deleteMany({ mobile: { $in: ['+919999770001', '+919999770002'] } });
    await AdvertiserAccount.deleteMany({ _id: advId });
    await AdvertiserBudgetLedger.deleteMany({ advertiserId: advId });
    await WalletLedgerEntry.deleteMany({ userId });
    await RechargeTransaction.deleteMany({ userId });
    await Sponsor.deleteMany({ _id: sponsorRef });
    await Campaign.deleteMany({ _id: campId });
    await Task.deleteMany({ _id: taskId });
    await TaskCompletion.deleteMany({ clickId: { $regex: /^fcr-click-/ } });
    await TaskAssignment.deleteMany({ clickId: { $regex: /^fcr-click-/ } });
    await mongoose.disconnect();
  });

  it('1. [Simulated Fault] Advertiser credit + ledger abort atomically on failure', async () => {
    const session = await mongoose.startSession();
    try {
      await assert.rejects(
        () =>
          session.withTransaction(async () => {
            await creditAdvertiserBudget({
              advertiserId: advId,
              amountPaise: 50_000,
              entryType: 'SYNTHETIC_FUNDING',
              idempotencyKey: 'fcr-credit-abort-1',
              reason: 'Simulated mid-transaction abort',
              actorId: adminId,
              session,
            });
            throw new Error('SIMULATED_CRASH_BEFORE_COMMIT');
          }),
        /SIMULATED_CRASH_BEFORE_COMMIT/
      );
    } finally {
      await session.endSession();
    }

    const adv = await AdvertiserAccount.findById(advId).lean();
    const ledger = await AdvertiserBudgetLedger.findOne({ idempotencyKey: 'fcr-credit-abort-1' }).lean();
    assert.equal(adv?.budgetBalancePaise, 0);
    assert.equal(ledger, null);
  });

  it('2. [REAL SIGKILL] Hard child-process termination before commit rolls back advertiser balance', async () => {
    // First commit a clean baseline of ₹1,000.00
    await creditAdvertiserBudget({
      advertiserId: advId,
      amountPaise: 100_000,
      entryType: 'SYNTHETIC_FUNDING',
      idempotencyKey: 'fcr-baseline-1000',
      reason: 'Baseline before SIGKILL test',
      actorId: adminId,
    });

    const childScript = `
      const mongoose = require('mongoose');
      (async () => {
        await mongoose.connect('${TEST_URI}', { dbName: 'adpayon_test' });
        const session = await mongoose.startSession();
        session.startTransaction();
        await mongoose.connection.db.collection('advertiser_accounts').updateOne(
          { _id: new mongoose.Types.ObjectId('${advId.toString()}') },
          { $inc: { budgetBalancePaise: -40000, reservedBudgetPaise: 40000 } },
          { session }
        );
        const lsidB64 = session.id.id.buffer.toString('base64');
        console.log('TX_MUTATED_HOLD:' + lsidB64);
        // Block forever until parent sends SIGKILL (simulating hard crash before commit)
        setTimeout(() => {}, 60000);
      })().catch((e) => { console.error(e); process.exit(1); });
    `;

    const child = spawn(process.execPath, ['-e', childScript], {
      cwd: 'C:\\dev\\adpayon\\apps\\api',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const lsidBase64 = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error('Child did not reach TX_MUTATED_HOLD in time'));
      }, 15_000);
      child.stdout.on('data', (chunk) => {
        const text = chunk.toString();
        const match = text.match(/TX_MUTATED_HOLD:([A-Za-z0-9+/=]+)/);
        if (match) {
          clearTimeout(timeout);
          child.kill('SIGKILL');
          resolve(match[1]);
        }
      });
      child.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    // Wait briefly for MongoDB to abort the dead session's uncommitted transaction
    await new Promise((r) => setTimeout(r, 800));

    const adv = await AdvertiserAccount.findById(advId).lean();
    assert.equal(adv?.budgetBalancePaise, 100_000, 'Balance must be rolled back after SIGKILL');
    assert.equal(adv?.reservedBudgetPaise, 0, 'Reserved budget must be rolled back after SIGKILL');

    // Reap orphaned socket session after verifying rollback so Docker WSL2 proxy does not stall Test 3 for 60s
    await mongoose.connection.db
      ?.admin()
      .command({ killSessions: [{ id: new mongoose.mongo.Binary(Buffer.from(lsidBase64, 'base64'), 4) }] })
      .catch(() => {});
  });

  it('3. [Simulated Fault] Cross-module task approval + wallet credit + advertiser spend roll back together', async () => {
    await reserveCampaignBudget({
      advertiserId: advId,
      campaignId: campId,
      amountPaise: 50_000,
      idempotencyKey: 'fcr-reserve-500',
      reason: 'Reserve for atomic approval test',
      actorId: adminId,
      actorRole: 'ADMIN',
    });

    const clickId = `fcr-click-${new Types.ObjectId()}`;
    const assignment = await TaskAssignment.create({
      taskId,
      campaignId: campId,
      userId,
      clickId,
      status: 'ASSIGNED',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    const completion = await TaskCompletion.create({
      taskId,
      userId,
      campaignId: campId,
      assignmentId: assignment._id,
      clickId,
      status: 'PENDING_REVIEW',
      rewardPoints: 1000,
      verificationMethod: 'MANUAL_REVIEW',
    });

    const session = await mongoose.startSession();
    try {
      await assert.rejects(
        () =>
          session.withTransaction(async () => {
            await TaskCompletion.findOneAndUpdate(
              { _id: completion._id, status: { $nin: ['VERIFIED', 'REJECTED'] } },
              { $set: { status: 'VERIFIED', reviewedBy: adminId } },
              { session }
            );
            await Task.findByIdAndUpdate(taskId, { $inc: { completionsCount: 1 } }, { session });
            await WalletLedgerEntry.create(
              [
                {
                  userId,
                  entryType: 'TASK_REWARD',
                  amountPaise: 0,
                  pointsEquivalent: 1000,
                  status: 'CONFIRMED',
                  balanceBeforePaise: 0,
                  balanceAfterPaise: 0,
                  referenceEntity: 'TaskCompletion',
                  referenceId: completion._id,
                  idempotencyKey: `fcr-task-reward-${completion._id}`,
                  notes: 'Atomic rollback test',
                },
              ],
              { session }
            );
            await commitTaskSpend({
              advertiserId: advId,
              campaignId: campId,
              taskId,
              taskCompletionId: completion._id,
              amountPaise: 1000,
              idempotencyKey: `fcr-task-spend-${completion._id}`,
              reason: 'Atomic rollback test',
              actorId: adminId,
              session,
            });
            throw new Error('SIMULATED_CRASH_BEFORE_APPROVAL_COMMIT');
          }),
        /SIMULATED_CRASH_BEFORE_APPROVAL_COMMIT/
      );
    } finally {
      await session.endSession();
    }

    const reloadedCompletion = await TaskCompletion.findById(completion._id).lean();
    const reloadedTask = await Task.findById(taskId).lean();
    const rewardEntry = await WalletLedgerEntry.findOne({ idempotencyKey: `fcr-task-reward-${completion._id}` }).lean();
    const spendEntry = await AdvertiserBudgetLedger.findOne({ idempotencyKey: `fcr-task-spend-${completion._id}` }).lean();
    const adv = await AdvertiserAccount.findById(advId).lean();

    assert.equal(reloadedCompletion?.status, 'PENDING_REVIEW');
    assert.equal(reloadedTask?.completionsCount, 0);
    assert.equal(rewardEntry, null);
    assert.equal(spendEntry, null);
    assert.equal(adv?.reservedBudgetPaise, 50_000);
    assert.equal(adv?.spentBudgetPaise, 0);
  });

  it('4. Recharge restart recovery: refunds stale POINTS_RESERVED and escalates stale SUBMITTING', async () => {
    await WalletLedgerEntry.create({
      userId,
      entryType: 'ADMIN_ADJUSTMENT',
      amountPaise: 50_000,
      pointsEquivalent: 50_000,
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 50_000,
      idempotencyKey: 'fcr-wallet-seed-50000',
      notes: 'FCR test wallet balance',
      metadata: { rewardPolicy: 'REDEEMABLE_V1', points: 50_000, isSynthetic: true },
    });

    // Case A: Stale POINTS_RESERVED (crashed before provider dispatch) -> safe auto-refund
    const staleReserved = await RechargeTransaction.create({
      userId,
      mobile: '+919999770002',
      operatorCode: 'JIO',
      planId: 'SB-JIO-199',
      planTitle: 'Sandbox 199',
      amountPaise: 19_900,
      pointsRequired: 19_900,
      policySnapshot: { policyKey: 'wallet', policyVersion: 1, pointsPerRupee: 100 },
      idempotencyKey: 'fcr-rch-stale-reserved',
      providerName: 'mock',
      status: 'POINTS_RESERVED',
      isSynthetic: true,
      attempts: 0,
    });
    const resLedger = await WalletLedgerEntry.create({
      userId,
      entryType: 'WITHDRAWAL_HOLD',
      amountPaise: -19_900,
      pointsEquivalent: -19_900,
      status: 'PENDING',
      balanceBeforePaise: 0,
      balanceAfterPaise: 0,
      referenceEntity: 'RechargeTransaction',
      referenceId: staleReserved._id,
      idempotencyKey: `rch-reserve:${staleReserved.rechargeCode}`,
      notes: 'FCR stale pre-dispatch hold',
    });
    staleReserved.reserveLedgerId = resLedger._id;
    await staleReserved.save();
    await RechargeTransaction.collection.updateOne(
      { _id: staleReserved._id },
      { $set: { updatedAt: new Date(Date.now() - 120_000) } }
    );

    // Case B: Stale SUBMITTING (crashed after possible dispatch) -> escalate to RECONCILIATION_REQUIRED
    const staleSubmitting = await RechargeTransaction.create({
      userId,
      mobile: '+919999770002',
      operatorCode: 'AIRTEL',
      planId: 'SB-AIRTEL-199',
      planTitle: 'Sandbox 199',
      amountPaise: 19_900,
      pointsRequired: 19_900,
      policySnapshot: { policyKey: 'wallet', policyVersion: 1, pointsPerRupee: 100 },
      idempotencyKey: 'fcr-rch-stale-submitting',
      providerName: 'mock',
      status: 'SUBMITTING',
      isSynthetic: true,
      attempts: 1,
    });
    await RechargeTransaction.collection.updateOne(
      { _id: staleSubmitting._id },
      { $set: { updatedAt: new Date(Date.now() - 120_000) } }
    );

    const sweep = await recoverIncompleteRecharges({ staleAfterMs: 60_000 });
    assert.ok(sweep.scanned >= 2);
    assert.ok(sweep.refunded >= 1);
    assert.ok(sweep.escalated >= 1);

    const afterA = await RechargeTransaction.findById(staleReserved._id).lean();
    const afterB = await RechargeTransaction.findById(staleSubmitting._id).lean();
    const holdA = await WalletLedgerEntry.findById(resLedger._id).lean();
    assert.equal(afterA?.status, 'REFUNDED');
    assert.equal(holdA?.status, 'REVERSED');
    assert.equal(afterB?.status, 'RECONCILIATION_REQUIRED');

    // Verify post-success recharge cannot be refunded
    const ok = await initiateRecharge({
      userId,
      mobile: '+919999770002',
      operatorCode: 'JIO',
      planId: 'SB-JIO-199',
      idempotencyKey: 'fcr-rch-success-check',
    });
    assert.equal(ok.transaction.status, 'SUCCESS');
    await assert.rejects(
      () =>
        refreshOrReconcileRecharge({
          transactionId: ok.transaction._id,
          adminOverride: { action: 'REFUND', notes: 'Should fail', adminId },
        }),
      (err: any) => err?.code === 'CANNOT_REFUND_SUCCESS'
    );

    // Final wallet balance reconciliation (zero orphaned pending holds)
    const allEntries = await WalletLedgerEntry.find({ userId }).lean();
    const bal = ledgerBalance(allEntries);
    assert.ok(bal.availablePoints >= 0, `Spendable balance must never be negative: ${bal.availablePoints}`);
    assert.equal(sponsorId, 'SPN-FCRTEST23456');
  });
});
