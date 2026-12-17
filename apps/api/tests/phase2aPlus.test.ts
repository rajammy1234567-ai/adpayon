import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { evaluateAllRanks, evaluateRankTier, RANK_TIERS } from '@adpayon/shared';
import { buildPersonalReferralLink, buildPlayStoreInstallUrl } from '../src/routes/referralLink.routes';
import { app } from '../src/app';
import { env } from '../src/config/env';

describe('Phase 2A+ Regression Tests — RankPolicy Safety & Referral Attribution Endpoints', () => {
  it('1. evaluateRankTier / evaluateAllRanks safely handles missing, null, and empty teamRankRequirements without unintended qualification', () => {
    const baseInput = {
      directCount: 0,
      totalTeamCount: 0,
      totalIncome: null,
      incomeBasisApproved: false,
      teamRankCounts: {},
    };

    for (const badReq of [undefined, null, {}]) {
      const tier = { ...RANK_TIERS[0], teamRankRequirements: badReq as any };
      const res = evaluateRankTier(tier, baseInput);
      assert.equal(res.teamRankRequirementsMet, true);
      assert.equal(res.allRequirementsMet, false); // must NOT qualify with 0 directs/team!
    }

    const malformedTiers = RANK_TIERS.map((t) => ({ ...t, teamRankRequirements: undefined as any }));
    const allRes = evaluateAllRanks(baseInput, malformedTiers);
    assert.equal(allRes.highestQualifiedRank, null);
  });

  it('2. buildPersonalReferralLink builds clean non-PII configurable /r/<code> URLs', () => {
    const prevBase = env.PUBLIC_REFERRAL_BASE_URL;
    try {
      (env as any).PUBLIC_REFERRAL_BASE_URL = 'https://invite.example.test/';
      assert.equal(buildPersonalReferralLink('uatroot1'), 'https://invite.example.test/r/UATROOT1');
    } finally {
      (env as any).PUBLIC_REFERRAL_BASE_URL = prevBase;
    }
  });

  it('3. Serves /.well-known/assetlinks.json safely (empty [] when unconfigured, valid descriptor when configured)', async () => {
    const prevFp = env.ANDROID_ASSETLINKS_SHA256;
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;

    try {
      (env as any).ANDROID_ASSETLINKS_SHA256 = '';
      const r1 = await fetch(`http://127.0.0.1:${port}/.well-known/assetlinks.json`);
      assert.equal(r1.status, 200);
      assert.deepEqual(await r1.json(), []);

      const fakeFp = Array(32).fill('AA').join(':');
      (env as any).ANDROID_ASSETLINKS_SHA256 = fakeFp;
      const r2 = await fetch(`http://127.0.0.1:${port}/.well-known/assetlinks.json`);
      assert.equal(r2.status, 200);
      const body2 = (await r2.json()) as any[];
      assert.equal(body2.length, 1);
      assert.equal(body2[0].target.package_name, 'com.adpayon.app');
      assert.deepEqual(body2[0].target.sha256_cert_fingerprints, [fakeFp]);
    } finally {
      (env as any).ANDROID_ASSETLINKS_SHA256 = prevFp;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('4. Rejects malformed referral codes on GET /r/:code with HTTP 400 (no open redirect)', async () => {
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as any).port;
    try {
      const r = await fetch(`http://127.0.0.1:${port}/r/bad!code`, { redirect: 'manual' });
      assert.equal(r.status, 400);
      const html = await r.text();
      assert.match(html, /Invalid Referral Link/i);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('5. buildPlayStoreInstallUrl encodes referrer param, preserves query params, and rejects insecure URLs', () => {
    const out = buildPlayStoreInstallUrl('https://play.google.com/store/apps/details?id=com.adpayon.app&hl=en', 'uatroot1');
    assert.ok(out);
    const parsed = new URL(out!);
    assert.equal(parsed.searchParams.get('id'), 'com.adpayon.app');
    assert.equal(parsed.searchParams.get('hl'), 'en');
    assert.equal(parsed.searchParams.get('referrer'), 'ref=UATROOT1&utm_source=referral');
    assert.equal(buildPlayStoreInstallUrl('http://play.google.com/store/apps/details?id=com.adpayon.app', 'UATROOT1'), null);
    assert.equal(buildPlayStoreInstallUrl('https://play.google.com/store/apps/details?id=com.adpayon.app', 'bad!'), null);
  });
});
