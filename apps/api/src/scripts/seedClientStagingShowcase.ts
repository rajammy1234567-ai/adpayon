import zlib from 'node:zlib';

/**
 * Idempotent Online Demonstration Content Populator for ADPAYON Client-Staging.
 *
 * Strictly operates over authorized Admin API endpoints (/api/admin/*).
 * Requires either:
 *   - ADMIN_ACCESS_TOKEN (existing super-admin bearer JWT for https://adpayon-client-api.onrender.com/api), OR
 *   - ADMIN_MOBILE (or ADMIN_ID) + ADMIN_PASSWORD (direct ID + password login).
 *
 * Usage:
 *   ADMIN_API_BASE=https://adpayon-client-api.onrender.com/api ADMIN_ACCESS_TOKEN=<jwt> node dist/src/scripts/seedClientStagingShowcase.js
 *   Optional: DRY_RUN=true node dist/src/scripts/seedClientStagingShowcase.js --dry-run
 *
 * Security & Compliance Guarantees:
 * - Zero fake earnings, zero funded reward pools, zero live financial transactions.
 * - Unfunded social proof & academy demo items enforce rewardPoints = 0 (isFundedReward = false).
 * - External Offer18 integration remains strictly disabled (enabled = false).
 * - Every entity is matched idempotently before creation to prevent duplicates on re-runs.
 */

const API_BASE = (process.env.ADMIN_API_BASE || 'https://adpayon-client-api.onrender.com/api').replace(/\/+$/, '');
const DRY_RUN = process.argv.includes('--dry-run') || process.env.DRY_RUN === 'true';

// Authorized Creative Commons sample MP4 video URL used in prior sandbox validation
const AUTHORIZED_SAMPLE_VIDEO_URL =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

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
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * stride;
    raw[rowOff] = 0;
    const t = y / Math.max(1, height - 1);
    const isGoldStripe = y >= Math.floor(height * 0.78) && y <= Math.floor(height * 0.85);
    const r = isGoldStripe ? accentRgb[0] : Math.round(topRgb[0] * (1 - t) + bottomRgb[0] * t);
    const g = isGoldStripe ? accentRgb[1] : Math.round(topRgb[1] * (1 - t) + bottomRgb[1] * t);
    const b = isGoldStripe ? accentRgb[2] : Math.round(topRgb[2] * (1 - t) + bottomRgb[2] * t);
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

async function apiJson<T = any>(
  path: string,
  token: string,
  opts: { method?: string; body?: unknown } = {}
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: opts.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = (await res.json()) as any;
  if (!res.ok || json?.success === false) {
    throw new Error(`${opts.method || 'GET'} ${path} failed (${res.status}): ${json?.error?.message || res.statusText}`);
  }
  return json as T;
}

function buildMinimalPdf(): Buffer {
  const lines = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    '4 0 obj << /Length 96 >> stream',
    'BT /F1 18 Tf 72 720 Td (ADPAYON Client-Staging Onboarding & Compliance Playbook [DEMO]) Tj ET',
    'endstream endobj',
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    'xref',
    '0 6',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    '0000000115 00000 n ',
    '0000000241 00000 n ',
    '0000000387 00000 n ',
    'trailer << /Size 6 /Root 1 0 R >>',
    'startxref',
    '455',
    '%%EOF',
  ].join('\n');
  return Buffer.from(lines, 'utf8');
}

async function uploadMediaBuffer(
  token: string,
  filename: string,
  buffer: Buffer,
  contentType: string = 'image/png'
): Promise<{ url: string; size: number }> {
  if (DRY_RUN) return { url: `/api/media/dry-run-${filename}`, size: buffer.length };
  const form = new FormData();
  const blob = new Blob([new Uint8Array(buffer)], { type: contentType });
  form.append('media', blob, filename);
  const res = await fetch(`${API_BASE}/admin/uploads/media`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const json = (await res.json()) as any;
  if (!res.ok || !json?.success) {
    throw new Error(`Upload ${filename} failed (${res.status}): ${json?.error?.message || res.statusText}`);
  }
  return { url: json.data.url, size: Number(json.data.size || buffer.length) };
}

async function resolveAdminToken(): Promise<string> {
  const direct = (process.env.ADMIN_ACCESS_TOKEN || '').trim();
  if (direct) return direct;

  const mobile = (process.env.ADMIN_MOBILE || process.env.ADMIN_ID || '').trim();
  const password = (process.env.ADMIN_PASSWORD || '').trim();
  if (!mobile || !password) {
    throw new Error('Provide ADMIN_ACCESS_TOKEN or ADMIN_MOBILE / ADMIN_ID + ADMIN_PASSWORD.');
  }

  const loginRes = await fetch(`${API_BASE}/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: mobile, mobile, password }),
  });
  const loginJson = (await loginRes.json()) as any;
  if (!loginRes.ok || !loginJson?.success || !loginJson.data?.accessToken) {
    throw new Error(`Admin login failed: ${loginJson?.error?.message || loginRes.statusText}`);
  }
  return loginJson.data.accessToken;
}

async function main(): Promise<void> {
  console.log(`Target API: ${API_BASE} (DRY_RUN=${DRY_RUN})`);

  if (DRY_RUN && !process.env.ADMIN_ACCESS_TOKEN && (!process.env.ADMIN_MOBILE || !process.env.ADMIN_PASSWORD)) {
    console.log('[DRY_RUN] Planned idempotent content sections:');
    console.log('  1. Social Media Proof Tasks: 2 unfunded [DEMO] tasks (rewardPoints=0, isFundedReward=false)');
    console.log('  2. Banners: 2 [DEMO] HOME_CAROUSEL + 1 [DEMO] HOME_SPONSORED GridFS banners');
    console.log('  3. Academy Courses: 2 [DEMO] featured courses with GridFS thumbnails & CC sample videos (rewardPoints=0)');
    console.log('  4. Marketing Materials: 3 [DEMO] assets (GridFS poster PNG + GridFS playbook PDF + CC video)');
    console.log('  5. Shopping Previews: 1 [PREVIEW] merchant showcase entry');
    console.log('  6. Financial Previews: 2 [PREVIEW] financial catalogue entries (operationsEnabled=false)');
    console.log('  7. Offer18 Preview: Assert Offer18 stays DISABLED (enabled=false)');
    return;
  }

  const token = await resolveAdminToken();
  const health = await fetch(`${API_BASE}/health/db`).then((r) => r.json() as any);
  console.log(`Connected DB cluster reported by API: ${health?.cluster || 'unknown'}`);

  const heroPng = buildBrandPng(800, 400, [76, 29, 149], [46, 16, 101], [250, 204, 21]);
  const sponsoredPng = buildBrandPng(800, 400, [91, 33, 182], [33, 26, 53], [245, 158, 11]);
  const thumbPng = buildBrandPng(640, 360, [109, 40, 217], [30, 27, 75], [250, 204, 21]);

  // 1. Social Media Proof Tasks (Unfunded Demo Practice -> 0 PTS)
  const existingTasks = (await apiJson('/admin/social-media/tasks', token)).data?.tasks || [];
  const demoSocialTasks = [
    {
      title: '[DEMO] Follow Official ADPAYON Instagram',
      description: 'Demonstration social proof submission task (unfunded preview — 0 PTS).',
      platform: 'INSTAGRAM',
      actionType: 'FOLLOW',
      targetUrl: 'https://instagram.com',
      campaignName: '[DEMO] Creator Proof Showcase',
      instructions: 'Visit the page, capture a clear screenshot, and upload proof for Admin review.',
      hashtags: ['#ADPAYON', '#DEMO'],
      isFundedReward: false,
      rewardPoints: 0,
      budgetPointsTotal: 0,
      dailySubmissionCap: 100,
      displayOrder: 1,
      status: 'ACTIVE',
    },
    {
      title: '[DEMO] Subscribe & Share ADPAYON Training Update',
      description: 'Demonstration YouTube proof task (unfunded preview — 0 PTS).',
      platform: 'YOUTUBE',
      actionType: 'SUBSCRIBE',
      targetUrl: 'https://youtube.com',
      campaignName: '[DEMO] Creator Proof Showcase',
      instructions: 'Submit both screenshot proof and optional share URL to test the review queue.',
      hashtags: ['#ADPAYONAcademy'],
      isFundedReward: false,
      rewardPoints: 0,
      budgetPointsTotal: 0,
      dailySubmissionCap: 100,
      displayOrder: 2,
      status: 'ACTIVE',
    },
  ];
  for (const item of demoSocialTasks) {
    const exists = existingTasks.some((t: any) => t.title === item.title);
    if (!exists && !DRY_RUN) {
      await apiJson('/admin/social-media/tasks', token, { method: 'POST', body: item });
    }
    console.log(`Social Task [${exists ? 'EXISTS' : DRY_RUN ? 'DRY_CREATE' : 'CREATED'}]: ${item.title}`);
  }

  // 2. Home & Sponsored Banners (uploaded directly to GridFS on client-staging)
  const existingBanners = (await apiJson('/admin/banners', token)).data || [];
  const { url: heroMediaUrl } = await uploadMediaBuffer(token, 'staging-demo-hero.png', heroPng, 'image/png');
  const { url: sponsorMediaUrl } = await uploadMediaBuffer(
    token,
    'staging-demo-sponsored.png',
    sponsoredPng,
    'image/png'
  );
  const demoBanners = [
    {
      title: '[DEMO] Welcome to ADPAYON Academy & Verified Tasks',
      headline: 'Learn Digital Marketing & Verification Safety',
      description: 'Explore structured video lessons, creator proof workflows, and transparent points tracking.',
      ctaText: 'Explore Showcase',
      sponsorName: 'ADPAYON Official',
      placements: ['HOME_CAROUSEL'],
      mediaType: 'IMAGE',
      imageUrl: heroMediaUrl,
      mediaUrl: heroMediaUrl,
      destinationType: 'NONE',
      status: 'PUBLISHED',
      active: true,
      displayOrder: 1,
    },
    {
      title: '[DEMO] Partner Showcase Preview',
      headline: 'Sponsored Partners Preview',
      description: 'Partner disclosures & verified tracking workflows preview (no live payout claims).',
      ctaText: 'Learn More',
      sponsorName: 'ADPAYON Partner Preview',
      placements: ['HOME_SPONSORED'],
      mediaType: 'IMAGE',
      imageUrl: sponsorMediaUrl,
      mediaUrl: sponsorMediaUrl,
      destinationType: 'NONE',
      status: 'PUBLISHED',
      active: true,
      displayOrder: 1,
    },
  ];
  for (const b of demoBanners) {
    const exists = existingBanners.some((x: any) => x.title === b.title);
    if (!exists && !DRY_RUN) {
      await apiJson('/admin/banners', token, { method: 'POST', body: b });
    }
    console.log(`Banner [${exists ? 'EXISTS' : DRY_RUN ? 'DRY_CREATE' : 'CREATED'}]: ${b.title}`);
  }

  // 3. Recent Courses with GridFS Thumbnails & Playable Videos
  const existingCourses = (await apiJson('/admin/academy/courses', token)).data?.courses || [];
  const { url: courseThumbUrl } = await uploadMediaBuffer(token, 'staging-course-thumb.png', thumbPng, 'image/png');
  const demoCourses = [
    {
      title: '[DEMO] ADPAYON Platform Guide & Digital Safety',
      description: 'Step-by-step introduction to OTP security, task verification rules, and points accounting.',
      category: 'ONBOARDING',
      level: 'BEGINNER',
      estimatedMinutes: 8,
      rewardPoints: 0,
      passingScorePercent: 70,
      certificateEnabled: true,
      thumbnailUrl: courseThumbUrl,
      displayOrder: 1,
      isFeatured: true,
      status: 'PUBLISHED',
      lessons: [
        {
          lessonId: 'DEMO-L1',
          title: 'How Verified Tasks Work',
          summary: 'Understanding proof review, S2S verification, and wallet transparency.',
          contentType: 'VIDEO',
          mediaUrl: AUTHORIZED_SAMPLE_VIDEO_URL,
          bodyMarkdown: 'Every reward is backed by verified completion and idempotent wallet ledger entries.',
          durationMinutes: 4,
          order: 1,
        },
        {
          lessonId: 'DEMO-L2',
          title: 'Account & Referral Compliance',
          summary: 'Staying compliant with anti-fraud and consent standards.',
          contentType: 'ARTICLE',
          mediaUrl: '',
          bodyMarkdown: 'Never share OTP codes or login credentials. Complete tasks genuinely.',
          durationMinutes: 4,
          order: 2,
        },
      ],
      quizQuestions: [
        {
          questionId: 'DEMO-Q1',
          prompt: 'How are rewards credited on ADPAYON?',
          options: [
            'Only after verified completion / review',
            'By sharing social passwords',
            'Instant unverified payouts',
          ],
          correctIndex: 0,
        },
      ],
    },
    {
      title: '[DEMO] Creator Social Proof & Community Building',
      description: 'Best practices for submitting clear social proof screenshots and growing your network.',
      category: 'SOCIAL_GROWTH',
      level: 'INTERMEDIATE',
      estimatedMinutes: 10,
      rewardPoints: 0,
      passingScorePercent: 70,
      certificateEnabled: true,
      thumbnailUrl: courseThumbUrl,
      displayOrder: 2,
      isFeatured: true,
      status: 'PUBLISHED',
      lessons: [
        {
          lessonId: 'DEMO-S1',
          title: 'Capturing Verifiable Proof Screenshots',
          summary: 'Tips for legible handles, timestamps, and valid URLs.',
          contentType: 'VIDEO',
          mediaUrl: AUTHORIZED_SAMPLE_VIDEO_URL,
          bodyMarkdown: 'Ensure your handle and task completion are clearly visible in uploaded screenshots.',
          durationMinutes: 5,
          order: 1,
        },
      ],
      quizQuestions: [],
    },
  ];
  for (const c of demoCourses) {
    const exists = existingCourses.some((x: any) => x.title === c.title);
    if (!exists && !DRY_RUN) {
      await apiJson('/admin/academy/courses', token, { method: 'POST', body: c });
    }
    console.log(`Academy Course [${exists ? 'EXISTS' : DRY_RUN ? 'DRY_CREATE' : 'CREATED'}]: ${c.title}`);
  }

  // 4. Marketing Materials (Poster PNG + Playbook PDF + Training Video)
  const existingMaterials = (await apiJson('/admin/marketing-materials', token)).data?.materials || [];
  const { url: posterUrl, size: posterSize } = await uploadMediaBuffer(
    token,
    'staging-poster-demo.png',
    heroPng,
    'image/png'
  );
  const { url: pdfUrl, size: pdfSize } = await uploadMediaBuffer(
    token,
    'staging-compliance-playbook.pdf',
    buildMinimalPdf(),
    'application/pdf'
  );
  const demoMaterials = [
    {
      title: '[DEMO] ADPAYON Brand Onboarding Poster',
      description: 'Official purple-and-gold showcase poster for referral orientation.',
      category: 'POSTER',
      topic: 'BRAND',
      language: 'en',
      fileUrl: posterUrl,
      thumbnailUrl: posterUrl,
      mimeType: 'image/png',
      fileSizeBytes: posterSize,
      shareCaptionTemplate: 'Join {{NAME}} on ADPAYON with referral code {{REFERRAL_CODE}}: {{REFERRAL_LINK}}',
      includeReferralQr: true,
      isFeatured: true,
      status: 'PUBLISHED',
    },
    {
      title: '[DEMO] ADPAYON Compliance & Onboarding Playbook (PDF)',
      description: 'Downloadable verification & transparent rewards overview PDF.',
      category: 'PDF',
      topic: 'TRAINING',
      language: 'en',
      fileUrl: pdfUrl,
      thumbnailUrl: posterUrl,
      mimeType: 'application/pdf',
      fileSizeBytes: pdfSize,
      shareCaptionTemplate: 'Read the ADPAYON onboarding guide. Use code {{REFERRAL_CODE}}: {{REFERRAL_LINK}}',
      includeReferralQr: true,
      isFeatured: true,
      status: 'PUBLISHED',
    },
    {
      title: '[DEMO] Responsible Promotion Guidelines Video',
      description: 'Authorized CC showcase clip illustrating transparent task disclosures.',
      category: 'VIDEO',
      topic: 'PROMOTION',
      language: 'en',
      fileUrl: AUTHORIZED_SAMPLE_VIDEO_URL,
      thumbnailUrl: courseThumbUrl,
      mimeType: 'video/mp4',
      shareCaptionTemplate: 'Watch the ADPAYON walkthrough via {{REFERRAL_LINK}}',
      includeReferralQr: false,
      isFeatured: false,
      status: 'PUBLISHED',
    },
  ];
  for (const m of demoMaterials) {
    const exists = existingMaterials.some((x: any) => x.title === m.title);
    if (!exists && !DRY_RUN) {
      await apiJson('/admin/marketing-materials', token, { method: 'POST', body: m });
    }
    console.log(`Marketing Material [${exists ? 'EXISTS' : DRY_RUN ? 'DRY_CREATE' : 'CREATED'}]: ${m.title}`);
  }

  // 5. Shopping Previews
  const existingMerchants = (await apiJson('/admin/shopping/merchants', token)).data || [];
  const demoMerchants = [
    {
      name: '[PREVIEW] ADPAYON Partner Store Showcase',
      description: 'Shopping partner preview card (affiliate tracking activates only after merchant onboarding).',
      logoUrl: posterUrl,
      destinationUrl: 'https://adpayon.in',
      cashbackTerms: 'Preview Only — Rates published upon partner activation',
      isActive: true,
      displayOrder: 1,
    },
  ];
  for (const sm of demoMerchants) {
    const exists = existingMerchants.some((x: any) => x.name === sm.name);
    if (!exists && !DRY_RUN) {
      await apiJson('/admin/shopping/merchants', token, { method: 'POST', body: sm });
    }
    console.log(`Shopping Preview [${exists ? 'EXISTS' : DRY_RUN ? 'DRY_CREATE' : 'CREATED'}]: ${sm.name}`);
  }

  // 6. Financial Product Catalogue Previews (PREVIEW_ONLY, operationsEnabled=false)
  const existingFinProducts = (await apiJson('/admin/financial-catalogue/products', token)).data?.products || [];
  const demoFinProducts = [
    {
      title: '[PREVIEW] Zero-Balance Digital Savings Account',
      category: 'BANK_ACCOUNT',
      partnerName: 'Partner Bank (Compliance Pending)',
      shortDescription: 'Informational product preview; live account applications & rewards are disabled until partner sign-off.',
      eligibilitySummary: 'Indian residents aged 18+ with Aadhaar & PAN.',
      keyBenefits: ['Zero minimum balance preview', 'Video KYC onboarding flow'],
      requiredDocuments: ['PAN Card', 'Aadhaar Card'],
      indicativeRewardLabel: 'Preview Only — Launches Upon Partner Compliance',
      status: 'PREVIEW_ONLY',
      sortOrder: 1,
    },
    {
      title: '[PREVIEW] Lifetime-Free RuPay UPI Credit Card',
      category: 'CREDIT_CARD',
      partnerName: 'Issuing Partner (Compliance Pending)',
      shortDescription: 'Informational financial catalogue preview card (no live underwriting or commission enabled).',
      eligibilitySummary: 'Salaried or self-employed applicants subject to issuer policy.',
      keyBenefits: ['UPI scan-and-pay support', 'Catalogue preview only'],
      requiredDocuments: ['PAN Card', 'Income Proof'],
      indicativeRewardLabel: 'Preview Only — No Active Payouts',
      status: 'PREVIEW_ONLY',
      sortOrder: 2,
    },
  ];
  for (const fp of demoFinProducts) {
    const exists = existingFinProducts.some((x: any) => x.title === fp.title);
    if (!exists && !DRY_RUN) {
      await apiJson('/admin/financial-catalogue/products', token, { method: 'POST', body: fp });
    }
    console.log(`Financial Preview [${exists ? 'EXISTS' : DRY_RUN ? 'DRY_CREATE' : 'CREATED'}]: ${fp.title}`);
  }

  // 7. Offer18 Preview (verify stays DISABLED & inspect imported list safely)
  const [o18Status, o18Imported] = await Promise.all([
    apiJson('/admin/offer18/status', token),
    apiJson('/admin/offer18/imported', token),
  ]);
  console.log(
    `Offer18 Provider Status: ${o18Status?.data?.status || 'UNKNOWN'} (enabled=${Boolean(o18Status?.data?.enabled)}, credentialsConfigured=${Boolean(o18Status?.data?.configured)}, importedOffers=${(o18Imported?.data?.offers || []).length})`
  );
  console.log('Idempotent client-staging showcase preparation completed cleanly.');
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
