import mongoose, { Types } from 'mongoose';
import {
  Campaign,
  DevicePushToken,
  NotificationCampaign,
  RankPolicy,
  ReferralPolicy,
  Sponsor,
  Task,
  User,
  UserNotification,
  WalletLedgerEntry,
} from '../models';
import { generateSponsorId, generateTaskId } from '../utils/publicIds';

const PERF_URI =
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27027/adpayon_performance_test?replicaSet=rs0&directConnection=true';
const TARGET_DB = 'adpayon_performance_test';
const TOTAL_USERS = Number(process.env.PERF_USER_COUNT || 6000);

async function run() {
  if (!PERF_URI.includes('127.0.0.1:27027') || !PERF_URI.includes(TARGET_DB)) {
    throw new Error(`FAIL-CLOSED: Refusing to seed non-isolated URI: ${PERF_URI}`);
  }

  const startedAt = Date.now();
  await mongoose.connect(PERF_URI, { dbName: TARGET_DB });
  if (mongoose.connection.db?.databaseName !== TARGET_DB) {
    throw new Error(`FAIL-CLOSED: Connected to ${mongoose.connection.db?.databaseName}`);
  }

  // Idempotent clean reset ONLY inside adpayon_performance_test
  await Promise.all([
    User.deleteMany({}),
    Sponsor.deleteMany({}),
    Campaign.deleteMany({}),
    Task.deleteMany({}),
    WalletLedgerEntry.deleteMany({}),
    DevicePushToken.deleteMany({}),
    NotificationCampaign.deleteMany({}),
    UserNotification.deleteMany({}),
  ]);

  // Policies
  await RankPolicy.updateOne({ key: 'global' }, { $setOnInsert: { key: 'global' } }, { upsert: true });
  await ReferralPolicy.updateOne(
    { key: 'global' },
    { $setOnInsert: { key: 'global', referralSystemEnabled: true, rewardsEnabled: false } },
    { upsert: true }
  );

  // Build 6,000 synthetic users with multi-branch 8-level ancestry
  const userDocs: any[] = [];
  const rootId = new Types.ObjectId();
  userDocs.push({
    _id: rootId,
    mobile: '+919800000000',
    name: 'Perf Root User',
    passwordHash: 'argon2id$perf$synthetic',
    role: 'USER',
    status: 'ACTIVE',
    referralCode: 'PRF00000',
    sponsorId: null,
    ancestors: [],
    directReferralsCount: 0,
    createdAt: new Date(Date.now() - 90 * 86400000),
    updatedAt: new Date(),
  });

  // Create 8-level spine users first (indices 1..8)
  let prevId = rootId;
  let spineAncestors: Types.ObjectId[] = [];
  const spineIds: Types.ObjectId[] = [rootId];
  for (let lvl = 1; lvl <= 8; lvl++) {
    const id = new Types.ObjectId();
    spineAncestors = [prevId, ...spineAncestors].slice(0, 8);
    userDocs.push({
      _id: id,
      mobile: `+91980000${String(lvl).padStart(4, '0')}`,
      name: `Perf Spine L${lvl}`,
      passwordHash: 'argon2id$perf$synthetic',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `PRF${String(lvl).padStart(5, '0')}`,
      sponsorId: prevId,
      ancestors: spineAncestors,
      directReferralsCount: lvl < 8 ? 1 : 0,
      createdAt: new Date(Date.now() - (85 - lvl) * 86400000),
      updatedAt: new Date(),
    });
    prevId = id;
    spineIds.push(id);
  }

  // Remaining users distributed across spine branches (~15% inactive)
  for (let i = 9; i < TOTAL_USERS; i++) {
    const id = new Types.ObjectId();
    const parentIdx = i % spineIds.length;
    const parentId = spineIds[parentIdx];
    const parentDoc = userDocs[parentIdx];
    const ancestors = [parentId, ...(parentDoc.ancestors || [])].slice(0, 8);
    userDocs.push({
      _id: id,
      mobile: `+919800${String(i).padStart(6, '0')}`,
      name: `Perf Member ${i}`,
      passwordHash: 'argon2id$perf$synthetic',
      role: 'USER',
      status: i % 7 === 0 ? 'PENDING_VERIFICATION' : 'ACTIVE',
      referralCode: `PRF${String(i).padStart(5, '0')}`,
      sponsorId: parentId,
      ancestors,
      directReferralsCount: 0,
      createdAt: new Date(Date.now() - (i % 60) * 86400000),
      updatedAt: new Date(Date.now() - (i % 45) * 86400000),
    });
  }

  // Insert in bounded chunks of 1000
  for (let i = 0; i < userDocs.length; i += 1000) {
    await User.insertMany(userDocs.slice(i, i + 1000), { ordered: false });
  }

  // Sponsors, Campaign & 10 Published Tasks
  const sponsor = await Sponsor.create({
    sponsorId: generateSponsorId(),
    displayName: 'Perf Synthetic Advertiser',
    status: 'ACTIVE',
    createdBy: rootId,
  });
  const campaign = await Campaign.create({
    sponsorRef: sponsor._id,
    sponsorId: sponsor.sponsorId,
    name: 'Perf Synthetic Campaign',
    advertiserName: sponsor.displayName,
    status: 'ACTIVE',
    isSandbox: false,
    advertiserBudgetPaise: 5000000,
    spentBudgetPaise: 0,
    authorizedAgreementRef: 'PERF-AGR-001',
    webhookSecret: 'perf_synthetic_webhook_secret_not_prod_32c',
    createdBy: rootId,
  });

  const tasks = [];
  for (let t = 1; t <= 10; t++) {
    tasks.push({
      taskCode: generateTaskId(),
      campaignId: campaign._id,
      title: `Perf Task ${t}`,
      description: `Synthetic performance benchmark task ${t}`,
      category: t % 2 === 0 ? 'VIDEO_WATCH' : 'ARTICLE_READ',
      verificationMethod: 'FIRST_PARTY_ACTION',
      rewardPoints: 10 + t * 5,
      status: 'PUBLISHED',
      totalCap: 5000,
      completionsCount: 0,
      dailyCapPerUser: 1,
      dwellTimeSeconds: 10,
      createdBy: rootId,
    });
  }
  await Task.insertMany(tasks);

  // Synthetic ledger entries for first 500 users (15 entries each = 7,500 ledger rows)
  const ledgerRows: any[] = [];
  for (let i = 0; i < Math.min(500, userDocs.length); i++) {
    const uid = userDocs[i]._id;
    for (let e = 0; e < 15; e++) {
      ledgerRows.push({
        userId: uid,
        entryType: 'TASK_REWARD',
        amountPaise: 0,
        pointsEquivalent: 25,
        status: 'CONFIRMED',
        balanceBeforePaise: 0,
        balanceAfterPaise: 0,
        idempotencyKey: `perf-ledger-${i}-${e}`,
        notes: `Synthetic reward ${e + 1}`,
        metadata: { rewardPolicy: 'REDEEMABLE_V1', points: 25 },
        createdAt: new Date(Date.now() - e * 3600 * 1000),
      });
    }
  }
  for (let i = 0; i < ledgerRows.length; i += 1000) {
    await WalletLedgerEntry.insertMany(ledgerRows.slice(i, i + 1000), { ordered: false });
  }

  // Mock push tokens for first 1,000 active users
  const tokenRows = userDocs.slice(0, 1000).map((u, idx) => ({
    userId: u._id,
    token: `MockPushToken[PERF_TOK_${String(idx).padStart(5, '0')}]`,
    platform: 'android',
    environment: 'performance_test',
    active: true,
    pushEnabled: true,
    lastSeenAt: new Date(),
  }));
  await DevicePushToken.insertMany(tokenRows, { ordered: false });

  // Notification history (500 sample records)
  const notifCamp = await NotificationCampaign.create({
    title: 'Perf Welcome Notification',
    body: 'Synthetic notification history seed.',
    type: 'ADMIN_ANNOUNCEMENT',
    status: 'COMPLETED',
    audienceType: 'ALL_ELIGIBLE',
    environment: 'performance_test',
    scheduledFor: new Date(),
    completedAt: new Date(),
    metrics: { audienceCount: 500, inAppCreated: 500, pushAttempted: 0, pushAccepted: 0, pushFailed: 0, invalidTokensCleaned: 0 },
  });
  const notifRows = userDocs.slice(0, 500).map((u, idx) => ({
    userId: u._id,
    campaignId: notifCamp._id,
    dedupeKey: `perf-seed-${idx}`,
    title: 'Perf Welcome Notification',
    body: 'Synthetic notification history seed.',
    type: 'ADMIN_ANNOUNCEMENT',
    deepLink: { screen: 'Notifications' },
    readAt: idx % 2 === 0 ? new Date() : undefined,
    pushStatus: 'SKIPPED_DISABLED',
  }));
  await UserNotification.insertMany(notifRows, { ordered: false });

  const elapsedMs = Date.now() - startedAt;
  console.log(
    JSON.stringify({
      status: 'SEED_COMPLETE',
      db: TARGET_DB,
      users: userDocs.length,
      tasks: tasks.length,
      ledgerEntries: ledgerRows.length,
      mockTokens: tokenRows.length,
      notifications: notifRows.length,
      rootUserId: rootId.toString(),
      elapsedMs,
    })
  );
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
