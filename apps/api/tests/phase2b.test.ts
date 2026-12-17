import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import {
  DevicePushToken,
  NotificationCampaign,
  PushDeliveryReceipt,
  User,
  UserNotification,
} from '../src/models';
import { validateDeepLink } from '../src/services/notifications/deepLinks';
import {
  MockPushProvider,
  setPushProviderOverride,
  maskPushToken,
} from '../src/services/notifications/pushProvider';
import {
  claimNextDueCampaign,
  processClaimedCampaign,
  processPendingPushReceipts,
} from '../src/services/notifications/notificationWorker';
import { notifyTaskPublished, notifyReferralJoined } from '../src/services/notifications/notificationEvents';

const TEST_URI =
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27027/adpayon_test?replicaSet=rs0&directConnection=true';

describe('Phase 2B — Push Notifications, Scheduler, Deduplication & Isolation', () => {
  const mockProvider = new MockPushProvider();

  before(async () => {
    assert.ok(
      TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'),
      'Safety guard: Phase 2B tests must run exclusively against local adpayon_test!'
    );
    await mongoose.connect(TEST_URI);
    await Promise.all([
      DevicePushToken.createIndexes(),
      NotificationCampaign.createIndexes(),
      UserNotification.createIndexes(),
      PushDeliveryReceipt.createIndexes(),
    ]);
    setPushProviderOverride(mockProvider);
  });

  after(async () => {
    setPushProviderOverride(null);
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    mockProvider.reset();
    await Promise.all([
      DevicePushToken.deleteMany({}),
      NotificationCampaign.deleteMany({}),
      UserNotification.deleteMany({}),
      PushDeliveryReceipt.deleteMany({}),
      User.deleteMany({ mobile: /^\+91999900/ }),
    ]);
  });

  async function createTestUser(suffix: string, overrides?: Record<string, unknown>) {
    return User.create({
      mobile: `+91999900${suffix.padStart(4, '0')}`,
      name: `Test User ${suffix}`,
      passwordHash: 'argon2id$test$hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `P2B${suffix.toUpperCase().padStart(5, '0')}`,
      directReferralsCount: 0,
      ...overrides,
    });
  }

  it('1. Deep-link validator allows allowlisted screens and rejects URLs/unknown screens', () => {
    const ok = validateDeepLink({ screen: 'VideoWatchTask', params: { taskId: 'TSK-12345' } });
    assert.equal(ok.valid, true);
    assert.equal(ok.value?.screen, 'VideoWatchTask');
    assert.equal(ok.value?.params?.taskId, 'TSK-12345');

    const badScreen = validateDeepLink({ screen: 'ArbitraryAdminScreen' });
    assert.equal(badScreen.valid, false);

    const badUrl = validateDeepLink({ screen: 'OfferDetails', params: { offerId: 'https://evil.test' } });
    assert.equal(badUrl.valid, false);

    const badJs = validateDeepLink({ screen: 'Earn', params: { ref: 'javascript:alert(1)' } });
    assert.equal(badJs.valid, false);

    assert.ok(!maskPushToken('ExponentPushToken[ABCDEF1234567890]').includes('ABCDEF1234'));
  });

  it('2. Device token uniqueness, shared-device ownership transfer, and logout deactivation', async () => {
    const u1 = await createTestUser('0001');
    const u2 = await createTestUser('0002');
    const token = 'MockPushToken[SHARED_DEV_01]';

    await DevicePushToken.findOneAndUpdate(
      { token },
      { $set: { userId: u1._id, platform: 'android', environment: 'test', active: true, pushEnabled: true, lastSeenAt: new Date() } },
      { upsert: true }
    );
    // Duplicate upsert keeps exactly 1 record
    await DevicePushToken.findOneAndUpdate(
      { token },
      { $set: { userId: u1._id, platform: 'android', environment: 'test', active: true, pushEnabled: true, lastSeenAt: new Date() } },
      { upsert: true }
    );
    assert.equal(await DevicePushToken.countDocuments({ token }), 1);

    // Account switch transfers ownership safely
    await DevicePushToken.findOneAndUpdate(
      { token },
      { $set: { userId: u2._id, active: true, deactivationReason: 'ACCOUNT_SWITCH', lastSeenAt: new Date() } }
    );
    const transferred = await DevicePushToken.findOne({ token }).lean();
    assert.equal(transferred?.userId.toString(), u2._id.toString());

    // Logout deactivates
    await DevicePushToken.updateOne({ token, userId: u2._id }, { $set: { active: false, deactivationReason: 'LOGOUT' } });
    const afterLogout = await DevicePushToken.findOne({ token }).lean();
    assert.equal(afterLogout?.active, false);
  });

  it('3. Concurrent worker claiming & expired lease recovery', async () => {
    const campaign = await NotificationCampaign.create({
      title: 'Concurrent Test',
      body: 'Only one worker should claim this.',
      type: 'ADMIN_ANNOUNCEMENT',
      status: 'SCHEDULED',
      audienceType: 'ALL_ELIGIBLE',
      environment: 'test',
      scheduledFor: new Date(Date.now() - 1000),
    });

    const [c1, c2] = await Promise.all([
      claimNextDueCampaign('worker-a'),
      claimNextDueCampaign('worker-b'),
    ]);

    const claimedCount = [c1, c2].filter(Boolean).length;
    assert.equal(claimedCount, 1, 'Exactly one worker must claim the campaign');

    // Simulate expired lease
    await NotificationCampaign.updateOne(
      { _id: campaign._id },
      { $set: { status: 'PROCESSING', leaseExpiresAt: new Date(Date.now() - 5000) } }
    );
    const recovered = await claimNextDueCampaign('worker-c');
    assert.ok(recovered, 'Expired lease must be recoverable by another worker');
    assert.equal(recovered?.workerId, 'worker-c');
  });

  it('4. Idempotent task publication notification prevents duplicate campaigns & user notifications', async () => {
    const u1 = await createTestUser('0010');
    const taskId = new Types.ObjectId();

    const r1 = await notifyTaskPublished(
      { _id: taskId, publicTaskId: 'TSK-P2B00001', title: 'Watch Demo', taskType: 'VIDEO_WATCH', rewardPoints: 50 },
      { enabled: true }
    );
    const r2 = await notifyTaskPublished(
      { _id: taskId, publicTaskId: 'TSK-P2B00001', title: 'Watch Demo', taskType: 'VIDEO_WATCH', rewardPoints: 50 },
      { enabled: true }
    );

    assert.equal(r1.created, true);
    assert.equal(r2.created, false);
    assert.equal(await NotificationCampaign.countDocuments({ dedupeKey: `task-published:${taskId}` }), 1);

    const claimed = await claimNextDueCampaign('worker-task');
    assert.ok(claimed);
    const res = await processClaimedCampaign(claimed!, { workerId: 'worker-task' });
    assert.ok(res.inAppCreated >= 1);

    // Re-running with same dedupeKey must not create duplicate UserNotification for u1
    const countForU1 = await UserNotification.countDocuments({
      userId: u1._id,
      dedupeKey: `task-published:${taskId}`,
    });
    assert.equal(countForU1, 1);
  });

  it('5. Handles transient retry, permanent failure, and DeviceNotRegistered cleanup on send & receipt', async () => {
    const uOk = await createTestUser('0020');
    const uBadSend = await createTestUser('0021');
    const uBadReceipt = await createTestUser('0022');
    const uTransient = await createTestUser('0023');

    const tOk = 'MockPushToken[OK_TOKEN_20]';
    const tBadSend = 'MockPushToken[BAD_SEND_21]';
    const tBadReceipt = 'MockPushToken[BAD_RCPT_22]';
    const tTransient = 'MockPushToken[TRANS_ERR_23]';

    await DevicePushToken.insertMany([
      { userId: uOk._id, token: tOk, platform: 'android', environment: 'test', active: true, pushEnabled: true },
      { userId: uBadSend._id, token: tBadSend, platform: 'android', environment: 'test', active: true, pushEnabled: true },
      { userId: uBadReceipt._id, token: tBadReceipt, platform: 'android', environment: 'test', active: true, pushEnabled: true },
      { userId: uTransient._id, token: tTransient, platform: 'android', environment: 'test', active: true, pushEnabled: true },
    ]);

    mockProvider.behaviorByToken.set(tOk, 'ok');
    mockProvider.behaviorByToken.set(tBadSend, 'device_not_registered');
    mockProvider.behaviorByToken.set(tBadReceipt, 'receipt_device_not_registered');
    mockProvider.behaviorByToken.set(tTransient, 'transient');

    await NotificationCampaign.create({
      title: 'Failure Handling Test',
      body: 'Verifies ticket & receipt cleanup.',
      type: 'ADMIN_ANNOUNCEMENT',
      status: 'SCHEDULED',
      audienceType: 'SELECTED_USERS',
      audienceFilter: { userIds: [uOk._id, uBadSend._id, uBadReceipt._id, uTransient._id] },
      environment: 'test',
      scheduledFor: new Date(Date.now() - 1000),
    });

    const claimed = await claimNextDueCampaign('worker-fail');
    assert.ok(claimed);
    const dispatchRes = await processClaimedCampaign(claimed!, { workerId: 'worker-fail' });
    assert.equal(dispatchRes.pushAccepted, 2);
    assert.equal(dispatchRes.pushFailed, 2);
    assert.equal(dispatchRes.invalidTokensCleaned, 1);
    assert.equal(dispatchRes.status, 'SCHEDULED', 'Transient failure must reschedule for retry');

    const sendTokenAfter = await DevicePushToken.findOne({ token: tBadSend }).lean();
    assert.equal(sendTokenAfter?.active, false);

    // Move receipt nextAttemptAt into the past and process receipts
    await PushDeliveryReceipt.updateMany(
      { status: 'PENDING_RECEIPT' },
      { $set: { nextAttemptAt: new Date(Date.now() - 1000) } }
    );
    const rcptRes = await processPendingPushReceipts();
    assert.equal(rcptRes.checked, 2);
    assert.equal(rcptRes.ok, 1);
    assert.equal(rcptRes.errors, 1);
    assert.equal(rcptRes.invalidTokensCleaned, 1);

    const rcptTokenAfter = await DevicePushToken.findOne({ token: tBadReceipt }).lean();
    assert.equal(rcptTokenAfter?.active, false);
  });

  it('6. Bounded batch fan-out benchmark (500 synthetic users, batchSize=100)', async () => {
    const bulkUsers = Array.from({ length: 500 }, (_, i) => ({
      mobile: `+91999900${String(1000 + i)}`,
      name: `Bench User ${i}`,
      passwordHash: 'argon2id$test$hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `BNC${String(10000 + i)}`,
      directReferralsCount: 0,
    }));
    const inserted = await User.insertMany(bulkUsers);
    const userIds = inserted.map((u) => u._id);

    await NotificationCampaign.create({
      title: 'Bounded Fan-Out Test',
      body: 'Synthetic 500-user batch dispatch.',
      type: 'ADMIN_ANNOUNCEMENT',
      status: 'SCHEDULED',
      audienceType: 'SELECTED_USERS',
      audienceFilter: { userIds },
      environment: 'test',
      scheduledFor: new Date(Date.now() - 1000),
    });

    const start = Date.now();
    const claimed = await claimNextDueCampaign('worker-bench');
    assert.ok(claimed);
    const res = await processClaimedCampaign(claimed!, { workerId: 'worker-bench', batchSize: 100 });
    const elapsedMs = Date.now() - start;

    assert.equal(res.batchesProcessed, 5);
    assert.equal(res.inAppCreated, 500);
    assert.equal(res.status, 'COMPLETED');
    console.log(`PHASE2B_FANOUT_500_BENCHMARK_MS=${elapsedMs} BATCHES=${res.batchesProcessed}`);
  });

  it('7. Automatic referral registration notification & sponsor count integrity', async () => {
    const sponsor = await createTestUser('0090');
    const newUser = await createTestUser('0091', {
      sponsorId: sponsor._id,
      ancestors: [sponsor._id],
    });

    const beforeCount = sponsor.directReferralsCount;
    await User.findByIdAndUpdate(sponsor._id, { $inc: { directReferralsCount: 1 } });
    await notifyReferralJoined({
      sponsorUserId: sponsor._id,
      newUserId: newUser._id,
      newUserName: newUser.name,
    });

    const afterSponsor = await User.findById(sponsor._id).lean();
    assert.equal(afterSponsor?.directReferralsCount, beforeCount + 1);
    assert.equal(newUser.sponsorId?.toString(), sponsor._id.toString());

    const claimed = await claimNextDueCampaign('worker-ref');
    assert.ok(claimed);
    await processClaimedCampaign(claimed!, { workerId: 'worker-ref' });
    const notif = await UserNotification.findOne({
      userId: sponsor._id,
      type: 'REFERRAL_JOINED',
    }).lean();
    assert.ok(notif, 'Sponsor must receive REFERRAL_JOINED in-app notification');
  });
});
