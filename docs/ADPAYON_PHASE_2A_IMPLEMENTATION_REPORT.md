# ADPAYON â€” Phase 2A Implementation Report

**Workspace:** `C:\dev\adpayon` (`main`, starting commit `d1727d319d946382bb4cfa7c8e1676e44c2ad569`)
**Status:** Local implementation complete â€” no live Atlas modifications, no Render deploy, no GitHub push, no EAS build.

## 1. Implemented Functionality
- **Permanent Unique Sponsor IDs (`SPN-XXXXXXXXXXXX`):**
  - Added `Sponsor` canonical identity model (`apps/api/src/models/Sponsor.ts`) so multiple campaigns belonging to the same advertiser share one permanent, immutable, non-PII `sponsorId` (distinct from user referral codes/upline `sponsorId`).
  - Added `sponsorRef` and `sponsorId` (both `immutable: true`, non-unique `{ sponsorId: 1, createdAt: -1 }`) to `Campaign` (`apps/api/src/models/Campaign.ts`).
  - Updated `adminTask.controller.ts` (`createCampaign`, `listCampaigns`, `updateCampaign`, `getCampaignDetails`) to auto-generate or link existing `Sponsor`, reject immutable ID edits (`400 IMMUTABLE_FIELD`), and support exact `?sponsorId=SPN-...` filtering.
- **Permanent Unique Task IDs (`TSK-XXXXXXXXXXXX`):**
  - Added immutable `taskCode` with partial unique index (`uniq_task_public_code`) on `Task` (`apps/api/src/models/Task.ts`).
  - Updated `adminTask.controller.ts` (`createTask`, `listTasks`, `updateTask`, `getTaskDetails`) to auto-generate unique `taskCode` with bounded duplicate-key (`E11000`) retry, reject `taskCode` edits (`400 IMMUTABLE_FIELD`), support `?taskCode=TSK-...` and `?sponsorId=SPN-...` filtering, and support lookup by exact `taskCode` or ObjectId.
  - Updated `userTask.controller.ts` to return `taskCode` in task assignment/status responses (backwards compatible).
- **8-Level Referral Tree Completion:**
  - Updated `getTreeChildren` in `apps/api/src/controllers/referral.controller.ts` to replace hardcoded `totalDownlineCount: 0` with **1 single batched aggregation** using `$addToSet` (zero N+1 queries, cycle-safe unique counting).
  - Integrated existing `RankPolicy` + `evaluateAllRanks` from `@adpayon/shared` to return `rank` and `rankLabel` without exposing `pointsBalance` or full mobile numbers.
  - Enforced server-side depth cap (`MAX_REFERRAL_LEVELS = 8`) without an extra DB lookup.
  - Updated `ReferralTreeNode` in `packages/shared/src/types/index.ts` and `MyTeamScreen.tsx` to display `rankLabel`, `directReferralsCount`, and `totalDownlineCount`.
- **Safe Migration & Backfill Script (`apps/api/src/scripts/migratePublicIds.ts`):**
  - Dry-run by default; `--apply` strictly requires `--confirm-db=<exact MONGODB_DB_NAME>`.
  - Cursor-based batches, preflight duplicate/ambiguous-advertiser audit, never merges by display name, conditional atomic updates, idempotent & resumable, zero `syncIndexes()` calls.
- **Admin Panel Integration:**
  - `Campaigns.tsx`: displays copyable `SPN-...` badge and searches by Sponsor ID.
  - `Tasks.tsx`: displays copyable `TSK-...` and `SPN-...` badges and searches by Task ID / Sponsor ID.

## 2. Database Indexes Prepared (Non-Destructive Partial Unique)
- `sponsors`: `{ sponsorId: 1 }` (`unique: true`, `partialFilterExpression: { sponsorId: { $type: 'string' } }`, `name: 'uniq_sponsor_public_id'`), `{ status: 1, createdAt: -1 }`.
- `campaigns`: `{ sponsorId: 1, createdAt: -1 }`, `{ sponsorRef: 1, status: 1 }` (non-unique so shared advertisers share one `sponsorId`).
- `tasks`: `{ taskCode: 1 }` (`unique: true`, `partialFilterExpression: { taskCode: { $type: 'string' } }`, `name: 'uniq_task_public_code'`).

## 3. Migration Rollout Commands (Do Not Run Against Live Without Approval)
1. **Preflight / Dry-run:**
   ```powershell
   node apps/api/dist/src/scripts/migratePublicIds.js
   ```
2. **Verify Indexes (read-only):**
   ```powershell
   node apps/api/dist/src/scripts/migratePublicIds.js --verify-indexes
   ```
3. **Explicit Apply (after backup & preflight review):**
   ```powershell
   node apps/api/dist/src/scripts/migratePublicIds.js --apply --confirm-db=adpayon_client_staging --batch-size=100
   ```
4. **Rollback:** Never delete already-published permanent `sponsorId`/`taskCode` values; revert application code if needed while keeping additive fields intact.

## 4. Remaining Limitations
- Isolated `adpayon_test` MongoDB cluster is unreachable from this local machine; DB-backed integration tests in `phase2a.test.ts` and `customSmsGateway.test.ts` remain skipped and must be run once Atlas test DB access or a local MongoDB instance is available.
- Live migration and Render deployment remain pending explicit owner approval.

## 5. Final Closure Updates (2026-12-14)
- **Admin Referral Tree Completed:** Upgraded `adminReferral.controller.ts` (`getAdminUserReferralNetwork`) with batched `$addToSet` `totalDownlineCount` and `RankPolicy`/`evaluateAllRanks` (`rank`, `rankLabel`), and upgraded `ReferralManagement.tsx` with expandable Level 1â€“8 member rows (name, masked mobile, rank label, direct referrals, total team count, status).
- **Expo Doctor Resolved:** Patched `expo` to `~58.1.3` â€” `npx expo-doctor@latest` now passes **20/20 checks**.
- **Final Verification Totals:**
  - `build:shared`, `typecheck:api`, `build:api`, `@adpayon/admin` build, mobile `tsc --noEmit`, `git diff --check`: **ALL EXIT 0**.
  - `node --test` (9 suites): **52 total | 41 passed | 0 failed | 11 skipped** (DB-backed integration tests skipped because Docker Desktop daemon is not running and no local `mongod` / `adpayon_test` Atlas access is available on this machine).

## 6. Final Database Verification Attempt (2026-12-14)
- **Docker Desktop (`docker-desktop` WSL2):** Installed at `C:\Users\hi\AppData\Local\Programs\DockerDesktop\Docker Desktop.exe`, WSL2 state is `Stopped`. Launching non-interactively did not bring up `npipe:////./pipe/dockerDesktopLinuxEngine`.
- **Disposable `mongodb-memory-server@12.0.0` (scratch only, `C:\dev\adpayon\package.json` untouched):** Downloaded `mongod.exe`, exited with code `3221225785` (`vc_redist` / runtime DLL missing on host).
- **Result:** Did **not** fall back to live Atlas. All 11 DB-backed integration tests remain **SKIPPED** (41 passed, 0 failed, 11 skipped). Zero live Atlas connections, zero live writes, zero index changes.
- **Unblock Command (after starting Docker Desktop GUI interactively):**
  ```powershell
  docker run -d --name adpayon-test-mongo -p 127.0.0.1:27027:27017 mongo:7 --replSet rs0 --bind_ip_all
  docker exec adpayon-test-mongo mongosh --eval "rs.initiate()"
  $env:APP_ENV='test'; $env:MONGODB_DB_NAME='adpayon_test'; $env:MONGODB_URI='mongodb://127.0.0.1:27027/adpayon_test?replicaSet=rs0&directConnection=true'
  cd C:\dev\adpayon\apps\api
  node --test --test-concurrency=1 dist/tests/phase2a.test.js dist/tests/customSmsGateway.test.js dist/tests/otp.test.js dist/tests/stagingDemoAdmin.test.js dist/tests/rankPlan.test.js dist/tests/referral.test.js dist/tests/referral8Level.test.js dist/tests/password.test.js dist/tests/env.test.js
  ```

## 7. Real MongoDB Replica-Set Verification (2026-12-14)
- **Container:** `adpayon-test-mongo` (`mongo:7`, `127.0.0.1:27027:27017`, replica set `rs0`, status `PRIMARY`). S-Farmart containers remained completely untouched.
- **Full 9-Suite Regression Totals:** **52 total | 52 passed | 0 failed | 0 skipped** (all 11 previously skipped DB-backed tests executed and passed against `adpayon_test`).
- **Real-DB Phase 2A Defect Caught & Fixed:** `migratePublicIds.ts` originally called Mongoose `updateOne()`, which silently stripped `immutable: true` fields (`sponsorId`, `sponsorRef`, `taskCode`). Updated to conditional atomic `Campaign.collection.updateOne(...)` and `Task.collection.updateOne(...)` so backfill populates missing IDs while `immutable: true` remains enforced for normal writes.
- **All 7 Real-DB Phase 2A Checks:** PASS (`uniq_sponsor_public_id` `E11000`, shared `sponsorId` across campaigns, `uniq_task_public_code` `E11000` + immutability, 10 concurrent task IDs unique, migration dry-run 0 writes, apply & ambiguous/invalid guards, second-run idempotency = 0 updates).
- **Verdict:** **PHASE 2A VERIFIED â€” READY FOR LOCAL MANUAL UAT**

## 8. Phase 2A+ â€” Automatic Referral Attribution & Refer and Earn (2026-12-14)
- **Backend Referral Links & App Links:**
  - `apps/api/src/routes/referralLink.routes.ts` mounted at `/` in `apps/api/src/app.ts`:
    - `GET /r/:code` â€” zero-PII landing page (masked inviter name only), `adpayon://r/<code>` deep-link button, copy-code APK sideload fallback, safe install button strictly from `PLAY_STORE_URL` or `APPROVED_APK_DOWNLOAD_URL` (no open redirects).
    - `GET /.well-known/assetlinks.json` â€” Android App Links descriptor for `ANDROID_PACKAGE_NAME` (`com.adpayon.app`), returns `[]` until `ANDROID_ASSETLINKS_SHA256` fingerprints are set.
    - `buildPersonalReferralLink()` in `referral.controller.ts` using `PUBLIC_REFERRAL_BASE_URL` (fallback `PUBLIC_OFFER_ORIGIN`).
  - `apps/api/src/config/env.ts` â€” added optional `PUBLIC_REFERRAL_BASE_URL`, `ANDROID_PACKAGE_NAME`, `PLAY_STORE_URL`, `APPROVED_APK_DOWNLOAD_URL`, `ANDROID_ASSETLINKS_SHA256`.
- **Mobile Deep-Link Attribution (Zero New Dependencies):**
  - `apps/mobile/src/services/referralAttribution.ts` â€” uses React Native built-in `Linking` + `expo-secure-store` with 30-day TTL and strict **first-touch conflict policy** (never overwrites first valid captured code). Includes mockable `IInstallReferrerProvider` interface with safe Expo Go no-op adapter (`UNAVAILABLE_IN_EXPO_GO`).
  - `apps/mobile/src/navigation/RootNavigator.tsx` â€” captures cold-start and warm-launch URLs.
  - `apps/mobile/src/screens/auth/SignupScreen.tsx` â€” auto-fills & locks captured referral code (`editable={false}`) with confirmation message; manual entry fallback only when no attribution exists; clears after successful signup.
  - `apps/mobile/src/screens/team/MyTeamScreen.tsx` â€” added **Telegram** share button (with native Share sheet fallback) alongside WhatsApp, Copy Code, and Copy Link.
- **Verification Status:**
  1. Source implementation complete: **YES**
  2. Local backend integration verified: **YES** (`36/36 PASS`, `0` fail, `0` skip across `phase2aPlus`, `phase2a`, `referral`, `referral8Level`, `rankPlan`, `customSmsGateway`; live `/r/UATROOT1` & `/.well-known/assetlinks.json` verified on port `5001`).
  3. Builds & Expo Doctor: `build:shared`, `typecheck:api`, `build:api`, `@adpayon/admin` build, mobile `tsc --noEmit`, `git diff --check`, and `expo-doctor` (`20/20 passed`) all exit `0`.
  4. Real Google Play Install Referrer attribution: **PENDING** (cannot be verified in Expo Go; requires standalone Android APK/AAB on Play testing track).
  5. Direct APK sideload fallback: Supported by reopening the `/r/:code` link or copying code on the landing page.
  6. Production configuration pending: `PUBLIC_REFERRAL_BASE_URL` domain, `ANDROID_ASSETLINKS_SHA256` release signing fingerprint, and `PLAY_STORE_URL` / `APPROVED_APK_DOWNLOAD_URL`.

## 9. Automatic Referral Install Attribution Completion (Android Native Play Install Referrer)

### Summary of changes
- **Native Android module & Expo config plugin:**
  - `apps/mobile/plugins/native/PlayInstallReferrerModule.kt` (`package com.adpayon.app`, wraps official Google Play `InstallReferrerClient`, `AtomicBoolean` single-settle guard, always closes connection via `endConnection()`, returns `{ status, referrerUrl, clickTimestampSeconds, installBeginTimestampSeconds, googlePlayInstant, error? }`).
  - `apps/mobile/plugins/native/PlayInstallReferrerPackage.kt` (ReactPackage registration).
  - `apps/mobile/plugins/withPlayInstallReferrer.js` (registered in `apps/mobile/app.json`; copies Kotlin sources into `config.android.package` path rewriting the `package` declaration, adds `implementation 'com.android.installreferrer:installreferrer:2.2'` to `app/build.gradle`, registers `PlayInstallReferrerPackage()` in `MainApplication.kt` with explicit import safeguard, and adds `android:autoVerify="true"` HTTPS `/r/` intent filter when `EXPO_PUBLIC_REFERRAL_DOMAIN` is set).
- **Mobile attribution & recovery:**
  - `apps/mobile/src/services/referralAttribution.ts`: wires `NativePlayInstallReferrerProvider` (`NativeModules.PlayInstallReferrer`), marks `adpayon_play_referrer_done_v1` only on terminal statuses (`OK` or `FEATURE_NOT_SUPPORTED`) so transient errors (`SERVICE_UNAVAILABLE`, `DISCONNECTED`, `ERROR`) remain retryable, and preserves the Expo Go-safe fallback (`UNAVAILABLE_IN_EXPO_GO`).
  - `apps/mobile/src/screens/auth/SignupScreen.tsx`: clears pending auto-attribution and unlocks the referral input on server `INVALID_SPONSOR` rejection so users can clear or enter another code cleanly.
- **Backend Play Store install URL:**
  - `apps/api/src/routes/referralLink.routes.ts`: added `buildPlayStoreInstallUrl(baseUrl, referralCode)` (preserves existing query params, URL-encodes `referrer=ref%3D<CODE>%26utm_source%3Dreferral`, rejects non-HTTPS/embedded creds/malformed codes) and wired it into `GET /r/:code`.
  - `apps/api/tests/phase2aPlus.test.ts`: added test #5 verifying encoding, query-param preservation, and insecure URL rejection.

### Verification results
- Config plugin mod compilation (`verify-play-ref-plugin.cjs`, Node `v24.23.0`): `PLAY_INSTALL_REFERRER_PLUGIN_VERIFY=PASS`.
- `npm run build:shared`, `npm run typecheck:api`, `npm run build:api`: PASS (exit 0).
- `apps/mobile`: `npx tsc --noEmit` PASS; `npx expo-doctor@latest` **20/20 checks passed**.
- `git diff --check`: PASS (only CRLF/LF warnings).
- Isolated `adpayon_test` suite (`phase2aPlus`, `phase2a`, `referral`, `referral8Level`, `rankPlan`): **22/22 passed, 0 failed, 0 skipped**.
- Local API daemon restarted on `http://0.0.0.0:5001` (`adpayon_sandbox`).

### Current status & remaining external gates
- **Native source complete:** Verified via `compileModsAsync` mod compilation.
- **Backend integration verified:** Verified against isolated `adpayon_test`.
- **Real Google Play install verification:** Pending an approved standalone Android build and Play testing track.
- **Production App Links domain verification:** Pending `EXPO_PUBLIC_REFERRAL_DOMAIN`, `PUBLIC_REFERRAL_BASE_URL`, `ANDROID_ASSETLINKS_SHA256`, and `PLAY_STORE_URL` configuration.
- **Boundaries respected:** S-Farmart, `C:\dev\onxy-globle`, live Atlas, and live Render untouched; no Git commit/push, deploy, or EAS build executed.
