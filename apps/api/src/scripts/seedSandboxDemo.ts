import zlib from 'node:zlib';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { connectMongo } from '../db/mongoose';
import {
  AcademyCourse,
  AdvertiserAccount,
  AppConfig,
  FinancialProduct,
  MarketingMaterial,
  NotificationCampaign,
  ShoppingMerchant,
  SocialMediaTask,
  Sponsor,
  SponsoredBanner,
  SupportTicket,
  User,
  UserNotification,
} from '../models';
import { hashPassword } from '../services/passwordService';
import { uploadBannerMediaToGridFS } from '../services/storage/proofStorage';
import { generateSponsorId } from '../utils/publicIds';

function assertSandboxOnly(): void {
  const isSandboxEnv = env.APP_ENV === 'sandbox' || env.NODE_ENV === 'sandbox';
  const dbName = mongoose.connection.db?.databaseName || '';
  if (!isSandboxEnv || env.MONGODB_DB_NAME !== 'adpayon_sandbox' || dbName !== 'adpayon_sandbox') {
    throw new Error(
      `REFUSED: seedSandboxDemo may ONLY run against adpayon_sandbox with APP_ENV=sandbox (got APP_ENV=${env.APP_ENV}, db=${dbName})`
    );
  }
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

/**
 * Generates an authentic, clean solid-gradient PNG in memory for sandbox GridFS banners & posters.
 */
function buildBrandPng(
  width: number,
  height: number,
  topRgb: [number, number, number],
  bottomRgb: [number, number, number],
  accentRgb: [number, number, number]
): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * stride;
    raw[rowOff] = 0;
    const t = y / Math.max(1, height - 1);
    const isStripe = y >= Math.floor(height * 0.78) && y <= Math.floor(height * 0.85);
    const r = isStripe ? accentRgb[0] : Math.round(topRgb[0] * (1 - t) + bottomRgb[0] * t);
    const g = isStripe ? accentRgb[1] : Math.round(topRgb[1] * (1 - t) + bottomRgb[1] * t);
    const b = isStripe ? accentRgb[2] : Math.round(topRgb[2] * (1 - t) + bottomRgb[2] * t);
    for (let x = 0; x < width; x += 1) {
      const px = rowOff + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Generates a compliant PDF 1.4 document with valid cross-reference offsets.
 */
function buildValidPdf(title: string, lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const streamLines = [
    'BT',
    '/F1 18 Tf',
    '50 740 Td',
    `(${esc(title)}) Tj`,
    '/F1 11 Tf',
    '0 -28 Td',
    ...lines.flatMap((line) => [`(${esc(line)}) Tj`, '0 -18 Td']),
    'ET',
  ].join('\n');

  const objs = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamLines, 'utf8')} >>\nstream\n${streamLines}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  const chunks: Buffer[] = [Buffer.from('%PDF-1.4\n', 'utf8')];
  const offsets: number[] = [];
  let cursor = chunks[0].length;
  for (const obj of objs) {
    offsets.push(cursor);
    const b = Buffer.from(obj, 'utf8');
    chunks.push(b);
    cursor += b.length;
  }

  const xrefOffset = cursor;
  const xref =
    `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'utf8'));
  return Buffer.concat(chunks);
}

async function main() {
  await connectMongo();
  assertSandboxOnly();

  // 1. Authorized Sandbox Accounts (non-destructive upserts; zero fake wallet/budget balances)
  const [adminHash, custHash, advHash] = await Promise.all([
    hashPassword('Adpayon@Sandbox2026!'),
    hashPassword('Customer@Sandbox2026!'),
    hashPassword('Advertiser@Sandbox2026!'),
  ]);

  let adminUser = await User.findOne({ mobile: '+919900000001' });
  if (!adminUser) {
    adminUser = await User.create({
      mobile: '+919900000001',
      email: 'sandbox.admin@adpayon.local',
      name: '[SANDBOX] Super Admin',
      passwordHash: adminHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: 'SANDADM01',
      mobileVerified: true,
      mobileVerifiedAt: new Date(),
    });
  }

  let customerUser = await User.findOne({ mobile: '+919900000002' });
  if (!customerUser) {
    customerUser = await User.create({
      mobile: '+919900000002',
      email: 'sandbox.customer@adpayon.local',
      name: 'Aarav [DEMO Customer]',
      passwordHash: custHash,
      role: 'USER',
      status: 'ACTIVE',
      referralCode: 'SANDCUST02',
      directReferralsCount: 1,
      mobileVerified: true,
      mobileVerifiedAt: new Date(),
    });
  }

  let downlineUser = await User.findOne({ mobile: '+919900000003' });
  if (!downlineUser) {
    downlineUser = await User.create({
      mobile: '+919900000003',
      email: 'sandbox.downline@adpayon.local',
      name: 'Priya [DEMO Downline]',
      passwordHash: custHash,
      role: 'USER',
      status: 'ACTIVE',
      referralCode: 'SANDDOWN03',
      sponsorId: customerUser._id,
      ancestors: [customerUser._id],
      directReferralsCount: 0,
      mobileVerified: true,
      mobileVerifiedAt: new Date(),
    });
  }

  let advertiser = await AdvertiserAccount.findOne({ mobile: '+919900000004' });
  if (!advertiser) {
    const sponsor = await Sponsor.create({
      sponsorId: generateSponsorId(),
      displayName: 'Demo Brand Studio [SANDBOX]',
      status: 'ACTIVE',
      createdBy: adminUser._id,
    });
    advertiser = await AdvertiserAccount.create({
      businessName: 'Demo Brand Studio [SANDBOX]',
      contactPerson: 'Vikram Demo',
      mobile: '+919900000004',
      email: 'sandbox.advertiser@adpayon.local',
      passwordHash: advHash,
      website: 'https://adpayon.com',
      status: 'ACTIVE',
      sponsorRef: sponsor._id,
      sponsorId: sponsor.sponsorId,
      budgetBalancePaise: 0,
      reservedBudgetPaise: 0,
      spentBudgetPaise: 0,
    });
  }

  // 2. AppConfig & Help/Support settings
  await AppConfig.findOneAndUpdate(
    { key: 'global' },
    {
      $setOnInsert: {
        attendanceEnabled: true,
        attendanceRewards: [5, 10, 15, 20, 25, 30, 50],
        coinsPerRupee: 100,
        minWithdrawalCoins: 5000,
        supportDetails: {
          whatsappNumber: '+91 9546252445',
          email: 'support@adpayon.com',
          businessEmail: 'business@adpayon.com',
          timings: '10:00 AM - 7:00 PM (Mon - Sat)',
          officeAddress: 'Adpayon Digital Private Limited (Sandbox QA)',
        },
        featureFlags: {
          socialMediaEnabled: true,
          businessPromotionEnabled: true,
          academyEnabled: true,
          marketingMaterialsEnabled: true,
          financialCatalogueEnabled: true,
          liveMeetingsDownlineHostEnabled: true,
          scanDirectEnabled: false,
        },
      },
    },
    { upsert: true }
  );

  // 3. Upload local PNG & PDF assets to GridFS so banners, posters & PDFs load without external dependencies
  const purpleGoldBanner = await uploadBannerMediaToGridFS(
    buildBrandPng(320, 140, [91, 33, 182], [124, 58, 237], [250, 204, 21]),
    'adpayon-demo-banner-purple-gold.png',
    adminUser._id.toString()
  );
  const goldPurplePoster = await uploadBannerMediaToGridFS(
    buildBrandPng(280, 280, [46, 16, 101], [91, 33, 182], [250, 204, 21]),
    'adpayon-demo-poster.png',
    adminUser._id.toString()
  );
  const onboardingPdf = await uploadBannerMediaToGridFS(
    buildValidPdf('ADPAYON Partner & Compliance Guide [DEMO]', [
      'Environment: Local adpayon_sandbox UAT Demonstration Document',
      '1. All wallet rewards strictly follow verified completions via integer points ledger.',
      '2. External SMS, Push & Financial partner payouts remain disabled in sandbox.',
      '3. Share Marketing Materials honestly with your referral code and QR.',
    ]),
    'adpayon-demo-partner-guide.pdf',
    adminUser._id.toString()
  );

  // 4. Home Banners (preserve any existing banners)
  if ((await SponsoredBanner.countDocuments({ title: /\[DEMO\]/ })) === 0) {
    await SponsoredBanner.create([
      {
        title: '[DEMO] ADPAYON Academy — Learn & Earn Certificates',
        campaignName: '[DEMO] Academy Launch',
        companyName: 'ADPAYON Academy (Sandbox Demo)',
        sponsorName: 'ADPAYON Official [DEMO]',
        headline: 'Learn Verified Skills & Compliance',
        description: 'Watch short onboarding videos, pass quizzes & unlock verified certificates.',
        imageUrl: purpleGoldBanner.url,
        mediaUrl: purpleGoldBanner.url,
        mediaType: 'IMAGE',
        placements: ['HOME_CAROUSEL', 'HOME_SPONSORED'],
        destinationType: 'INTERNAL_SCREEN',
        targetScreen: 'Academy',
        ctaText: 'Open Academy',
        status: 'PUBLISHED',
        active: true,
        displayOrder: 1,
      },
      {
        title: '[DEMO] Social Media Department Campaigns Live',
        campaignName: '[DEMO] Creator Push',
        companyName: 'ADPAYON Social Dept (Sandbox Demo)',
        sponsorName: 'ADPAYON Social [DEMO]',
        headline: 'Build Your Creator Streak',
        description: 'Complete verified social tasks, upload proof screenshots & unlock badges.',
        imageUrl: goldPurplePoster.url,
        mediaUrl: goldPurplePoster.url,
        mediaType: 'IMAGE',
        placements: ['HOME_CAROUSEL', 'HOME_SPONSORED'],
        destinationType: 'INTERNAL_SCREEN',
        targetScreen: 'SocialMedia',
        ctaText: 'View Tasks',
        status: 'PUBLISHED',
        active: true,
        displayOrder: 2,
      },
    ]);
  }

  // 5. Social Media Tasks
  if ((await SocialMediaTask.countDocuments({ title: /\[DEMO\]/ })) === 0) {
    await SocialMediaTask.create([
      {
        title: '[DEMO] Follow ADPAYON Official Instagram',
        description: 'Sandbox showcase task — requires manual proof screenshot & admin review.',
        platform: 'INSTAGRAM',
        actionType: 'FOLLOW',
        targetUrl: 'https://www.instagram.com/adpayon/',
        campaignName: '[DEMO] Brand Awareness Campaign',
        instructions: 'Open Instagram page, tap Follow, take screenshot showing handle, and submit.',
        hashtags: ['#ADPAYON', '#SandboxDemo', '#VerifiedCommunity'],
        rewardPoints: 25,
        budgetPointsTotal: 2500,
        maxSubmissionsPerUser: 1,
        badgeTag: 'DEMO_CREATOR',
        requiresProofScreenshot: true,
        requiresHandle: true,
        status: 'ACTIVE',
        createdBy: adminUser._id,
      },
      {
        title: '[DEMO] Subscribe & Share YouTube Guide',
        description: 'Sandbox showcase task for YouTube community sharing.',
        platform: 'YOUTUBE',
        actionType: 'SUBSCRIBE',
        targetUrl: 'https://www.youtube.com/',
        campaignName: '[DEMO] Academy Creator Push',
        instructions: 'Subscribe to official training channel and upload screenshot proof.',
        hashtags: ['#ADPAYONAcademy', '#DemoCampaign'],
        rewardPoints: 35,
        budgetPointsTotal: 3500,
        maxSubmissionsPerUser: 1,
        badgeTag: 'YT_SUPPORTER',
        requiresProofScreenshot: true,
        requiresHandle: true,
        status: 'ACTIVE',
        createdBy: adminUser._id,
      },
    ]);
  }

  // 6. Online Courses (with playable authorized MP4 videos + downloadable PDF)
  if ((await AcademyCourse.countDocuments({ title: /\[DEMO\]/ })) === 0) {
    await AcademyCourse.create([
      {
        title: '[DEMO] ADPAYON Platform Onboarding & Ethics',
        slug: 'demo-onboarding-ethics',
        description:
          'Sandbox demonstration course featuring a playable training video, PDF guide, comprehension quiz, and certificate.',
        category: 'ONBOARDING',
        level: 'BEGINNER',
        estimatedMinutes: 12,
        passingScorePercent: 70,
        rewardPoints: 50,
        certificateEnabled: true,
        certificateTitle: 'ADPAYON Certified Member [DEMO]',
        status: 'PUBLISHED',
        isFeatured: true,
        createdBy: adminUser._id,
        lessons: [
          {
            lessonId: 'demo-onb-v1',
            title: 'Video Walkthrough: Verified Earning Principles',
            summary: 'Authorized sample MP4 stream demonstrating inline playback.',
            contentType: 'VIDEO',
            mediaUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
            bodyMarkdown:
              'Press play above to preview the training clip, then review the compliance checklist.',
            durationMinutes: 5,
            order: 1,
          },
          {
            lessonId: 'demo-onb-p1',
            title: 'Downloadable Partner Handbook (PDF)',
            summary: 'Local GridFS PDF guide for download.',
            contentType: 'PDF',
            mediaUrl: onboardingPdf.url,
            bodyMarkdown:
              'Download the handbook PDF to review how daily attendance, referrals, and verification work.',
            durationMinutes: 7,
            order: 2,
          },
        ],
        quizQuestions: [
          {
            questionId: 'q1',
            prompt: 'How are ADPAYON rewards credited?',
            options: [
              'Only after server-side or admin verification through the points ledger',
              'Automatically without verification',
            ],
            correctIndex: 0,
          },
          {
            questionId: 'q2',
            prompt: 'Are financial catalogue previews active for real transactions in sandbox?',
            options: ['Yes, live payouts run automatically', 'No, they remain preview-only until partner compliance'],
            correctIndex: 1,
          },
        ],
      },
      {
        title: '[DEMO] Social Growth & Referral Kit Mastery',
        slug: 'demo-social-growth-mastery',
        description:
          'Learn ethical social sharing using Marketing Materials, QR codes, and authentic referrals.',
        category: 'SOCIAL_GROWTH',
        level: 'INTERMEDIATE',
        estimatedMinutes: 10,
        passingScorePercent: 70,
        rewardPoints: 40,
        certificateEnabled: true,
        certificateTitle: 'Social Growth Practitioner [DEMO]',
        status: 'PUBLISHED',
        isFeatured: true,
        createdBy: adminUser._id,
        lessons: [
          {
            lessonId: 'demo-soc-v1',
            title: 'Video Lesson: Responsible Referral Sharing',
            summary: 'Authorized MP4 training sample.',
            contentType: 'VIDEO',
            mediaUrl: 'https://www.w3schools.com/html/mov_bbb.mp4',
            bodyMarkdown: 'Share genuine product benefits using your official referral QR and link.',
            durationMinutes: 5,
            order: 1,
          },
          {
            lessonId: 'demo-soc-a1',
            title: 'Checklist: Social Media Proof Quality',
            contentType: 'ARTICLE',
            bodyMarkdown:
              '1. Ensure your username/handle is clearly visible.\n2. Upload clear full-screen screenshots.\n3. Avoid spam or duplicate submissions.',
            durationMinutes: 5,
            order: 2,
          },
        ],
        quizQuestions: [
          {
            questionId: 'q1',
            prompt: 'Which tool generates your personal shareable QR inside ADPAYON?',
            options: ['Marketing Materials Kit', 'Unauthorized external bots'],
            correctIndex: 0,
          },
        ],
      },
    ]);
  }

  // 7. Marketing Materials (Poster + Downloadable PDF + Playable Video)
  if ((await MarketingMaterial.countDocuments({ title: /\[DEMO\]/ })) === 0) {
    await MarketingMaterial.create([
      {
        title: '[DEMO] ADPAYON Brand Launch Poster',
        description: 'Sandbox demonstration poster stored locally in GridFS with personal Referral QR.',
        category: 'POSTER',
        topic: 'BRAND',
        language: 'bilingual',
        fileUrl: goldPurplePoster.url,
        mimeType: 'image/png',
        fileSizeBytes: goldPurplePoster.size,
        shareCaptionTemplate:
          'Hi from {{NAME}}! Explore ADPAYON with referral code {{REFERRAL_CODE}}: {{REFERRAL_LINK}}',
        includeReferralQr: true,
        status: 'PUBLISHED',
        isFeatured: true,
        createdBy: adminUser._id,
      },
      {
        title: '[DEMO] Partner Onboarding Guide (Downloadable PDF)',
        description: 'Downloadable local PDF pitch deck & compliance summary.',
        category: 'PDF',
        topic: 'TRAINING',
        language: 'en',
        fileUrl: onboardingPdf.url,
        mimeType: 'application/pdf',
        fileSizeBytes: onboardingPdf.size,
        shareCaptionTemplate:
          'Download the ADPAYON Demo Guide and register using {{REFERRAL_CODE}}: {{REFERRAL_LINK}}',
        includeReferralQr: true,
        status: 'PUBLISHED',
        isFeatured: true,
        createdBy: adminUser._id,
      },
      {
        title: '[DEMO] 10-Second Brand Teaser Clip',
        description: 'Authorized demo promo video for WhatsApp & social sharing.',
        category: 'VIDEO',
        topic: 'PROMOTION',
        language: 'en',
        fileUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        mimeType: 'video/mp4',
        shareCaptionTemplate:
          'Watch this ADPAYON preview clip! Join with code {{REFERRAL_CODE}}: {{REFERRAL_LINK}}',
        includeReferralQr: true,
        status: 'PUBLISHED',
        isFeatured: false,
        createdBy: adminUser._id,
      },
    ]);
  }

  // 8. Shopping Merchants (clearly labelled demo merchants; zero transactions created)
  if ((await ShoppingMerchant.countDocuments({ name: /\[DEMO\]/ })) === 0) {
    await ShoppingMerchant.create([
      {
        name: '[DEMO] Bharat Tech Store (Sandbox)',
        logoUrl: purpleGoldBanner.url,
        description: 'Sandbox showcase merchant demonstrating verified shopping discovery.',
        destinationUrl: 'https://adpayon.com',
        cashbackTerms: 'DEMO ONLY: External affiliate tracking is disabled in sandbox mode.',
        category: 'Electronics',
        priceDisplay: 'Preview Store',
        featuredBadge: 'DEMO',
        displayOrder: 1,
        isActive: true,
      },
      {
        name: '[DEMO] DailyMart Essentials (Sandbox)',
        logoUrl: goldPurplePoster.url,
        description: 'Demo grocery & lifestyle showcase partner for Shopping & Cashback UI.',
        destinationUrl: 'https://adpayon.com',
        cashbackTerms: 'DEMO ONLY: Claims require admin proof verification; no automatic cashback.',
        category: 'Grocery',
        priceDisplay: 'Preview Store',
        featuredBadge: 'SANDBOX',
        displayOrder: 2,
        isActive: true,
      },
    ]);
  }

  // 9. Financial Product Catalogue Previews (operationsEnabled: false)
  if ((await FinancialProduct.countDocuments({ title: /\[DEMO PREVIEW\]/ })) === 0) {
    await FinancialProduct.create([
      {
        title: '[DEMO PREVIEW] Digital Zero-Balance Savings Account',
        slug: 'demo-preview-savings-account',
        category: 'BANK_ACCOUNT',
        partnerName: 'Demo Partner Bank [TBC]',
        shortDescription:
          'Non-transactional preview listing showing product benefits and eligibility pending partner onboarding.',
        eligibilitySummary: 'Age 18+, Indian Resident, PAN + Aadhaar eKYC required upon live launch.',
        keyBenefits: ['Zero monthly minimum balance (preview)', 'Instant virtual debit card (TBC)'],
        requiredDocuments: ['PAN Card', 'Aadhaar Number'],
        indicativeRewardLabel: 'Pending Partner Sign-Off',
        status: 'PREVIEW_ONLY',
        operationsEnabled: false,
        sortOrder: 1,
        createdBy: adminUser._id,
      },
      {
        title: '[DEMO PREVIEW] Lifetime-Free Rewards Credit Card',
        slug: 'demo-preview-credit-card',
        category: 'CREDIT_CARD',
        partnerName: 'Demo Card Issuer [TBC]',
        shortDescription:
          'Informational preview only. Live applications and payouts remain disabled until regulatory compliance verification.',
        eligibilitySummary: 'Salaried or self-employed applicant, credit bureau norms apply.',
        keyBenefits: ['Zero joining fee (preview)', 'Dining & utility offers (TBC)'],
        requiredDocuments: ['PAN Card', 'Income Proof'],
        indicativeRewardLabel: 'Pending Partner Sign-Off',
        status: 'PREVIEW_ONLY',
        operationsEnabled: false,
        sortOrder: 2,
        createdBy: adminUser._id,
      },
    ]);
  }

  // 10. Notifications (demo notifications without pushing real devices)
  const existingNotif = await NotificationCampaign.findOne({ dedupeKey: 'sandbox-demo-welcome-v1' });
  if (!existingNotif) {
    const camp = await NotificationCampaign.create({
      title: '[DEMO] Welcome to ADPAYON Sandbox',
      body: 'Explore Daily Attendance, ADPAYON Academy courses, Social Media tasks & Marketing Materials.',
      type: 'ADMIN_ANNOUNCEMENT',
      status: 'COMPLETED',
      dedupeKey: 'sandbox-demo-welcome-v1',
      deepLink: { screen: 'Academy' },
      audienceType: 'SELECTED_USERS',
      audienceFilter: { userIds: [customerUser._id, downlineUser._id] },
      environment: 'sandbox',
      scheduledFor: new Date(),
      completedAt: new Date(),
      createdBy: adminUser._id,
      metrics: {
        audienceCount: 2,
        inAppCreated: 2,
        pushAttempted: 0,
        pushAccepted: 0,
        pushFailed: 0,
        invalidTokensCleaned: 0,
      },
    });
    for (const u of [customerUser, downlineUser]) {
      await UserNotification.create({
        userId: u._id,
        campaignId: camp._id,
        dedupeKey: `sandbox-demo-welcome-v1:${u._id.toString()}`,
        title: camp.title,
        body: camp.body,
        type: 'ADMIN_ANNOUNCEMENT',
        deepLink: { screen: 'Academy' },
        pushStatus: 'SKIPPED_DISABLED',
      });
    }
  }

  // 11. Help & Support Demo Ticket
  if ((await SupportTicket.countDocuments({ ticketNumber: 'SUP-DEMO0001' })) === 0) {
    await SupportTicket.create({
      ticketNumber: 'SUP-DEMO0001',
      userId: customerUser._id,
      category: 'ACADEMY',
      subject: '[DEMO] How do ADPAYON Academy certificates work?',
      message: 'This is a sample support inquiry demonstrating customer-to-admin ticket tracking.',
      priority: 'LOW',
      status: 'RESOLVED',
      adminReply:
        '[DEMO REPLY] Complete all lessons in any published Academy course and pass the quiz to unlock your certificate.',
      repliedBy: adminUser._id,
      repliedAt: new Date(),
      resolvedAt: new Date(),
    });
  }

  console.log(
    JSON.stringify(
      {
        seededDb: mongoose.connection.db?.databaseName,
        accounts: {
          admin: { mobile: '+919900000001', email: 'sandbox.admin@adpayon.local', role: 'ADMIN' },
          customer: { mobile: '+919900000002', referralCode: customerUser.referralCode, role: 'USER' },
          downlineCustomer: {
            mobile: '+919900000003',
            referralCode: downlineUser.referralCode,
            sponsorMobile: '+919900000002',
          },
          advertiser: {
            mobile: '+919900000004',
            sponsorId: advertiser.sponsorId,
            status: advertiser.status,
            budgetBalancePaise: advertiser.budgetBalancePaise,
          },
        },
        counts: {
          banners: await SponsoredBanner.countDocuments(),
          socialTasks: await SocialMediaTask.countDocuments(),
          academyCourses: await AcademyCourse.countDocuments(),
          marketingMaterials: await MarketingMaterial.countDocuments(),
          shoppingMerchants: await ShoppingMerchant.countDocuments(),
          financialProducts: await FinancialProduct.countDocuments(),
          userNotifications: await UserNotification.countDocuments(),
          supportTickets: await SupportTicket.countDocuments(),
        },
      },
      null,
      2
    )
  );
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
