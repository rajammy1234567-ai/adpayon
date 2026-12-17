# ADPAYON — Release Readiness Checklist

## Source & Local Verification (Complete)
- [x] Phase 2A — Permanent Sponsor IDs (`SPN-...`), Task IDs (`TSK-...`), 8-level referral tree, dry-run migration utility
- [x] Phase 2A+ — Automatic referral attribution, Play Store `referrer` URL encoding, native `PlayInstallReferrer` module & config plugin
- [x] Phase 2B — Push notification provider abstraction, MongoDB lease scheduler, notification center, Admin management, domain event hooks
- [x] Phase 2C — Lean wallet/referral queries, `rank.controller.ts` legacy field fix, compound indexes, `BoundedTtlCache`, 1k/3k/6k fan-out & 50–500 VU local benchmarks
- [x] Phase 2D — Isolated Advertiser auth, canonical Sponsor linking, integer-paise budget ledger, Admin & Advertiser portals
- [x] Phase 2E — Provider-ready mobile recharge state machine, fail-closed/mock providers, atomic reservation/settlement/refund, Admin & Mobile UIs
- [x] Phase 2F — Atomic `reviewCompletion` approval claim, automatic advertiser `commitTaskSpend` settlement, full E2E test, additive sandbox UAT dataset, Android JS export (5.3 MB)

## External Production Gates (Pending Owner Action)
- [ ] **Git & Deployment Approval:** Review uncommitted diff in `C:\dev\adpayon`, commit, push, and deploy to Render API & Admin Static Site.
- [ ] **Database Migration & Indexes:** Back up `adpayon_client_staging`, run `migratePublicIds.ts` (dry-run → explicit `--apply`), and apply additive `createIndexes()`. Never run `syncIndexes()`.
- [ ] **SMS Gateway Security:** Migrate `CustomGatewaySmsProvider` (`88.198.65.19/v2/sendSMS`) to HTTPS/VPN and rotate API credentials before public launch.
- [ ] **Firebase / FCM v1 Push:** Provision `google-services.json` and FCM v1 service-account credentials via EAS Secrets; set `PUSH_PROVIDER=expo_fcm`, `EXPO_PUSH_ENABLED=true`.
- [ ] **Android App Links & Play Referrer:** Configure `EXPO_PUBLIC_REFERRAL_DOMAIN`, `PUBLIC_REFERRAL_BASE_URL`, `ANDROID_ASSETLINKS_SHA256`, and `PLAY_STORE_URL`; verify Play Install Referrer in an approved standalone build on a Play testing track.
- [ ] **Commercial Recharge Provider:** Select aggregator, sign commercial agreement, fund float wallet, implement live adapter & callback signature verification, then enable `RECHARGE_ENABLED=true`.
- [ ] **Advertiser Real Funding & Media Storage:** Replace synthetic UAT funding with approved payment gateway/invoicing and move local media uploads to durable object storage.
- [ ] **Production Infrastructure Capacity:** Upgrade Render from free tier (always-on avoids scheduler sleep) to Starter/Standard (`MONGODB_MAX_POOL_SIZE=50`) and MongoDB Atlas to M10+; re-run 500/1,000 VU load tests on production-equivalent staging.
- [ ] **Standalone EAS Build & QA:** Trigger approved `client-staging` EAS APK build and complete physical Android QA.
