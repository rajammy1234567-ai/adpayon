# ADPAYON — Phase 2C Implementation & Performance Report

## A. Project Identity & Git Status
- **Workspace:** `C:\dev\adpayon`
- **Repository / Branch:** `https://github.com/rajammy1234567-ai/adpayon.git` / `main`
- **Base Commit:** `d1727d319d946382bb4cfa7c8e1676e44c2ad569` (all Phase 2A, 2A+, 2B, and 2C changes remain uncommitted locally)
- **Runtime:** Node.js `v24.23.0`, Expo SDK `58`, Android package `com.adpayon.app`

## B. Actual Bottlenecks Identified
1. **`wallet.controller.ts` `computeUserBalance()`:** Sequentially queried all `WalletLedgerEntry` and `TaskCompletion` rows as full hydrated Mongoose documents with no field projection on every `/api/wallet/summary` request.
2. **`wallet.controller.ts` `getWalletTransactions()`:** Missing `.lean()`, field projection, and deterministic secondary `_id: -1` sort tie-breaker.
3. **`rank.controller.ts` `getMyRankProgress()` (correctness + perf bug):** Queried legacy non-existent fields `{ referredBy }` and `{ referralPath }` instead of `{ sponsorId }` and `{ ancestors }`, causing zero counts and unindexed scans.
4. **`referral.controller.ts` `getReferralSummary()`:** Performed redundant `User.findById(userId)` (already attached to `req.user`) and hydrated full sponsor document.
5. **Missing compound indexes:** `{ ancestors: 1, status: 1 }` on `User` and `{ userId: 1, status: 1 }` on `TaskCompletion`.
6. **`adminTask.controller.ts`:** Referenced `(task as any).taskId || (task as any).publicTaskId` instead of `task.taskCode`.
7. **Unverified dev-mode pool cap & local hardware constraint:** Dev `maxPoolSize=10` (vs `50` in production) on a shared 4-CPU / 7.63 GB RAM (`0.37 GB` free) local host running Docker Desktop + WSL2 + existing local daemons.

## C. Optimizations Implemented
- **Parallel lean balance computation (`wallet.controller.ts`):** `Promise.all` + `.lean()` + minimal field projections (`status entryType amountPaise pointsEquivalent metadata referenceEntity referenceId` and `_id rewardPoints`).
- **Optimized transaction history (`wallet.controller.ts`):** `.lean()` + field projection + stable `{ createdAt: -1, _id: -1 }` sort.
- **Rank progress fix + safe policy cache (`rank.controller.ts`, `utils/boundedCache.ts`):** Fixed query fields to `{ sponsorId }` and `{ ancestors }`, and added `BoundedTtlCache` (max 64 entries, 30s TTL, in-flight single-flight stampede protection) strictly for low-volatility, non-user-specific policy documents. Never caches auth secrets, wallet balances, task eligibility, or sponsor assignments.
- **Referral summary cleanup (`referral.controller.ts`):** Reused `req.user`, added `.lean()` on sponsor lookup.
- **Compound indexes:** Added `{ ancestors: 1, status: 1 }` on `User` and `{ userId: 1, status: 1 }` on `TaskCompletion`.
- **Fail-closed performance DB guard (`db/mongoose.ts`):** Explicit check asserting `activeDbName === 'adpayon_performance_test'`.
- **Task code fix (`adminTask.controller.ts`):** Fixed `publicTaskId: task.taskCode`.

## D. Modified & Newly Created Files
- **New:**
  - `apps/api/src/utils/boundedCache.ts`
  - `apps/api/src/scripts/perfSeed.ts`
  - `apps/api/src/scripts/perfBenchmark.ts`
  - `docs/ADPAYON_PHASE_2C_IMPLEMENTATION_REPORT.md`
- **Modified:**
  - `apps/api/src/db/mongoose.ts`
  - `apps/api/src/models/User.ts`
  - `apps/api/src/models/TaskCompletion.ts`
  - `apps/api/src/controllers/wallet.controller.ts`
  - `apps/api/src/controllers/rank.controller.ts`
  - `apps/api/src/controllers/referral.controller.ts`
  - `apps/api/src/controllers/adminTask.controller.ts`

## E. Database Query & Index Verification (`explain('executionStats')`)
Executed against `adpayon_performance_test` (6,000 users, 7,500 ledger entries, 500 notifications):

| Query | Winning Stage | Docs Examined | Keys Examined | Returned | Time (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| `users.directActiveCount` | `PROJECTION_SIMPLE` | 572 | 572 | 572 | 22 |
| `users.downlineActiveCount` | `PROJECTION_SIMPLE` | 4,573 | 4,573 | 4,573 | 56 |
| `ledger.userHistory` | `LIMIT` | 15 | 15 | 15 | 19 |
| `notifications.userUnread` | `FETCH` | 0 | 1 | 0 | 1 |
| `completions.userVerified` | `FETCH` | 0 | 0 | 0 | 4 |

Zero `COLLSCAN`s on all 5 high-traffic queries. Future Atlas rollout: apply indexes via additive `createIndexes()` during low-traffic windows; never run `syncIndexes()`.

## F. Wallet & Task Concurrency Protections
- Existing `WalletLedgerEntry` unique `idempotencyKey`, `TaskCompletion` unique `{ taskId, userId, clickId }`, and `taskVerificationMutex` remain intact and verified by regression tests.
- Bounded caching explicitly excludes financial balances, task eligibility, and sponsor relationships.

## G. Notification Scalability Benchmarks (1k / 3k / 6k Recipients)
Executed against `adpayon_performance_test` with `MockPushProvider` and `batchSize=200`:

| Recipients | Active Created | Batches | Push Accepted | Status | Elapsed (ms) | RSS Before → After |
| ---: | ---: | ---: | ---: | --- | ---: | --- |
| 1,000 | 859 | 5 | 859 | `COMPLETED` | 3,804 | 89 → 105 MB |
| 3,000 | 2,573 | 13 | 859 | `COMPLETED` | 5,769 | 106 → 135 MB |
| 6,000 | 5,144 | 26 | 859 | `COMPLETED` | 30,553 | 135 → 91 MB |

Memory stayed strictly bounded across all 26 batches (no unbounded growth).

## H. Synthetic Dataset Details
- Database: `adpayon_performance_test` (strictly isolated from `adpayon_test`, `adpayon_sandbox`, and Atlas).
- Seed duration: `11,650 ms`.
- Contents: `6,000` users (8-level spine + distributed branches, ~15% inactive), `1` sponsor, `1` active campaign, `10` published tasks (`totalCap: 5000`), `7,500` wallet ledger entries, `1,000` mock device push tokens, `500` notification history records.

## I. Controlled HTTP Load-Test Results (Port `5002`, Authenticated Mixed Read Workload)
Workload mix: `/wallet/summary`, `/wallet/transactions?page=1&limit=20`, `/referrals/summary`, `/ranks/catalogue`, `/notifications?page=1&limit=20`, `/notifications/unread-count` with 50 ms think time, using `generateAccessToken` against `adpayon_performance_test`:

| Stage | VUs | Duration | Total Req | RPS | p50 (ms) | p95 (ms) | p99 (ms) | 5xx Errors | 5s Timeouts | Error % |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 50 | 8.24 s | 931 | 112.9 | 364 | 792 | 1,017 | 0 | 0 | 0.00% |
| 2 | 100 | 8.56 s | 1,072 | 125.2 | 709 | 1,375 | 1,627 | 0 | 0 | 0.00% |
| 3 | 300 | 9.97 s | 1,184 | 118.8 | 2,474 | 3,743 | 4,005 | 0 | 0 | 0.00% |
| 4 | 500 | 11.13 s | 1,412 | 126.8 | 3,515 | 4,392 | 4,823 | 0 | 141 | 9.99% |

**Interpretation & Escalation Decision:**
- Throughput plateaued cleanly around **~113–127 RPS** with **zero HTTP 5xx errors** up to 500 VUs.
- Latency exceeded the provisional `< 500 ms` p95 target under sustained concurrent load on this constrained local machine (`4` logical CPUs, `7.63 GB` total RAM, `0.37 GB` free RAM, dev `maxPoolSize=10`, active `pinoHttp` logging).
- At **500 VUs**, client-side 5s timeouts reached **9.99%**. To protect local stability and S-Farmart, **Stage 5 (1,000 VUs) was intentionally NOT executed** on this shared laptop.

## J. Local UAT Status & Cleanup
- Dedicated load-test API on port `5002` **stopped cleanly** after benchmarking.
- Local UAT services preserved: API `http://127.0.0.1:5001/api/health` (`200`), Admin `http://127.0.0.1:5174`, Expo Go `exp://10.124.24.55:8083`, MongoDB 7 `127.0.0.1:27027` (`rs0`).

## K. Regression & Build Results
- `build:api` (`tsc`): PASS
- `git diff --check`: PASS (CRLF/LF warnings only)
- Play Install Referrer plugin check: `PLAY_INSTALL_REFERRER_PLUGIN_VERIFY=PASS`
- Isolated `adpayon_test` regression suite (`phase2b`, `phase2aPlus`, `phase2a`, `referral`, `referral8Level`, `rankPlan`): **29/29 passed, 0 failed, 0 skipped** (`34,311 ms`).

## L. Render & MongoDB Atlas Production Capacity Assessment
- **Verified locally (not production):** Single-node dev process (`maxPoolSize=10`) sustains ~120 RPS on a shared 4-CPU laptop with bounded memory.
- **Render free-tier constraints:** Free tier sleeps on idle (breaks time-sensitive scheduled notifications and causes cold-start spikes) and has constrained CPU/RAM.
- **Recommended minimum production tier (estimate, NOT purchased):**
  - Always-on Node instance (e.g., Render Starter/Standard, ≥1 CPU / 1–2 GB RAM) with `MONGODB_MAX_POOL_SIZE=50`.
  - Dedicated MongoDB Atlas M10+ (or equivalent dedicated cluster) for 300–500 concurrent users and 4,000–6,000 registered users with predictable IOPS and connection limits.
  - Note: Local benchmarks do NOT guarantee production capacity; re-run load testing against an isolated staging environment mirroring production tiers before launch.

## M. Remaining Limitations & Security Notes
- Existing HTTP-only `CustomGatewaySmsProvider` (`88.198.65.19/v2/sendSMS`) remains a known plaintext-transport risk; migrate to HTTPS/VPN and rotate credentials before public launch.
- `BoundedTtlCache` is process-local (updates propagate across multiple instances within 30s TTL).
- `auth.middleware.ts` still hydrates full `User` document on every authenticated request (future micro-optimization opportunity with `.lean()` after verifying callers).
- Real FCM v1 push delivery and Play Store Install Referrer remain pending approved standalone Android build and Firebase credentials.

## N. Reproducible Commands
```powershell
# Seed 6,000 synthetic users into adpayon_performance_test
$env:NODE_ENV='development'; $env:APP_ENV='development'; $env:MONGODB_DB_NAME='adpayon_performance_test'
$env:MONGODB_URI='mongodb://127.0.0.1:27027/adpayon_performance_test?replicaSet=rs0&directConnection=true'
node apps/api/dist/src/scripts/perfSeed.js

# Explain & notification fan-out (1k/3k/6k)
$env:PUSH_PROVIDER='mock'
node apps/api/dist/src/scripts/perfBenchmark.js explain
node apps/api/dist/src/scripts/perfBenchmark.js fanout

# HTTP load stages (requires isolated server on 5002)
$env:PERF_API_BASE='http://127.0.0.1:5002/api'
node apps/api/dist/src/scripts/perfBenchmark.js http
```

## O. Explicit Safety Confirmation
- S-Farmart completely untouched (no container, DB, volume, network, source, or port `8081` changes).
- `C:\dev\onxy-globle` untouched.
- No live MongoDB Atlas access or modifications.
- No live Render load testing or modifications.
- No Git commit or push, no deployment, no EAS build.
- No real SMS, push delivery, real financial transactions, or paid infrastructure.
- Phase 2D/2E not started.

## Verdict
**PHASE 2C OPTIMIZATION COMPLETE — CAPACITY LIMITATIONS IDENTIFIED**
