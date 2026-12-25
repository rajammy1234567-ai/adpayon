import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import mongoose, { Types } from 'mongoose';
import { app } from '../src/app';
import {
  AcademyCourse,
  AdminAuditLog,
  Category,
  Offer,
  Offer18ProviderConfig,
  SocialMediaProfile,
  SocialMediaSubmission,
  SocialMediaTask,
  SponsoredBanner,
  User,
  WalletLedgerEntry,
} from '../src/models';
import { Offer18Click } from '../src/models/Offer18Click';
import { createAuthSession } from '../src/services/tokenService';
import { ledgerBalance } from '../src/services/wallet/balance';
import { uploadProofToGridFS } from '../src/services/storage/proofStorage';
import { assertTestDatabaseIsolation, TestOwnershipTracker } from '../src/testUtils/dbIsolation';

// Minimal valid 1x1 PNG buffer
const TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484d52000000010000000108060000001f15c4890000000d49444154789c6360606060000000050001a5f645400000000049454e44ae426082',
  'hex'
);

async function getUserLedgerBalance(userId: Types.ObjectId) {
  const entries = await WalletLedgerEntry.find({ userId }).lean();
  return ledgerBalance(entries as any);
}

describe('Phase 1-3 Integration Tests: Social Proof, Sub-Admin RBAC, Offer18 & Banners/Courses', () => {
  let server: Server;
  let baseUrl: string;
  let isSuiteBlocked = false;
  const tracker = new TestOwnershipTracker();

  let superAdmin: any;
  let superAdminToken: string;
  let scopedSubAdmin: any;
  let scopedSubAdminToken: string;
  let unscopedSubAdmin: any;
  let unscopedSubAdminToken: string;
  let customerA: any;
  let customerAToken: string;
  let customerB: any;
  let customerBToken: string;

  let prevOffer18Config: any = null;
  const createdOfferIds: Types.ObjectId[] = [];
  const createdCategoryIds: Types.ObjectId[] = [];
  const createdSocialTaskIds: Types.ObjectId[] = [];
  const createdSocialSubIds: Types.ObjectId[] = [];
  const createdCourseIds: Types.ObjectId[] = [];
  const createdBannerIds: Types.ObjectId[] = [];
  const createdFileIds: Types.ObjectId[] = [];

  async function req(path: string, opts: { method?: string; token?: string; body?: any } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const contentType = res.headers.get('content-type') || '';
    const json = contentType.includes('application/json') ? ((await res.json()) as any) : null;
    return { status: res.status, json, res };
  }

  before(async () => {
    const isolation = await assertTestDatabaseIsolation();
    if (!isolation.allowed) {
      isSuiteBlocked = true;
      console.warn(`\n[BLOCKED] phase123: ${isolation.reason}\n`);
      return;
    }

    await Promise.all([
      User.createIndexes(),
      SocialMediaTask.createIndexes(),
      SocialMediaSubmission.createIndexes(),
      SocialMediaProfile.createIndexes(),
      Offer.createIndexes(),
      Offer18Click.createIndexes(),
      Offer18ProviderConfig.createIndexes(),
      AcademyCourse.createIndexes(),
      SponsoredBanner.createIndexes(),
      WalletLedgerEntry.createIndexes(),
    ]);

    prevOffer18Config = await Offer18ProviderConfig.findOne({ key: 'offer18' })
      .select('+apiKey +secretKey +postbackSecret')
      .lean();

    const sfx = Math.floor(10000 + Math.random() * 90000);
    superAdmin = await User.create({
      mobile: `+9196${sfx}001`,
      name: 'Super Admin P123',
      passwordHash: 'hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: `P123SA${sfx}`,
    });
    scopedSubAdmin = await User.create({
      mobile: `+9196${sfx}002`,
      name: 'Scoped SubAdmin P123',
      passwordHash: 'hash',
      role: 'SUB_ADMIN',
      subAdminPermissions: ['SOCIAL_MEDIA_REVIEW', 'SOCIAL_MEDIA_VIEW'],
      status: 'ACTIVE',
      referralCode: `P123SB${sfx}`,
    });
    unscopedSubAdmin = await User.create({
      mobile: `+9196${sfx}003`,
      name: 'Unscoped SubAdmin P123',
      passwordHash: 'hash',
      role: 'SUB_ADMIN',
      subAdminPermissions: ['ACADEMY_MANAGE'],
      status: 'ACTIVE',
      referralCode: `P123SU${sfx}`,
    });
    customerA = await User.create({
      mobile: `+9196${sfx}004`,
      name: 'Customer A P123',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `P123CA${sfx}`,
    });
    customerB = await User.create({
      mobile: `+9196${sfx}005`,
      name: 'Customer B P123',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `P123CB${sfx}`,
    });

    [superAdmin, scopedSubAdmin, unscopedSubAdmin, customerA, customerB].forEach((u) =>
      tracker.trackUser(u._id, u.mobile)
    );

    const [sa, ss, us, ca, cb] = await Promise.all([
      createAuthSession(superAdmin._id, 'ADMIN', superAdmin.mobile),
      createAuthSession(scopedSubAdmin._id, 'SUB_ADMIN', scopedSubAdmin.mobile),
      createAuthSession(unscopedSubAdmin._id, 'SUB_ADMIN', unscopedSubAdmin.mobile),
      createAuthSession(customerA._id, 'USER', customerA.mobile),
      createAuthSession(customerB._id, 'USER', customerB.mobile),
    ]);
    superAdminToken = sa.accessToken;
    scopedSubAdminToken = ss.accessToken;
    unscopedSubAdminToken = us.accessToken;
    customerAToken = ca.accessToken;
    customerBToken = cb.accessToken;

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (!isSuiteBlocked) {
      const uids = [
        superAdmin._id,
        scopedSubAdmin._id,
        unscopedSubAdmin._id,
        customerA._id,
        customerB._id,
      ];
      await Promise.all([
        WalletLedgerEntry.deleteMany({ userId: { $in: uids } }),
        Offer18Click.deleteMany({ userId: { $in: uids } }),
        SocialMediaProfile.deleteMany({ userId: { $in: uids } }),
        SocialMediaSubmission.deleteMany({ _id: { $in: createdSocialSubIds } }),
        SocialMediaTask.deleteMany({ _id: { $in: createdSocialTaskIds } }),
        Offer.deleteMany({ _id: { $in: createdOfferIds } }),
        Category.deleteMany({ _id: { $in: createdCategoryIds } }),
        AcademyCourse.deleteMany({ _id: { $in: createdCourseIds } }),
        SponsoredBanner.deleteMany({ _id: { $in: createdBannerIds } }),
        AdminAuditLog.deleteMany({ adminId: { $in: uids } }),
      ]);
      if (createdFileIds.length > 0 && mongoose.connection.db) {
        await mongoose.connection.db
          .collection('proofs.files')
          .deleteMany({ _id: { $in: createdFileIds } })
          .catch(() => {});
        await mongoose.connection.db
          .collection('proofs.chunks')
          .deleteMany({ files_id: { $in: createdFileIds } })
          .catch(() => {});
      }
      if (prevOffer18Config) {
        await Offer18ProviderConfig.replaceOne({ key: 'offer18' }, prevOffer18Config, { upsert: true });
      } else {
        await Offer18ProviderConfig.deleteMany({ key: 'offer18' });
      }
      await tracker.safeCleanup();
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  it('Phase 1: Enforces proof access scoping, resubmission loop, duplicate/concurrent approval prevention, and unfunded demo guard', async (t) => {
    if (isSuiteBlocked) return t.skip('Isolated DB check blocked');

    // Upload a valid screenshot for customerA
    const uploaded = await uploadProofToGridFS(TINY_PNG, 'ig-proof.png', customerA._id.toString());
    createdFileIds.push(new Types.ObjectId(uploaded.fileId));

    // Super Admin creates a funded social task (+30 PTS); Sub-Admin without SOCIAL_MEDIA_MANAGE gets 403
    const deniedTaskCreate = await req('/api/admin/social-media/tasks', {
      method: 'POST',
      token: scopedSubAdminToken,
      body: {
        title: 'Unauthorized Create',
        platform: 'INSTAGRAM',
        actionType: 'FOLLOW',
        targetUrl: 'https://instagram.com/adpayon',
      },
    });
    assert.equal(deniedTaskCreate.status, 403);

    const fundedCreate = await req('/api/admin/social-media/tasks', {
      method: 'POST',
      token: superAdminToken,
      body: {
        title: 'Verified Funded IG Campaign',
        platform: 'INSTAGRAM',
        actionType: 'FOLLOW',
        targetUrl: 'https://instagram.com/adpayon',
        isFundedReward: true,
        rewardPoints: 30,
        status: 'ACTIVE',
      },
    });
    assert.equal(fundedCreate.status, 201);
    const fundedTaskId = fundedCreate.json.data.task.id;
    createdSocialTaskIds.push(new Types.ObjectId(fundedTaskId));

    // Unfunded demo task cannot hold funded rewardPoints > 0 (defaults / resets to 0)
    const demoCreate = await req('/api/admin/social-media/tasks', {
      method: 'POST',
      token: superAdminToken,
      body: {
        title: '[DEMO] Social Practice Task',
        platform: 'YOUTUBE',
        actionType: 'SUBSCRIBE',
        targetUrl: 'https://youtube.com/@adpayon',
        isFundedReward: false,
        rewardPoints: 50,
        status: 'ACTIVE',
      },
    });
    assert.equal(demoCreate.status, 201);
    assert.equal(demoCreate.json.data.task.rewardPoints, 0);
    assert.equal(demoCreate.json.data.task.isFundedReward, false);
    createdSocialTaskIds.push(new Types.ObjectId(demoCreate.json.data.task.id));

    // Customer A submits proof for funded task -> PENDING
    const subRes = await req('/api/social-media/submissions', {
      method: 'POST',
      token: customerAToken,
      body: {
        taskId: fundedTaskId,
        socialHandle: '@cust_a',
        proofUrl: 'https://instagram.com/p/demo1',
        proofImageUrl: uploaded.url,
      },
    });
    assert.equal(subRes.status, 201);
    const subId = subRes.json.data.submission.id;
    createdSocialSubIds.push(new Types.ObjectId(subId));

    // Duplicate submission blocked
    const dupRes = await req('/api/social-media/submissions', {
      method: 'POST',
      token: customerAToken,
      body: {
        taskId: fundedTaskId,
        socialHandle: '@cust_a',
        proofImageUrl: uploaded.url,
      },
    });
    assert.equal(dupRes.status, 409);

    // Proof image authorization checks:
    // - Customer A (owner) -> 200
    // - Customer B (unrelated) -> 403
    // - Unscoped Sub-Admin (ACADEMY_MANAGE only) -> 403
    // - Scoped Sub-Admin (SOCIAL_MEDIA_REVIEW) -> 200
    const [ownerImg, otherImg, unscopedImg, scopedImg] = await Promise.all([
      fetch(`${baseUrl}${uploaded.url}`, { headers: { Authorization: `Bearer ${customerAToken}` } }),
      fetch(`${baseUrl}${uploaded.url}`, { headers: { Authorization: `Bearer ${customerBToken}` } }),
      fetch(`${baseUrl}${uploaded.url}`, { headers: { Authorization: `Bearer ${unscopedSubAdminToken}` } }),
      fetch(`${baseUrl}${uploaded.url}`, { headers: { Authorization: `Bearer ${scopedSubAdminToken}` } }),
    ]);
    assert.equal(ownerImg.status, 200);
    assert.equal(otherImg.status, 403);
    assert.equal(unscopedImg.status, 403);
    assert.equal(scopedImg.status, 200);

    // Unscoped Sub-Admin cannot review submission (403)
    const deniedReview = await req(`/api/admin/social-media/submissions/${subId}/review`, {
      method: 'POST',
      token: unscopedSubAdminToken,
      body: { decision: 'APPROVE' },
    });
    assert.equal(deniedReview.status, 403);

    // Scoped Sub-Admin requests resubmission
    const reqResubmit = await req(`/api/admin/social-media/submissions/${subId}/review`, {
      method: 'POST',
      token: scopedSubAdminToken,
      body: {
        decision: 'REQUEST_RESUBMISSION',
        rejectionReason: 'Please ensure full username is visible.',
      },
    });
    assert.equal(reqResubmit.status, 200);
    assert.equal(reqResubmit.json.data.status, 'RESUBMISSION_REQUESTED');

    // Wallet still 0 PTS before approval
    const balBefore = await getUserLedgerBalance(customerA._id);
    assert.equal(balBefore.totalEarnedPoints, 0);

    // Customer A resubmits -> returns to PENDING for verification with RESUBMITTED history entry
    const resubmitCall = await req(`/api/social-media/submissions/${subId}/resubmit`, {
      method: 'PUT',
      token: customerAToken,
      body: {
        socialHandle: '@cust_a_verified',
        proofUrl: 'https://instagram.com/p/demo2',
        proofImageUrl: uploaded.url,
        notes: 'Updated full screenshot',
      },
    });
    assert.equal(resubmitCall.status, 200);
    assert.equal(resubmitCall.json.data.submission.status, 'PENDING');

    // Concurrent approval guard: only 1 succeeds, the other gets 409; total wallet credit is strictly 30 PTS
    const [app1, app2] = await Promise.all([
      req(`/api/admin/social-media/submissions/${subId}/review`, {
        method: 'POST',
        token: scopedSubAdminToken,
        body: { decision: 'APPROVE' },
      }),
      req(`/api/admin/social-media/submissions/${subId}/review`, {
        method: 'POST',
        token: superAdminToken,
        body: { decision: 'APPROVE' },
      }),
    ]);
    const statuses = [app1.status, app2.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    const balAfter = await getUserLedgerBalance(customerA._id);
    assert.equal(balAfter.totalEarnedPoints, 30);
    assert.equal(balAfter.availablePoints, 30);

    // Review history & audit logs populated
    const logsRes = await req('/api/admin/social-media/audit-logs', { token: scopedSubAdminToken });
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.json.data.logs.length >= 2);
  });

  it('Phase 2: Enforces Offer18 disabled behavior, incentivized guard, secret verification, conversion deduplication, reversal & reconciliation', async (t) => {
    if (isSuiteBlocked) return t.skip('Isolated DB check blocked');

    const cat = await Category.create({
      name: `O18 Cat ${Date.now()}`,
      slug: `o18-cat-${Date.now()}`,
      status: 'PUBLISHED',
    });
    createdCategoryIds.push(cat._id);

    // Ensure Offer18 starts disabled
    await Offer18ProviderConfig.findOneAndUpdate(
      { key: 'offer18' },
      { $set: { enabled: false, postbackSecret: '' } },
      { upsert: true }
    );

    const unauthOffer = await Offer.create({
      title: 'Non-Incentive Partner Offer',
      slug: `non-incent-${Date.now()}`,
      categoryId: cat._id,
      description: 'Test non-incentivized offer blocked from click',
      rewardPoints: 100,
      status: 'PUBLISHED',
      verificationMode: 'OFFER18_TRACKED',
      offer18: {
        offerId: '9001',
        trackingUrlTemplate: 'https://partner.example.com/track?aff_click_id={aff_click_id}',
        isIncentivizedAuthorized: false,
      },
      completionConditions: { actionType: 'LINK_VISIT', targetUrl: 'https://partner.example.com' },
    });
    createdOfferIds.push(unauthOffer._id);

    const incentOffer = await Offer.create({
      title: 'Incentivized Partner Offer',
      slug: `incent-${Date.now()}`,
      categoryId: cat._id,
      description: 'Test incentivized-authorized Offer18 offer',
      rewardPoints: 80,
      status: 'PUBLISHED',
      verificationMode: 'OFFER18_TRACKED',
      offer18: {
        offerId: '9002',
        trackingUrlTemplate: 'https://partner.example.com/track?aff_click_id={aff_click_id}',
        clickParamName: 'aff_click_id',
        isIncentivizedAuthorized: true,
        advertiserPayout: 25,
        advertiserCurrency: 'INR',
      },
      completionConditions: { actionType: 'LINK_VISIT', targetUrl: 'https://partner.example.com' },
    });
    createdOfferIds.push(incentOffer._id);

    // Disabled -> click & postback return 503 OFFER18_DISABLED
    const disabledClick = await req(`/api/offers/${incentOffer._id}/offer18/click`, {
      method: 'POST',
      token: customerBToken,
    });
    assert.equal(disabledClick.status, 503);
    assert.equal(disabledClick.json.error.code, 'OFFER18_DISABLED');

    const disabledPostback = await req('/api/webhooks/offer18/postback?aff_click_id=fake&status=approved');
    assert.equal(disabledPostback.status, 503);
    assert.equal(disabledPostback.json.error.code, 'OFFER18_DISABLED');

    // Admin enables Offer18 with valid test credentials & postback secret
    const enableRes = await req('/api/admin/offer18/settings', {
      method: 'PUT',
      token: superAdminToken,
      body: {
        enabled: true,
        accountType: 'AFFILIATE',
        mid: '101',
        affiliateId: '505',
        apiKey: 'test-o18-api-key',
        postbackSecret: 'o18-secret-xyz',
      },
    });
    assert.equal(enableRes.status, 200);
    assert.equal(enableRes.json.data.enabled, true);

    // Non-incentivized offer blocked (403)
    const nonIncentClick = await req(`/api/offers/${unauthOffer._id}/offer18/click`, {
      method: 'POST',
      token: customerBToken,
    });
    assert.equal(nonIncentClick.status, 403);

    // Authorized incentivized click works -> unique clickId
    const clickRes = await req(`/api/offers/${incentOffer._id}/offer18/click`, {
      method: 'POST',
      token: customerBToken,
    });
    assert.equal(clickRes.status, 201);
    const clickId = clickRes.json.data.clickId;
    assert.ok(clickId && clickRes.json.data.trackingUrl.includes(clickId));

    // Wrong postback secret rejected (403)
    const badSecret = await req(
      `/api/webhooks/offer18/postback?aff_click_id=${clickId}&status=approved&conversion_id=CONV100&secret=wrong`
    );
    assert.equal(badSecret.status, 403);

    // Valid postback credits wallet idempotently (+80 PTS)
    const goodPostback = await req(
      `/api/webhooks/offer18/postback?aff_click_id=${clickId}&status=approved&conversion_id=CONV100&payout=25&secret=o18-secret-xyz`
    );
    assert.equal(goodPostback.status, 200);
    assert.equal(goodPostback.json.data.creditedCoins, 80);

    // Replay / deduplication -> creditedCoins === 0
    const replayPostback = await req(
      `/api/webhooks/offer18/postback?aff_click_id=${clickId}&status=approved&conversion_id=CONV100&payout=25&secret=o18-secret-xyz`
    );
    assert.equal(replayPostback.status, 200);
    assert.equal(replayPostback.json.data.alreadyProcessed, true);
    assert.equal(replayPostback.json.data.creditedCoins, 0);

    const balMid = await getUserLedgerBalance(customerB._id);
    assert.equal(balMid.availablePoints, 80);

    // Reversal / cancellation deducts reward idempotently
    const reversal = await req(
      `/api/webhooks/offer18/postback?aff_click_id=${clickId}&status=reversed&conversion_id=CONV100&secret=o18-secret-xyz`
    );
    assert.equal(reversal.status, 200);
    assert.equal(reversal.json.data.status, 'CANCELLED');
    assert.equal(reversal.json.data.reversed, true);

    const balRev = await getUserLedgerBalance(customerB._id);
    assert.equal(balRev.availablePoints, 0);

    // Reconciliation report reflects CANCELLED count & conversions list
    const recRes = await req('/api/admin/offer18/reconciliation', { token: superAdminToken });
    assert.equal(recRes.status, 200);
    assert.ok(recRes.json.data.reconciliation.CANCELLED.count >= 1);
  });

  it('Phase 3: Orders Academy courses by isFeatured & displayOrder and exposes Home & Sponsored banners', async (t) => {
    if (isSuiteBlocked) return t.skip('Isolated DB check blocked');

    const cLowOrder = await req('/api/admin/academy/courses', {
      method: 'POST',
      token: superAdminToken,
      body: {
        title: 'Priority Course #1',
        description: 'Should appear first on Home Recent Courses',
        category: 'ONBOARDING',
        thumbnailUrl: 'https://adpayon-client-api.onrender.com/api/media/thumb1',
        displayOrder: 1,
        isFeatured: true,
        rewardPoints: 0,
        status: 'PUBLISHED',
        lessons: [{ lessonId: 'L1', title: 'Intro', contentType: 'VIDEO', order: 1 }],
      },
    });
    assert.equal(cLowOrder.status, 201);
    createdCourseIds.push(new Types.ObjectId(cLowOrder.json.data.course.id));

    const cHighOrder = await req('/api/admin/academy/courses', {
      method: 'POST',
      token: superAdminToken,
      body: {
        title: 'Secondary Course #99',
        description: 'Should follow priority course',
        category: 'ONBOARDING',
        displayOrder: 99,
        isFeatured: true,
        rewardPoints: 0,
        status: 'PUBLISHED',
        lessons: [{ lessonId: 'L1', title: 'Part 1', contentType: 'ARTICLE', order: 1 }],
      },
    });
    assert.equal(cHighOrder.status, 201);
    createdCourseIds.push(new Types.ObjectId(cHighOrder.json.data.course.id));

    const coursesList = await req('/api/academy/courses', { token: customerAToken });
    assert.equal(coursesList.status, 200);
    const ids = (coursesList.json.data.courses || []).map((c: any) => c.id);
    assert.ok(
      ids.indexOf(cLowOrder.json.data.course.id) < ids.indexOf(cHighOrder.json.data.course.id)
    );

    const b1 = await SponsoredBanner.create({
      title: 'Test Hero Banner',
      sponsorName: 'ADPAYON Demo',
      headline: 'Purple & Gold Highlight',
      description: 'Verified platform guide',
      ctaText: 'Explore',
      placements: ['HOME_CAROUSEL'],
      mediaType: 'IMAGE',
      imageUrl: '/api/media/test-banner',
      mediaUrl: '/api/media/test-banner',
      destinationType: 'NONE',
      status: 'PUBLISHED',
      active: true,
      displayOrder: 1,
    });
    createdBannerIds.push((b1 as any)._id);

    const bannerRes = await req('/api/banners?placement=HOME_CAROUSEL');
    assert.equal(bannerRes.status, 200);
    assert.ok((bannerRes.json.data || []).some((b: any) => b.title === 'Test Hero Banner'));
  });
});
