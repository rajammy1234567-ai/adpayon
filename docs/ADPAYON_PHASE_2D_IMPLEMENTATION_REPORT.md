# ADPAYON — Phase 2D Implementation & Verification Report

## A. Project Identity & Git Status
- **Workspace:** `C:\dev\adpayon`
- **Repository / Branch:** `https://github.com/rajammy1234567-ai/adpayon.git` / `main`
- **Base Commit:** `d1727d319d946382bb4cfa7c8e1676e44c2ad569` (all Phase 2A, 2A+, 2B, 2C, and 2D work remains uncommitted locally)
- **Runtime:** Node.js `v24.23.0`, Expo SDK `58`, Android package `com.adpayon.app`

## B. Implemented Advertiser Features
- Separate advertiser registration, login, session management, and approval lifecycle (`PENDING_APPROVAL`, `ACTIVE`, `REJECTED`, `SUSPENDED`).
- Permanent canonical `Sponsor` identity (`SPN-XXXXXXXXXXXX`) assigned on Admin approval (never matched by display name; prevents claiming another advertiser's Sponsor ID).
- Responsive Advertiser Web Portal served under existing frontend (`/advertiser/*` with isolated `adpayon_advertiser_token`).
- Centralized Admin Advertiser Management (`/advertisers`) with search, approve/reject/suspend, synthetic UAT funding, and immutable ledger inspection.
- Integer-paise advertiser budget accounting strictly separate from customer points balances.
- CSV completion report export with formula-injection neutralization and zero customer PII exposure.

## C. Authentication & Sponsor Identity Design
- **Separate JWT issuer (`apps/api/src/middleware/advertiserAuth.ts`):** `issuer: 'adpayon-advertiser'`, `role: 'ADVERTISER'` — advertiser tokens cannot pass customer (`requireAuth`) or admin (`requireAdmin`) verification.
- **No self-activation / mass assignment:** Registration strictly creates `PENDING_APPROVAL` with zero balances; `PATCH /advertiser/profile` only allows `contactPerson`, `website`, `businessRegNumber`.
- **Canonical Sponsor linking:** Approving an advertiser atomically creates a new `Sponsor` record (with bounded `E11000` retry) or links an explicitly specified unclaimed `Sponsor.sponsorId`. Unique sparse index on `sponsorRef` enforces 1:1 ownership.

## D. Models, Fields, Indexes & Routes
- **`AdvertiserAccount` (`advertiser_accounts`):** `businessName`, `contactPerson`, `mobile`, `email`, `passwordHash` (`select: false`), `website`, `businessRegNumber`, `status`, `rejectionReason`, `suspensionReason`, `approvedAt`, `approvedBy`, `sponsorRef` (immutable), `sponsorId` (immutable), `budgetBalancePaise`, `reservedBudgetPaise`, `spentBudgetPaise`.
  - Indexes: unique `{ mobile: 1 }`, unique sparse `{ email: 1 }`, unique sparse `{ sponsorRef: 1 }`, sparse `{ sponsorId: 1 }`, `{ status: 1, createdAt: -1 }`.
- **`AdvertiserBudgetLedger` (`advertiser_budget_ledger`):** `advertiserId`, `sponsorId`, `entryType`, `amountPaise`, `availableAfterPaise`, `reservedAfterPaise`, `spentAfterPaise`, `campaignId`, `taskId`, `taskCompletionId`, `idempotencyKey`, `reason`, `actorId`, `actorRole`, `isSynthetic`.
  - Indexes: unique `{ idempotencyKey: 1 }`, `{ advertiserId: 1, createdAt: -1, _id: -1 }`, `{ campaignId: 1, createdAt: -1 }`.
- **Advertiser APIs (`/api/advertiser/*`):** `auth/register`, `auth/login`, `me`, `profile`, `dashboard`, `campaigns` (GET/POST), `tasks` (GET/POST), `budget/ledger`, `reports/completions`, `reports/completions/export`.
- **Admin APIs (`/api/admin/advertisers*`):** list/search, `approve`, `reject`, `suspend`, `fund` (synthetic UAT only), `ledger`, `campaigns/:id/approve` (atomic reserve), `campaigns/:id/release-budget`. Demo Admin mutations remain blocked by default allowlist.

## E. Advertiser Portal Screens (`apps/admin/src/pages/AdvertiserPortal.tsx`)
- Sign In / Register (separate token storage)
- Account approval status banner
- Dashboard (real metrics: available/reserved/spent budgets, campaigns, published tasks, completion counts)
- My Campaigns + create draft campaign
- My Tasks + create draft task (automatic permanent `TSK-...`)
- Budget & Ledger history
- Completion Reports + CSV export

## F. Admin Management Functionality (`apps/admin/src/pages/AdvertiserManagement.tsx`)
- Search by business name or `SPN-...`, filter by status
- Approve / Reject / Suspend actions
- Labelled synthetic UAT funding form with `idempotencyKey`
- Live ledger inspection panel
- Quick link to open `/advertiser`

## G. Campaign & Task Approval Workflow
- Advertisers create campaigns and tasks strictly in `DRAFT` status.
- Admin campaign approval atomically reserves the campaign's `advertiserBudgetPaise` (`available -> reserved`) before activating.
- Admin task publication continues reusing Phase 2B idempotent notification hooks.

## H. Budget Accounting & Atomic Enforcement (`apps/api/src/services/advertiser/budgetService.ts`)
- All amounts stored and mutated as integer paise (`Number.isInteger` validated).
- `creditAdvertiserBudget`: idempotent via unique `idempotencyKey`, rolls back on write error.
- `reserveCampaignBudget`: conditional `findOneAndUpdate` asserting `budgetBalancePaise >= amountPaise` (`available -> reserved`), compensating rollback on ledger failure.
- `commitTaskSpend`: conditional check `reservedBudgetPaise >= amountPaise` (`reserved -> spent`), idempotent per `taskCompletionId`.
- `releaseCampaignBudget`: conditional check `reservedBudgetPaise >= amountPaise` (`reserved -> available`).
- **Conservation invariant verified:** `available + reserved + spent === total funded`.

## I. Customer Wallet Integration
- Customer points remain strictly separate from advertiser monetary paise balances.
- Verified concurrent `WalletLedgerEntry` duplicate-key rejection (exactly 1 reward persisted on concurrent identical `idempotencyKey`).

## J. Advertiser Data Isolation
- Every advertiser query filters strictly by `req.advertiser.sponsorRef` or `req.advertiser._id`.
- Completion reports and CSV exports omit customer mobile numbers, emails, and wallet balances.
- Advertiser JWT cannot access Admin or customer APIs.

## K. Automated Integration Test Results (`adpayon_test`)
- `phase2d.test.js`: **6/6 passed, 0 failed, 0 skipped**
  1. Strict JWT issuer isolation between Advertiser and Customer/Admin tokens
  2. Canonical Sponsor ID uniqueness and campaign/task ownership scoping
  3. Idempotent synthetic funding prevents duplicate credits
  4. Concurrent ₹800-vs-₹800 budget reservation race on ₹1,000 balance (1 succeeded, 1 rejected `INSUFFICIENT_ADVERTISER_BUDGET`, never negative)
  5. Full reserve -> idempotent commit spend -> release -> exact conservation invariant (`40,000 + 0 + 10,000 === 50,000`)
  6. Customer wallet idempotency under concurrent duplicate reward writes
- Full regression suite (`phase2b`, `phase2aPlus`, `phase2a`, `referral`, `referral8Level`, `rankPlan`): **29/29 passed, 0 failed, 0 skipped**
- **Combined total: 35/35 passed, 0 failed, 0 skipped** (`42,709 ms`).

## L. Financial Concurrency & Reconciliation Summary
- Closes the Phase 2C gap for concurrent budget reservation, duplicate spend commit, duplicate funding credit, and duplicate customer wallet reward prevention against real MongoDB 7 (`rs0`).

## M. Build Results
- `npm run build:shared`: PASS
- `npm run typecheck:api`: PASS
- `npm run build:api`: PASS
- `npm run --workspace=@adpayon/admin build`: PASS (`tsc && vite build`, 1635 modules)
- `apps/mobile`: `npx tsc --noEmit` PASS
- `npx expo-doctor@latest`: **20/20 checks passed. No issues detected!**
- `git diff --check`: PASS (CRLF/LF warnings only)
- `verify-play-ref-plugin.cjs`: `PLAY_INSTALL_REFERRER_PLUGIN_VERIFY=PASS`

## N. Local UAT URLs
- API: `http://127.0.0.1:5001/api` (`/health` = `200`)
- Admin Advertiser Management: `http://127.0.0.1:5174/advertisers`
- Advertiser Web Portal: `http://127.0.0.1:5174/advertiser`
- Expo Go Mobile Preview: `exp://10.124.24.55:8083`
- MongoDB 7 (`adpayon-test-mongo`): `127.0.0.1:27027` (`rs0`)

## O. Remaining Limitations & Production Prerequisites
- Real advertiser funding/payment gateway collection is NOT enabled (synthetic UAT funding only).
- Local media storage remains ephemeral on Render free tier (object storage recommended before production).
- Real FCM v1 push delivery and Play Store Install Referrer remain pending approved standalone Android build and Firebase credentials.
- 500-VU/1,000-VU capacity testing remains pending production-equivalent staging infrastructure.

## P. Source Changes Summary
- **New:**
  - `apps/api/src/models/{AdvertiserAccount,AdvertiserBudgetLedger}.ts`
  - `apps/api/src/middleware/advertiserAuth.ts`
  - `apps/api/src/services/advertiser/budgetService.ts`
  - `apps/api/src/controllers/advertiser.controller.ts`
  - `apps/api/src/routes/advertiser.routes.ts`
  - `apps/api/tests/phase2d.test.ts`
  - `apps/admin/src/pages/{AdvertiserManagement,AdvertiserPortal}.tsx`
  - `docs/ADPAYON_PHASE_2D_IMPLEMENTATION_REPORT.md`
- **Modified:**
  - `apps/api/src/models/index.ts`, `apps/api/src/{app,server}.ts`, `apps/api/src/services/stagingDemoAdmin.ts`
  - `apps/admin/src/{App,components/layout/AdminLayout,services/api}.tsx|ts`

## Q. Explicit Safety Confirmation
- S-Farmart completely untouched.
- `C:\dev\onxy-globle` untouched.
- No live MongoDB Atlas access or modifications.
- No Render modifications or deployments.
- No Git commit or push, no EAS build.
- No real SMS, push delivery, real financial transactions, or paid infrastructure.
- Existing signing credentials preserved.
- Phase 2E (recharge portal) NOT started.

## Verdict
**PHASE 2D ADVERTISER PORTAL IMPLEMENTED — ISOLATED INTEGRATION VERIFIED**
