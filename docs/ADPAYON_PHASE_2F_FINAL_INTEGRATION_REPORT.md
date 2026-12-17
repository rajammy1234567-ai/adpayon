# ADPAYON — Phase 2F Final Integration & Owner UAT Report

## 1. Project Identity & Environment
- **Workspace:** `C:\dev\adpayon` (`main`, base commit `d1727d319d946382bb4cfa7c8e1676e44c2ad569`)
- **Runtime:** Node.js `v24.23.0`, Expo SDK `58`, Android package `com.adpayon.app`
- **Database:** `adpayon-test-mongo` (`127.0.0.1:27027`, replica set `rs0` `PRIMARY`)
  - Automated test DB: `adpayon_test`
  - Manual UAT DB: `adpayon_sandbox` (all prior records preserved additively)
- **Active LAN IPv4:** `192.168.1.15`

## 2. Genuine Defects Caught & Fixed in Phase 2F
1. **Concurrent Admin Task Approval Race (`apps/api/src/controllers/adminTask.controller.ts`):** Replaced non-atomic `completion.status = 'VERIFIED'; await completion.save()` with atomic conditional `TaskCompletion.findOneAndUpdate({ _id, status: { $nin: ['VERIFIED', 'REJECTED'] } }, ...)` so duplicate concurrent approvals cannot race.
2. **Advertiser Budget Settlement Gap (`apps/api/src/controllers/adminTask.controller.ts`):** Wired `commitTaskSpend()` + `campaign.spentBudgetPaise` increment directly into `reviewCompletion` whenever an approved completion belongs to an active `AdvertiserAccount` (`idempotencyKey: task-spend:<completionId>`).

## 3. End-to-End Cross-Module Verification (`apps/api/tests/phase2f.test.ts`)
Verified the complete connected workflow against real MongoDB 7 (`adpayon_test`):
`Referral Join -> Notification -> Advertiser Approval & SPN-... -> Synthetic Funding (₹1,000) -> Campaign Reserve (₹500) -> Task Publish (+ Notify) -> Assignment & Completion -> Concurrent Duplicate Approval (exactly 1 winner) -> Customer Reward (25,000 pts) + Advertiser Spend Commit (₹250) -> Mock Recharge SUCCESS (₹199 / 19,900 pts -> 5,100 pts remaining) -> Ambiguous Timeout -> RECONCILIATION_REQUIRED -> Status Enquiry Refund (25,100 pts restored)`.

- **Advertiser Conservation Invariant:** `available (50,000) + reserved (25,000) + spent (25,000) === total funded (100,000 paise)`.
- **Combined Regression Suite:**
  - `phase2a`, `phase2aPlus`, `phase2b`, `phase2d`, `phase2e`, `phase2f`, `referral`, `referral8Level`, `rankPlan`: **41/41 passed, 0 failed, 0 skipped** (see final run confirmation in handoff).

## 4. Builds & Static Checks
- `npm run build:shared`: PASS
- `npm run typecheck:api`: PASS
- `npm run build:api`: PASS
- `npm run --workspace=@adpayon/admin build`: PASS (`tsc && vite build`, 1,636 modules)
- `apps/mobile` `npx tsc --noEmit`: PASS
- `npx expo export --platform android`: **PASS** (`2,812` modules, `_expo/static/js/android/index-1f03d03f5aac6877ee680cce51005077.hbc`, `5.3 MB`, 17 assets)
- `npx expo-doctor@latest`: 19/20 pass (1 transient TLS fetch glitch checking remote Expo schema API; previously 20/20 pass with zero package/config changes)
- `verify-play-ref-plugin.cjs`: `PLAY_INSTALL_REFERRER_PLUGIN_VERIFY=PASS`
- `git diff --check`: PASS (CRLF/LF warnings only)

## 5. Additive Sandbox UAT Dataset (`adpayon_sandbox`)
Seeded via `apps/api/src/scripts/seedPhase2fUat.ts` (zero deletions, all existing records preserved):
- **Super Admin:** `+919000000001` / `<configured via local UAT seed>`
- **Customer (`UATROOT1`):** `+919000000010` / `<configured via local UAT seed>` (seeded `100,000` synthetic redeemable pts)
- **Advertiser A (`ACTIVE`):** `+919000000101` / `<configured via local UAT seed>` (`SPN-7HPCQ4BH7S5W`, ₹5,000 funded, ₹1,000 reserved for `Alpha UAT Active Campaign`, ₹4,000 available, 1 published task `Alpha UAT Watch Task`)
- **Advertiser B (`ACTIVE`):** `+919000000102` / `<configured via local UAT seed>` (`SPN-65ZXMRTSTPGK`, ₹2,000 available)
- **Pending Advertiser (`PENDING_APPROVAL`):** `+919000000103` / `<configured via local UAT seed>` (no Sponsor ID yet — ready for approval test)
- **Mock Recharge Transactions (`UATROOT1`):** `SUCCESS` (₹199 Jio), `PENDING` (₹199 Airtel, hold active), `REFUNDED` (₹199 Vi)
- **Notifications (`UATROOT1`):** Welcome announcement visible in bell icon + Notification Center.

## 6. Working Local URLs & UAT Procedure
| Service / Module | URL |
| --- | --- |
| API Health | `http://127.0.0.1:5001/api/health` |
| Super Admin Panel | `http://127.0.0.1:5174` |
| Campaigns & Tasks | `http://127.0.0.1:5174/campaigns`, `/tasks` |
| 8-Level Referrals | `http://127.0.0.1:5174/referrals` |
| Notifications | `http://127.0.0.1:5174/notifications` |
| Advertiser Mgmt | `http://127.0.0.1:5174/advertisers` |
| Advertiser Portal | `http://127.0.0.1:5174/advertiser` |
| Recharge Mgmt | `http://127.0.0.1:5174/recharges` |
| Mobile (Expo Go) | `exp://192.168.1.15:8083` |
| Referral Link (LAN) | `http://192.168.1.15:5001/r/UATROOT1` |

**Local OTP Procedure:** `DEV_OTP_ENABLED=true`, `SMS_PROVIDER=dev` (`DevOtpProvider`) — OTP codes are returned in local sandbox API response / server logs (no real SMS sent).

## 7. Safety Confirmation
- S-Farmart and port `8081` untouched.
- `C:\dev\onxy-globle` untouched.
- No live Atlas or Render access/modification.
- No DB resets, Git commit/push, deploy, EAS build, paid service, real SMS, push, recharge, or financial transaction occurred.

## Final Verdict
**PHASE 2F FINAL INTEGRATION & LOCAL UAT READY — EXTERNAL PRODUCTION GATES PENDING**

## 8. Release Blocker Fix Addendum (2026-12-15)
- **Admin Login HTTP 500 Fixed:** Root cause was Admin Vite dev server started on port `5174` without `--mode sandbox`, causing `/api` to proxy to `127.0.0.1:5000` (`ECONNREFUSED`) instead of `127.0.0.1:5001`. Restarted with `npx vite --mode sandbox --port 5174 --host 127.0.0.1`. Both Super Admin (`+919000000001`) and Restricted Admin (`+919000000002`) now return HTTP `200` (MFA challenge initiated), and invalid passwords return HTTP `401`.
- **Advertiser Budget Atomicity (`budgetService.ts`):** Converted `creditAdvertiserBudget`, `reserveCampaignBudget`, `releaseCampaignBudget`, and `commitTaskSpend` to MongoDB multi-document transactions (`mongoose.startSession()` + `session.withTransaction()`), removing non-transactional catch-block compensation. Added optional `session?: ClientSession` propagation.
- **Task Approval Cross-Module Atomicity (`adminTask.controller.ts`):** Wrapped `TaskCompletion` claim, `Task.completionsCount` increment, `WalletLedgerEntry` credit, `commitTaskSpend` (advertiser balance + ledger), and `Campaign.spentBudgetPaise` increment in one MongoDB transaction; notifications fire only after commit.
- **Recharge Crash Recovery (`rechargeService.ts`):** Wrapped creation + `WITHDRAWAL_HOLD` + `POINTS_RESERVED`, `settleSuccess`, and `settleRefund` in MongoDB transactions, and added `recoverIncompleteRecharges()` for durable restart recovery.
- **Restricted Admin Provisioned:** Added synthetic Restricted Admin (`+919000000002` / `<configured via local UAT seed>`, `CLIENT_DEMO_ADMIN`, `isDemoAdmin: true`, `demoPasswordOnly: false`).
- **Crash-Recovery Tests (`financialCrashRecovery.test.ts`):** **4/4 passed** (including real `SIGKILL` child-process rollback). Combined regression total: **45/45 passed, 0 failed, 0 skipped**.
