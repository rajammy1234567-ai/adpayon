import mongoose from 'mongoose';
import { generateAccessToken } from '../services/tokenService';
import {
  DevicePushToken,
  NotificationCampaign,
  TaskCompletion,
  User,
  UserNotification,
  WalletLedgerEntry,
} from '../models';
import {
  MockPushProvider,
  setPushProviderOverride,
} from '../services/notifications/pushProvider';
import {
  claimNextDueCampaign,
  processClaimedCampaign,
} from '../services/notifications/notificationWorker';

const PERF_URI =
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27027/adpayon_performance_test?replicaSet=rs0&directConnection=true';
const TARGET_DB = 'adpayon_performance_test';
const API_BASE = process.env.PERF_API_BASE || 'http://127.0.0.1:5002/api';
const JWT_SECRET =
  process.env.JWT_ACCESS_SECRET || 'adpayon_perf_jwt_access_secret_32chars_min';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Number(sorted[idx].toFixed(2));
}

async function runExplainChecks(rootUserId: mongoose.Types.ObjectId) {
  await Promise.all([
    User.createIndexes(),
    TaskCompletion.createIndexes(),
    WalletLedgerEntry.createIndexes(),
    UserNotification.createIndexes(),
    DevicePushToken.createIndexes(),
    NotificationCampaign.createIndexes(),
  ]);

  const explainSummary = async (label: string, promise: Promise<any>) => {
    const res = await promise;
    const stats = res.executionStats || {};
    const stage = res.queryPlanner?.winningPlan?.stage || res.queryPlanner?.winningPlan?.inputStage?.stage || 'UNKNOWN';
    return {
      query: label,
      stage,
      totalDocsExamined: stats.totalDocsExamined ?? -1,
      totalKeysExamined: stats.totalKeysExamined ?? -1,
      nReturned: stats.nReturned ?? -1,
      executionTimeMillis: stats.executionTimeMillis ?? -1,
    };
  };

  return Promise.all([
    explainSummary(
      'users.directActiveCount',
      User.find({ sponsorId: rootUserId, status: 'ACTIVE' }).explain('executionStats')
    ),
    explainSummary(
      'users.downlineActiveCount',
      User.find({ ancestors: rootUserId, status: 'ACTIVE' }).explain('executionStats')
    ),
    explainSummary(
      'ledger.userHistory',
      WalletLedgerEntry.find({ userId: rootUserId }).sort({ createdAt: -1 }).limit(20).explain('executionStats')
    ),
    explainSummary(
      'notifications.userUnread',
      UserNotification.find({ userId: rootUserId, readAt: null }).explain('executionStats')
    ),
    explainSummary(
      'completions.userVerified',
      TaskCompletion.find({ userId: rootUserId, status: 'VERIFIED' }).explain('executionStats')
    ),
  ]);
}

async function runFanoutBenchmarks() {
  const mock = new MockPushProvider();
  setPushProviderOverride(mock);
  const results: any[] = [];

  for (const targetCount of [1000, 3000, 6000]) {
    mock.reset();
    const users = await User.find({ role: 'USER' }).select('_id').limit(targetCount).lean();
    const userIds = users.map((u) => u._id);

    const dedupeKey = `perf-fanout-${targetCount}-${Date.now()}`;
    await NotificationCampaign.create({
      title: `Perf Fanout ${targetCount}`,
      body: `Benchmark fanout for ${targetCount} recipients`,
      type: 'ADMIN_ANNOUNCEMENT',
      status: 'SCHEDULED',
      dedupeKey,
      audienceType: 'SELECTED_USERS',
      audienceFilter: { userIds },
      environment: 'performance_test',
      scheduledFor: new Date(Date.now() - 1000),
    });

    const memBeforeMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
    const start = Date.now();
    const claimed = await claimNextDueCampaign(`perf-worker-${targetCount}`);
    if (!claimed) throw new Error(`Failed to claim campaign for ${targetCount}`);
    const res = await processClaimedCampaign(claimed, {
      workerId: `perf-worker-${targetCount}`,
      batchSize: 200,
    });
    const elapsedMs = Date.now() - start;
    const memAfterMb = Math.round(process.memoryUsage().rss / 1024 / 1024);

    results.push({
      recipients: targetCount,
      actualUsers: userIds.length,
      batches: res.batchesProcessed,
      inAppCreated: res.inAppCreated,
      pushAttempted: res.pushAttempted,
      pushAccepted: res.pushAccepted,
      status: res.status,
      elapsedMs,
      rssBeforeMb: memBeforeMb,
      rssAfterMb: memAfterMb,
    });

    // Clean up only benchmark notifications created by this run
    await UserNotification.deleteMany({ dedupeKey });
    await NotificationCampaign.deleteOne({ dedupeKey });
  }

  setPushProviderOverride(null);
  return results;
}

async function runHttpStage(
  concurrency: number,
  durationMs: number,
  tokens: string[]
) {
  const endpoints = [
    '/wallet/summary',
    '/wallet/transactions?page=1&limit=20',
    '/referrals/summary',
    '/ranks/catalogue',
    '/notifications?page=1&limit=20',
    '/notifications/unread-count',
  ];

  const latencies: number[] = [];
  let total = 0;
  let errors = 0;
  let timeouts = 0;
  const endAt = Date.now() + durationMs;
  const startAt = Date.now();

  const worker = async (workerIdx: number) => {
    const token = tokens[workerIdx % tokens.length];
    let step = workerIdx;
    while (Date.now() < endAt) {
      const ep = endpoints[step % endpoints.length];
      step++;
      const t0 = Date.now();
      total++;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(`${API_BASE}${ep}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        clearTimeout(timer);
        await res.arrayBuffer();
        const dt = Date.now() - t0;
        latencies.push(dt);
        if (!res.ok) errors++;
      } catch (err: any) {
        if (err?.name === 'AbortError') timeouts++;
        else errors++;
      }
      // Realistic slight think time (50ms) so VUs != infinite spin
      await new Promise((r) => setTimeout(r, 50));
    }
  };

  await Promise.all(Array.from({ length: concurrency }, (_, i) => worker(i)));
  const elapsedSec = Math.max(0.1, (Date.now() - startAt) / 1000);
  latencies.sort((a, b) => a - b);

  return {
    concurrencyVUs: concurrency,
    durationSec: Number(elapsedSec.toFixed(2)),
    totalRequests: total,
    rps: Number((total / elapsedSec).toFixed(1)),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
    errors,
    timeouts,
    errorRatePct: Number(((errors + timeouts) / Math.max(1, total) * 100).toFixed(2)),
  };
}

async function main() {
  const mode = process.argv[2] || 'all';
  if (!PERF_URI.includes('127.0.0.1:27027') || !PERF_URI.includes(TARGET_DB)) {
    throw new Error(`FAIL-CLOSED: Non-isolated URI rejected: ${PERF_URI}`);
  }
  await mongoose.connect(PERF_URI, { dbName: TARGET_DB });
  const root = await User.findOne({ referralCode: 'PRF00000' }).select('_id').lean();
  if (!root) throw new Error('Run perfSeed.js first.');

  const out: any = { mode, db: TARGET_DB, timestamp: new Date().toISOString() };

  if (mode === 'all' || mode === 'explain') {
    out.explain = await runExplainChecks(root._id);
  }
  if (mode === 'all' || mode === 'fanout') {
    out.fanout = await runFanoutBenchmarks();
  }
  if (mode === 'all' || mode === 'http') {
    const activeUsers = await User.find({ status: 'ACTIVE', role: 'USER' })
      .select('_id role mobile')
      .limit(20)
      .lean();
    const tokens = activeUsers.map((u) =>
      generateAccessToken({
        userId: u._id.toString(),
        role: u.role,
        mobile: u.mobile || '',
      })
    );
    const stages = [50, 100, 300, 500];
    out.httpStages = [];
    for (const vus of stages) {
      const res = await runHttpStage(vus, 8000, tokens);
      out.httpStages.push(res);
      if (res.errorRatePct > 10) {
        out.httpStoppedReason = `Stopped escalation after ${vus} VUs due to ${res.errorRatePct}% error rate.`;
        break;
      }
    }
  }

  console.log(JSON.stringify(out, null, 2));
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
