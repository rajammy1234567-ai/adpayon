import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  AdvertiserAccount,
  AdvertiserBudgetLedger,
  Campaign,
  NotificationCampaign,
  RechargeTransaction,
  Sponsor,
  Task,
  TaskAssignment,
  TaskCompletion,
  User,
  UserNotification,
  WalletLedgerEntry,
} from '../src/models';
import { createWithPublicIdRetry, generateSponsorId, generateTaskId } from '../src/utils/publicIds';
import {
  commitTaskSpend,
  creditAdvertiserBudget,
  reserveCampaignBudget,
} from '../src/services/advertiser/budgetService';
import {
  notifyReferralJoined,
  notifyTaskPublished,
  notifyTaskReviewDecision,
  notifyWalletCredit,
} from '../src/services/notifications/notificationEvents';
import {
  claimNextDueCampaign,
  processClaimedCampaign,
} from '../src/services/notifications/notificationWorker';
import {
  MockPushProvider,
  setPushProviderOverride,
} from '../src/services/notifications/pushProvider';
import {
  MockRechargeProvider,
  setRechargeProviderOverride,
} from '../src/services/recharge/rechargeProvider';
import {
  getAvailableRedeemablePoints,
  initiateRecharge,
  refreshOrReconcileRecharge,
} from '../src/services/recharge/rechargeService';

const TEST_URI =
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27027/adpayon_test?replicaSet=rs0&directConnection=true';

describe('Phase 2F — Complete End-to-End Cross-Module Integration', () => {
  const mockPush = new MockPushProvider();
  const mockRecharge = new MockRechargeProvider();
  let adminId: Types.ObjectId;
  let sponsorUserId: Types.ObjectId;
  let customerId: Types.ObjectId;

  before(async () => {
    assert.ok(
      TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'),
      'Safety guard: Phase 2F test must run exclusively against local adpayon_test!'
    );
    await mongoose.connect(TEST_URI);
    setPushProviderOverride(mockPush);
    setRechargeProviderOverride(mockRecharge);
    await NotificationCampaign.deleteMany({});
    await UserNotification.deleteMany({});
    await User.deleteMany({ mobile: { $in: ['+919999660001', '+919999660002', '+919999660003'] } });
    await Promise.all([
      AdvertiserAccount.createIndexes(),
      AdvertiserBudgetLedger.createIndexes(),
      Sponsor.createIndexes(),
      Campaign.createIndexes(),
      Task.createIndexes(),
      TaskCompletion.createIndexes(),
      WalletLedgerEntry.createIndexes(),
      RechargeTransaction.createIndexes(),
      NotificationCampaign.createIndexes(),
      UserNotification.createIndexes(),
    ]);

    const admin = await User.create({
      mobile: '+919999660001',
      name: 'P2F Admin',
      passwordHash: 'hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: 'P2FADM01',
    });
    const sponsorUser = await User.create({
      mobile: '+919999660002',
      name: 'P2F Sponsor User',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: 'P2FSPN01',
    });
    const customer = await User.create({
      mobile: '+919999660003',
      name: 'P2F Customer',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: 'P2FCST01',
      sponsorId: sponsorUser._id,
      ancestors: [sponsorUser._id],
    });
    adminId = admin._id;
    sponsorUserId = sponsorUser._id;
    customerId = customer._id;
  });

  after(async () => {
    setPushProviderOverride(null);
    setRechargeProviderOverride(null);
    await NotificationCampaign.deleteMany({});
    await UserNotification.deleteMany({});
    await User.deleteMany({ mobile: { $in: ['+919999660001', '+919999660002', '+919999660003'] } });
    await Promise.all([
      AdvertiserAccount.deleteMany({ mobile: /^\+91999966/ }),
      AdvertiserBudgetLedger.deleteMany({ idempotencyKey: /^p2f-/ }),
      TaskCompletion.deleteMany({ clickId: /^p2f-/ }),
      TaskAssignment.deleteMany({ clickId: /^p2f-/ }),
      Task.deleteMany({ title: /^P2F / }),
      Campaign.deleteMany({ name: /^P2F / }),
      Sponsor.deleteMany({ displayName: /^P2F / }),
      RechargeTransaction.deleteMany({ idempotencyKey: /^p2f-/ }),
      WalletLedgerEntry.deleteMany({ idempotencyKey: /^(p2f-|rch-)/ }),
      NotificationCampaign.deleteMany({ dedupeKey: /^(task-published|task-review|wallet-credit|referral-joined):/ }),
      UserNotification.deleteMany({ userId: { $in: [sponsorUserId, customerId] } }),
      User.deleteMany({ mobile: /^\+91999966/ }),
    ]);
    await mongoose.disconnect();
  });

  it('1. Full connected chain: Referral -> Advertiser -> Budget -> Campaign -> Task -> Notify -> Complete -> Settle -> Recharge -> Reconcile', async () => {
    // 1. Referral notification to upline sponsor
    await User.findByIdAndUpdate(sponsorUserId, { $inc: { directReferralsCount: 1 } });
    await notifyReferralJoined({ sponsorUserId, newUserId: customerId, newUserName: 'P2F Customer' });

    // 2. Advertiser approved + canonical Sponsor ID
    const { result: sponsor } = await createWithPublicIdRetry(async () =>
      Sponsor.create({
        sponsorId: generateSponsorId(),
        displayName: 'P2F Brand Alpha',
        status: 'ACTIVE',
        createdBy: adminId,
      })
    );
    const adv = await AdvertiserAccount.create({
      businessName: 'P2F Brand Alpha',
      contactPerson: 'Alpha Lead',
      mobile: '+919999660010',
      passwordHash: 'hash',
      status: 'ACTIVE',
      sponsorRef: sponsor._id,
      sponsorId: sponsor.sponsorId,
      approvedAt: new Date(),
      approvedBy: adminId,
    });

    // 3. Synthetic budget funding: ₹1,000.00 (100,000 paise)
    await creditAdvertiserBudget({
      advertiserId: adv._id,
      amountPaise: 100_000,
      entryType: 'SYNTHETIC_FUNDING',
      idempotencyKey: 'p2f-fund-alpha',
      reason: 'Phase 2F E2E synthetic funding',
      actorId: adminId,
    });

    // 4. Campaign created & approved (atomic budget reservation ₹500 = 50,000 paise)
    const campaign = await Campaign.create({
      sponsorRef: sponsor._id,
      sponsorId: sponsor.sponsorId,
      name: 'P2F Launch Campaign',
      advertiserName: adv.businessName,
      status: 'ACTIVE',
      isSandbox: false,
      advertiserBudgetPaise: 50_000,
      spentBudgetPaise: 0,
      authorizedAgreementRef: `ADV-${sponsor.sponsorId}`,
      webhookSecret: 'p2f_secret_1234567890abcdef',
      createdBy: adv._id,
    });
    await reserveCampaignBudget({
      advertiserId: adv._id,
      campaignId: campaign._id,
      amountPaise: 50_000,
      idempotencyKey: `p2f-res-${campaign._id}`,
      reason: 'Campaign approval reservation',
      actorId: adminId,
      actorRole: 'ADMIN',
    });

    // 5. Task created & published (25,000 coins = ₹250 reward for test recharge coverage)
    const { result: task } = await createWithPublicIdRetry(async () =>
      Task.create({
        taskCode: generateTaskId(),
        campaignId: campaign._id,
        title: 'P2F Flagship Task',
        description: 'Complete P2F E2E task',
        category: 'MANUAL_VERIFY',
        verificationMethod: 'MANUAL_REVIEW',
        rewardPoints: 25_000,
        status: 'PUBLISHED',
        totalCap: 2,
        completionsCount: 0,
        dailyCapPerUser: 1,
        dwellTimeSeconds: 10,
        createdBy: adv._id,
      })
    );
    await notifyTaskPublished({
      _id: task._id,
      publicTaskId: task.taskCode,
      title: task.title,
      taskType: task.category,
      rewardPoints: task.rewardPoints,
    }, { enabled: true });

    // 6. Customer assignment + completion + atomic approval + customer reward + advertiser spend commit
    const assignment = await TaskAssignment.create({
      taskId: task._id,
      campaignId: campaign._id,
      userId: customerId,
      clickId: `p2f-click-${new Types.ObjectId()}`,
      status: 'ASSIGNED',
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    const completion = await TaskCompletion.create({
      taskId: task._id,
      campaignId: campaign._id,
      userId: customerId,
      assignmentId: assignment._id,
      clickId: assignment.clickId,
      rewardPoints: 25_000,
      status: 'PENDING_REVIEW',
      verificationMethod: 'MANUAL_REVIEW',
    });

    // Concurrent approval race — exactly one wins
    const approvals = await Promise.all([
      TaskCompletion.findOneAndUpdate(
        { _id: completion._id, status: { $nin: ['VERIFIED', 'REJECTED'] } },
        { $set: { status: 'VERIFIED', reviewedBy: adminId } },
        { returnDocument: 'after' }
      ),
      TaskCompletion.findOneAndUpdate(
        { _id: completion._id, status: { $nin: ['VERIFIED', 'REJECTED'] } },
        { $set: { status: 'VERIFIED', reviewedBy: adminId } },
        { returnDocument: 'after' }
      ),
    ]);
    assert.equal(approvals.filter(Boolean).length, 1, 'Only one concurrent approval may win');

    const rewardLedger = await WalletLedgerEntry.create({
      userId: customerId,
      entryType: 'TASK_REWARD',
      amountPaise: 0,
      pointsEquivalent: 25_000,
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 0,
      referenceEntity: 'TaskCompletion',
      referenceId: completion._id,
      idempotencyKey: `p2f-reward-${completion._id}`,
      metadata: { rewardPolicy: 'REDEEMABLE_V1', points: 25_000 },
    });
    await commitTaskSpend({
      advertiserId: adv._id,
      campaignId: campaign._id,
      taskId: task._id,
      taskCompletionId: completion._id,
      amountPaise: 25_000,
      idempotencyKey: `p2f-spend-${completion._id}`,
      reason: 'Approved task completion settlement',
      actorId: adminId,
    });
    await notifyTaskReviewDecision({
      completionId: completion._id,
      userId: customerId,
      taskId: task._id,
      status: 'VERIFIED',
      rewardPoints: 25_000,
    });
    await notifyWalletCredit({
      ledgerEntryId: rewardLedger._id.toString(),
      userId: customerId,
      points: 25_000,
      entryType: 'TASK_REWARD',
    });

    // Process queued notifications
    for (let i = 0; i < 6; i++) {
      const claimed = await claimNextDueCampaign('p2f-worker');
      if (!claimed) break;
      await processClaimedCampaign(claimed, { workerId: 'p2f-worker' });
    }

    // Verify advertiser conservation invariant: 50,000 + 25,000 + 25,000 === 100,000
    const freshAdv = await AdvertiserAccount.findById(adv._id).lean();
    assert.equal(freshAdv?.budgetBalancePaise, 50_000);
    assert.equal(freshAdv?.reservedBudgetPaise, 25_000);
    assert.equal(freshAdv?.spentBudgetPaise, 25_000);

    // 7. Customer uses rewarded points (25,000) for ₹199 mock recharge (19,900 pts) -> 5,100 remaining
    mockRecharge.nextOutcome = 'SUCCESS';
    const rch = await initiateRecharge({
      userId: customerId,
      mobile: '+919876543210',
      operatorCode: 'JIO',
      planId: 'SB-JIO-199',
      idempotencyKey: 'p2f-rch-ok-1',
    });
    assert.equal(rch.transaction.status, 'SUCCESS');
    assert.equal(await getAvailableRedeemablePoints(customerId), 5_100);

    // 8. Verify notifications created across committed events
    const custNotifCount = await UserNotification.countDocuments({ userId: customerId });
    const sponsorNotifCount = await UserNotification.countDocuments({ userId: sponsorUserId });
    assert.ok(custNotifCount >= 2, 'Customer should have task/wallet notifications');
    assert.ok(sponsorNotifCount >= 1, 'Sponsor should have referral joined notification');

    // 9. Verify ambiguous timeout recovery leaves zero orphaned reservations
    mockRecharge.nextOutcome = 'AMBIGUOUS';
    // Credit small top-up for second recharge test
    await WalletLedgerEntry.create({
      userId: customerId,
      entryType: 'ADMIN_ADJUSTMENT',
      amountPaise: 20_000,
      pointsEquivalent: 20_000,
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 0,
      idempotencyKey: 'p2f-topup-2',
      metadata: { rewardPolicy: 'REDEEMABLE_V1', points: 20_000 },
    });
    const rchAmb = await initiateRecharge({
      userId: customerId,
      mobile: '+919876543210',
      operatorCode: 'JIO',
      planId: 'SB-JIO-199',
      idempotencyKey: 'p2f-rch-amb-1',
    });
    assert.equal(rchAmb.transaction.status, 'RECONCILIATION_REQUIRED');
    mockRecharge.statusOverrides.set(rchAmb.transaction.rechargeCode, {
      outcome: 'FAILED',
      errorMessage: 'Operator confirmed failure',
    });
    const reconciled = await refreshOrReconcileRecharge({ transactionId: rchAmb.transaction._id });
    assert.equal(reconciled.status, 'REFUNDED');
    assert.equal(await getAvailableRedeemablePoints(customerId), 25_100);
  });
});
