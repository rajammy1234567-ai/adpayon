import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import mongoose, { Types } from 'mongoose';
import { app } from '../src/app';
import {
  AcademyCourse,
  AcademyEnrollment,
  AdminAuditLog,
  AdvertiserAccount,
  AdvertiserBudgetLedger,
  AppConfig,
  Campaign,
  FinancialLead,
  FinancialProduct,
  LiveMeeting,
  LiveMeetingAttendance,
  MarketingMaterial,
  NotificationCampaign,
  SocialMediaProfile,
  SocialMediaSubmission,
  SocialMediaTask,
  Sponsor,
  SupportTicket,
  Task,
  User,
  WalletLedgerEntry,
} from '../src/models';
import { createAuthSession } from '../src/services/tokenService';
import { creditAdvertiserBudget } from '../src/services/advertiser/budgetService';
import { ledgerBalance } from '../src/services/wallet/balance';
import { assertTestDatabaseIsolation, TestOwnershipTracker } from '../src/testUtils/dbIsolation';

async function getUserLedgerBalance(userId: Types.ObjectId) {
  const entries = await WalletLedgerEntry.find({ userId }).lean();
  return ledgerBalance(entries as any);
}

describe('New Modules & Enhancements E2E Integration Tests (Isolated Test DB)', () => {
  let server: Server;
  let baseUrl: string;
  let isSuiteBlocked = false;
  const tracker = new TestOwnershipTracker();

  let adminUser: any;
  let adminToken: string;
  let leaderUser: any;
  let leaderToken: string;
  let downlineUser: any;
  let downlineToken: string;
  let outsiderUser: any;
  let outsiderToken: string;

  const createdIds = {
    socialTasks: [] as Types.ObjectId[],
    socialSubs: [] as Types.ObjectId[],
    socialProfiles: [] as Types.ObjectId[],
    meetings: [] as Types.ObjectId[],
    meetingAttendances: [] as Types.ObjectId[],
    courses: [] as Types.ObjectId[],
    enrollments: [] as Types.ObjectId[],
    materials: [] as Types.ObjectId[],
    tickets: [] as Types.ObjectId[],
    finProducts: [] as Types.ObjectId[],
    finLeads: [] as Types.ObjectId[],
    advertisers: [] as Types.ObjectId[],
    sponsors: [] as Types.ObjectId[],
    campaigns: [] as Types.ObjectId[],
    tasks: [] as Types.ObjectId[],
    advLedger: [] as Types.ObjectId[],
    notifCampaigns: [] as Types.ObjectId[],
  };

  async function req(path: string, opts: { method?: string; token?: string; body?: any } = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const json = (await res.json()) as any;
    return { status: res.status, json };
  }

  before(async () => {
    const isolation = await assertTestDatabaseIsolation();
    if (!isolation.allowed) {
      isSuiteBlocked = true;
      console.warn(`\n[BLOCKED] newModulesE2E: ${isolation.reason}\n`);
      return;
    }

    await Promise.all([
      User.createIndexes(),
      SocialMediaTask.createIndexes(),
      SocialMediaSubmission.createIndexes(),
      SocialMediaProfile.createIndexes(),
      LiveMeeting.createIndexes(),
      LiveMeetingAttendance.createIndexes(),
      AcademyCourse.createIndexes(),
      AcademyEnrollment.createIndexes(),
      MarketingMaterial.createIndexes(),
      SupportTicket.createIndexes(),
      FinancialProduct.createIndexes(),
      FinancialLead.createIndexes(),
      WalletLedgerEntry.createIndexes(),
    ]);

    const sfx = Math.floor(10000 + Math.random() * 90000);
    adminUser = await User.create({
      mobile: `+9197${sfx}001`,
      name: 'Modules Test Admin',
      passwordHash: 'hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: `NMADM${sfx}`,
    });
    leaderUser = await User.create({
      mobile: `+9197${sfx}002`,
      name: 'Leader Host User',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `NMLDR${sfx}`,
      directReferralsCount: 1,
    });
    downlineUser = await User.create({
      mobile: `+9197${sfx}003`,
      name: 'Downline Member',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      sponsorId: leaderUser._id,
      ancestors: [leaderUser._id],
      referralCode: `NMDWN${sfx}`,
    });
    outsiderUser = await User.create({
      mobile: `+9197${sfx}004`,
      name: 'Outsider Member',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: `NMOUT${sfx}`,
    });

    tracker.trackUser(adminUser._id, adminUser.mobile);
    tracker.trackUser(leaderUser._id, leaderUser.mobile);
    tracker.trackUser(downlineUser._id, downlineUser.mobile);
    tracker.trackUser(outsiderUser._id, outsiderUser.mobile);

    const [aS, lS, dS, oS] = await Promise.all([
      createAuthSession(adminUser._id, adminUser.role, adminUser.mobile),
      createAuthSession(leaderUser._id, leaderUser.role, leaderUser.mobile),
      createAuthSession(downlineUser._id, downlineUser.role, downlineUser.mobile),
      createAuthSession(outsiderUser._id, outsiderUser.role, outsiderUser.mobile),
    ]);
    adminToken = aS.accessToken;
    leaderToken = lS.accessToken;
    downlineToken = dS.accessToken;
    outsiderToken = oS.accessToken;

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
      const testUserIds = [adminUser._id, leaderUser._id, downlineUser._id, outsiderUser._id];
      await Promise.all([
        WalletLedgerEntry.deleteMany({ userId: { $in: testUserIds } }),
        AdminAuditLog.deleteMany({ adminId: adminUser._id }),
        SocialMediaTask.deleteMany({ _id: { $in: createdIds.socialTasks } }),
        SocialMediaSubmission.deleteMany({ userId: { $in: testUserIds } }),
        SocialMediaProfile.deleteMany({ userId: { $in: testUserIds } }),
        LiveMeeting.deleteMany({ createdBy: { $in: testUserIds } }),
        LiveMeetingAttendance.deleteMany({ userId: { $in: testUserIds } }),
        AcademyCourse.deleteMany({ _id: { $in: createdIds.courses } }),
        AcademyEnrollment.deleteMany({ userId: { $in: testUserIds } }),
        MarketingMaterial.deleteMany({ _id: { $in: createdIds.materials } }),
        SupportTicket.deleteMany({ userId: { $in: testUserIds } }),
        FinancialProduct.deleteMany({ _id: { $in: createdIds.finProducts } }),
        FinancialLead.deleteMany({ userId: { $in: testUserIds } }),
        Task.deleteMany({ _id: { $in: createdIds.tasks } }),
        Campaign.deleteMany({ _id: { $in: createdIds.campaigns } }),
        AdvertiserBudgetLedger.deleteMany({ advertiserId: { $in: createdIds.advertisers } }),
        AdvertiserAccount.deleteMany({ _id: { $in: createdIds.advertisers } }),
        Sponsor.deleteMany({ _id: { $in: createdIds.sponsors } }),
        NotificationCampaign.deleteMany({ createdBy: { $in: testUserIds } }),
      ]);
      await tracker.safeCleanup();
    }
    await mongoose.disconnect();
  });

  it('1. Public AppConfig exposes featureFlags and keeps scanDirectEnabled strictly false', async () => {
    if (isSuiteBlocked) return;
    const res = await req('/api/config/public');
    assert.equal(res.status, 200);
    assert.equal(res.json.data.featureFlags.socialMediaEnabled, true);
    assert.equal(res.json.data.featureFlags.academyEnabled, true);
    assert.equal(res.json.data.featureFlags.scanDirectEnabled, false);
  });

  it('2. Social Media Department: campaign budget cap, proof submit, admin approve & idempotent points/streak/badges', async () => {
    if (isSuiteBlocked) return;

    const createRes = await req('/api/admin/social-media/tasks', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Follow ADPAYON Instagram',
        platform: 'INSTAGRAM',
        actionType: 'FOLLOW',
        targetUrl: 'https://instagram.com/adpayon_official',
        rewardPoints: 40,
        budgetPointsTotal: 40,
        badgeTag: 'IG_CHAMP',
        status: 'ACTIVE',
      },
    });
    assert.equal(createRes.status, 201);
    const taskId = createRes.json.data.task.id;
    createdIds.socialTasks.push(new Types.ObjectId(taskId));

    const handleRes = await req('/api/social-media/handles', {
      method: 'PUT',
      token: leaderToken,
      body: { instagram: '@leader_ig' },
    });
    assert.equal(handleRes.status, 200);

    const submitRes = await req('/api/social-media/submissions', {
      method: 'POST',
      token: leaderToken,
      body: {
        taskId,
        socialHandle: '@leader_ig',
        proofImageUrl: '/api/uploads/proof/507f1f77bcf86cd799439011',
      },
    });
    assert.equal(submitRes.status, 201);
    const subId = submitRes.json.data.submission.id;

    // Admin approves -> credits 40 PTS, updates streak & badge, exhausts 40 PTS budget
    const approveRes = await req(`/api/admin/social-media/submissions/${subId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'APPROVE' },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.data.rewardPointsGranted, 40);

    // Double review must be rejected cleanly
    const dupApprove = await req(`/api/admin/social-media/submissions/${subId}/review`, {
      method: 'POST',
      token: adminToken,
      body: { decision: 'APPROVE' },
    });
    assert.equal(dupApprove.status, 409);

    const dash = await req('/api/social-media/dashboard', { token: leaderToken });
    assert.equal(dash.json.data.profile.currentStreakDays, 1);
    assert.equal(dash.json.data.profile.totalApproved, 1);
    assert.ok(dash.json.data.profile.badges.includes('FIRST_SOCIAL_WIN'));
    assert.ok(dash.json.data.profile.badges.includes('IG_CHAMP'));

    const bal = await getUserLedgerBalance(leaderUser._id);
    assert.equal(bal.totalEarnedPoints, 40);
  });

  it('3. Business Promotion: enrollment stays PENDING_APPROVAL until Admin approves & funds budget', async () => {
    if (isSuiteBlocked) return;

    const enroll = await req('/api/business-promotion/enroll', {
      method: 'POST',
      token: outsiderToken,
      body: { businessName: 'Kiran Stores', contactPerson: 'Kiran', website: 'https://kiran.example.com' },
    });
    assert.equal(enroll.status, 201);
    assert.equal(enroll.json.data.advertiser.status, 'PENDING_APPROVAL');
    const advId = new Types.ObjectId(enroll.json.data.advertiser.id);
    createdIds.advertisers.push(advId);

    // Cannot create campaign before admin approval
    const blockedCamp = await req('/api/business-promotion/campaigns', {
      method: 'POST',
      token: outsiderToken,
      body: { name: 'Blocked Camp', advertiserBudgetPaise: 50000 },
    });
    assert.equal(blockedCamp.status, 403);

    // Admin activates advertiser via official approval endpoint (atomically assigns Sponsor + sponsorRef)
    const approveAdv = await req(`/api/admin/advertisers/${advId.toString()}/approve`, {
      method: 'POST',
      token: adminToken,
      body: {},
    });
    assert.equal(approveAdv.status, 200);
    assert.equal(approveAdv.json.data.advertiser.status, 'ACTIVE');
    if (approveAdv.json.data.advertiser.sponsorId) {
      const sp = await Sponsor.findOne({ sponsorId: approveAdv.json.data.advertiser.sponsorId }).lean();
      if (sp) createdIds.sponsors.push(sp._id);
    }

    await creditAdvertiserBudget({
      advertiserId: advId,
      amountPaise: 100000,
      entryType: 'SYNTHETIC_FUNDING',
      idempotencyKey: `TEST_FUND_${advId.toString()}`,
      reason: 'E2E test budget credit',
      actorId: adminUser._id,
    });

    const campRes = await req('/api/business-promotion/campaigns', {
      method: 'POST',
      token: outsiderToken,
      body: { name: 'Store Launch Promo', advertiserBudgetPaise: 25000, reserveBudgetNow: true },
    });
    assert.equal(campRes.status, 201);
    const campId = campRes.json.data.campaign.id;
    createdIds.campaigns.push(new Types.ObjectId(campId));

    const taskRes = await req('/api/business-promotion/tasks', {
      method: 'POST',
      token: outsiderToken,
      body: {
        campaignId: campId,
        title: 'Visit Local Storefront',
        description: 'Review storefront info and submit confirmation.',
        rewardPoints: 15,
      },
    });
    assert.equal(taskRes.status, 201);
    assert.equal(taskRes.json.data.task.status, 'DRAFT');
    createdIds.tasks.push(new Types.ObjectId(taskRes.json.data.task.id));
  });

  it('4. Advanced Live Meetings: downline authorization, weekly recurrence, attendance code & idempotent points', async () => {
    if (isSuiteBlocked) return;

    const scheduledAt = new Date().toISOString();
    const adminMeet = await req('/api/admin/meetings', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Leader Team Weekly Sync',
        agenda: '1. Weekly targets\n2. Support review',
        passcode: '8822',
        platform: 'ZOOM',
        meetingUrl: 'https://us02web.zoom.us/j/9876543210',
        scheduledAt,
        durationMinutes: 60,
        audienceType: 'DOWNLINE',
        hostUserId: leaderUser._id.toString(),
        attendanceCode: 'TEAM50',
        attendanceRewardPoints: 50,
        recurrenceFrequency: 'WEEKLY',
        weeklyOccurrences: 2,
        publishImmediately: true,
        sendAnnouncement: true,
      },
    });
    assert.equal(adminMeet.status, 201);
    assert.equal(adminMeet.json.data.createdCount, 2);
    const meetingId = adminMeet.json.data.meeting.id;

    // Downline user sees it with agenda/passcode; outsider does not!
    const dList = await req('/api/meetings', { token: downlineToken });
    assert.equal(dList.status, 200);
    assert.ok(dList.json.data.meetings.some((m: any) => m.id === meetingId && m.passcode === '8822'));

    const oList = await req('/api/meetings', { token: outsiderToken });
    assert.equal(oList.status, 200);
    assert.ok(!oList.json.data.meetings.some((m: any) => m.id === meetingId));

    // Outsider cannot check in (404 unauthorized), wrong code rejected (400), right code credits 50 PTS
    const unauthCheck = await req(`/api/meetings/${meetingId}/attendance`, {
      method: 'POST',
      token: outsiderToken,
      body: { code: 'TEAM50' },
    });
    assert.equal(unauthCheck.status, 404);

    const badCode = await req(`/api/meetings/${meetingId}/attendance`, {
      method: 'POST',
      token: downlineToken,
      body: { code: 'WRONG' },
    });
    assert.equal(badCode.status, 400);

    const goodCode = await req(`/api/meetings/${meetingId}/attendance`, {
      method: 'POST',
      token: downlineToken,
      body: { code: 'team50' },
    });
    assert.equal(goodCode.status, 201);
    assert.equal(goodCode.json.data.rewardPointsGranted, 50);

    // Duplicate check-in fails cleanly
    const dupCheck = await req(`/api/meetings/${meetingId}/attendance`, {
      method: 'POST',
      token: downlineToken,
      body: { code: 'TEAM50' },
    });
    assert.equal(dupCheck.status, 409);

    // Authorized downline leader can host; outsider without downline cannot
    const outsiderHost = await req('/api/meetings/downline', {
      method: 'POST',
      token: outsiderToken,
      body: {
        title: 'Unauthorized Call',
        platform: 'GOOGLE_MEET',
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        scheduledAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      },
    });
    assert.equal(outsiderHost.status, 403);

    const leaderHost = await req('/api/meetings/downline', {
      method: 'POST',
      token: leaderToken,
      body: {
        title: 'Leader Quick Huddle',
        platform: 'GOOGLE_MEET',
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        scheduledAt: new Date(Date.now() + 3600 * 1000).toISOString(),
      },
    });
    assert.equal(leaderHost.status, 201);

    const balDown = await getUserLedgerBalance(downlineUser._id);
    assert.equal(balDown.totalEarnedPoints, 50);
  });

  it('5. ADPAYON Academy: lesson completion, quiz grading, certificate & idempotent reward', async () => {
    if (isSuiteBlocked) return;

    const createCourse = await req('/api/admin/academy/courses', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'ADPAYON Compliance 101',
        category: 'COMPLIANCE',
        rewardPoints: 60,
        passingScorePercent: 70,
        certificateEnabled: true,
        status: 'PUBLISHED',
        lessons: [
          {
            lessonId: 'L1',
            title: 'Honest Referrals',
            contentType: 'ARTICLE',
            bodyMarkdown: 'Read carefully.',
            durationMinutes: 5,
            order: 1,
          },
        ],
        quizQuestions: [
          {
            questionId: 'Q1',
            prompt: 'Are fake leads permitted?',
            options: ['No, strictly prohibited', 'Yes'],
            correctIndex: 0,
          },
        ],
      },
    });
    assert.equal(createCourse.status, 201);
    const courseId = createCourse.json.data.course.id;
    createdIds.courses.push(new Types.ObjectId(courseId));

    const lessonRes = await req(`/api/academy/courses/${courseId}/lessons/L1/complete`, {
      method: 'POST',
      token: outsiderToken,
    });
    assert.equal(lessonRes.status, 200);
    assert.equal(lessonRes.json.data.progressPercent, 100);
    assert.equal(lessonRes.json.data.completed, false); // Quiz still pending

    const failQuiz = await req(`/api/academy/courses/${courseId}/quiz/submit`, {
      method: 'POST',
      token: outsiderToken,
      body: { answers: { Q1: 1 } },
    });
    assert.equal(failQuiz.status, 200);
    assert.equal(failQuiz.json.data.passed, false);
    assert.equal(failQuiz.json.data.rewardPointsGranted, 0);

    const passQuiz = await req(`/api/academy/courses/${courseId}/quiz/submit`, {
      method: 'POST',
      token: outsiderToken,
      body: { answers: { Q1: 0 } },
    });
    assert.equal(passQuiz.status, 200);
    assert.equal(passQuiz.json.data.passed, true);
    assert.equal(passQuiz.json.data.completed, true);
    assert.ok(passQuiz.json.data.certificateCode?.startsWith('ACAD-'));
    assert.equal(passQuiz.json.data.rewardPointsGranted, 60);

    // Retaking never credits double
    await req(`/api/academy/courses/${courseId}/quiz/submit`, {
      method: 'POST',
      token: outsiderToken,
      body: { answers: { Q1: 0 } },
    });
    const balOut = await getUserLedgerBalance(outsiderUser._id);
    assert.equal(balOut.totalEarnedPoints, 60);
  });

  it('6. Marketing Materials, Help & Support Tickets & Financial Preview (zero fake earnings)', async () => {
    if (isSuiteBlocked) return;

    const matRes = await req('/api/admin/marketing-materials', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Referral Launch Poster',
        category: 'POSTER',
        topic: 'REFERRAL',
        shareCaptionTemplate: 'Hi from {{NAME}}, join with {{REFERRAL_CODE}} at {{REFERRAL_LINK}}',
        status: 'PUBLISHED',
      },
    });
    assert.equal(matRes.status, 201);
    const matId = matRes.json.data.material.id;
    createdIds.materials.push(new Types.ObjectId(matId));

    const matList = await req('/api/marketing-materials', { token: leaderToken });
    assert.equal(matList.status, 200);
    const found = matList.json.data.materials.find((m: any) => m.id === matId);
    assert.ok(found.personalizedCaption.includes(leaderUser.referralCode));

    const dlTrack = await req(`/api/marketing-materials/${matId}/track`, {
      method: 'POST',
      token: leaderToken,
      body: { action: 'DOWNLOAD' },
    });
    assert.equal(dlTrack.json.data.downloadCount, 1);

    // Support ticket flow
    const tCreate = await req('/api/support/tickets', {
      method: 'POST',
      token: leaderToken,
      body: {
        category: 'WALLET_POINTS',
        subject: 'Question on points audit',
        message: 'Checking how wallet points history displays recent entries.',
      },
    });
    assert.equal(tCreate.status, 201);
    const ticketId = tCreate.json.data.ticket.id;

    const tReply = await req(`/api/admin/support/tickets/${ticketId}`, {
      method: 'PUT',
      token: adminToken,
      body: { status: 'RESOLVED', adminReply: 'All points appear in Wallet History.' },
    });
    assert.equal(tReply.status, 200);
    assert.equal(tReply.json.data.ticket.status, 'RESOLVED');

    // Financial Preview guard: cannot enable live operations
    const blockedLive = await req('/api/admin/financial-catalogue/products', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Live Card',
        category: 'CREDIT_CARD',
        partnerName: 'Bank X',
        shortDescription: 'Preview card',
        operationsEnabled: true,
      },
    });
    assert.equal(blockedLive.status, 400);

    const fpCreate = await req('/api/admin/financial-catalogue/products', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Zero Balance Preview Account',
        category: 'BANK_ACCOUNT',
        partnerName: 'Partner Bank TBC',
        shortDescription: 'Informational preview pending compliance approval.',
        status: 'PREVIEW_ONLY',
      },
    });
    assert.equal(fpCreate.status, 201);
    const prodId = fpCreate.json.data.product.id;
    createdIds.finProducts.push(new Types.ObjectId(prodId));

    // Lead without explicit consent rejected; lead with consent creates zero ledger rewards
    const noConsent = await req('/api/financial-catalogue/leads', {
      method: 'POST',
      token: downlineToken,
      body: {
        productId: prodId,
        applicantName: 'Downline Member',
        applicantMobile: '9876543210',
        consentAccepted: false,
      },
    });
    assert.equal(noConsent.status, 400);

    const balBefore = await getUserLedgerBalance(downlineUser._id);
    const leadRes = await req('/api/financial-catalogue/leads', {
      method: 'POST',
      token: downlineToken,
      body: {
        productId: prodId,
        applicantName: 'Downline Member',
        applicantMobile: '9876543210',
        applicantCity: 'Pune',
        consentAccepted: true,
      },
    });
    assert.equal(leadRes.status, 201);
    assert.equal(leadRes.json.data.lead.isPreviewMode, true);
    const balAfter = await getUserLedgerBalance(downlineUser._id);
    assert.equal(balAfter.totalEarnedPoints, balBefore.totalEarnedPoints);
    assert.equal(balAfter.pointsBalance, balBefore.pointsBalance);
  });
});
