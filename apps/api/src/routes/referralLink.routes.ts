import { Router, Request, Response } from 'express';
import { User } from '../models';
import { env } from '../config/env';
import { maskName } from '../controllers/referral.controller';

export const referralLinkRouter = Router();

const REFERRAL_CODE_REGEX = /^[A-Z0-9]{3,24}$/;

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPersonalReferralLink(referralCode: string): string {
  const cleanCode = (referralCode || '').trim().toUpperCase();
  const base = (env.PUBLIC_REFERRAL_BASE_URL || env.PUBLIC_OFFER_ORIGIN || 'https://adpayon.com').replace(/\/+$/, '');
  if (!cleanCode) return base;
  return `${base}/r/${encodeURIComponent(cleanCode)}`;
}

/**
 * Appends properly URL-encoded Google Play `referrer` parameter while preserving
 * existing query parameters. Strictly rejects non-HTTPS or malformed URLs.
 */
export function buildPlayStoreInstallUrl(baseUrl: string, referralCode: string): string | null {
  const cleanCode = (referralCode || '').trim().toUpperCase();
  if (!REFERRAL_CODE_REGEX.test(cleanCode)) return null;
  try {
    const parsed = new URL(baseUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return null;
    }
    const referrerPayload = new URLSearchParams({
      ref: cleanCode,
      utm_source: 'referral',
    }).toString();
    parsed.searchParams.set('referrer', referrerPayload);
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * GET /.well-known/assetlinks.json
 * Official Android App Links verification descriptor for com.adpayon.app.
 * Returns [] until ANDROID_ASSETLINKS_SHA256 signing fingerprints are configured.
 */
referralLinkRouter.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
  const fingerprints = (env.ANDROID_ASSETLINKS_SHA256 || '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));

  if (fingerprints.length === 0) {
    res.setHeader('Content-Type', 'application/json');
    res.status(200).json([]);
    return;
  }

  res.setHeader('Content-Type', 'application/json');
  res.status(200).json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: {
        namespace: 'android_app',
        package_name: env.ANDROID_PACKAGE_NAME || 'com.adpayon.app',
        sha256_cert_fingerprints: fingerprints,
      },
    },
  ]);
});

/**
 * GET /r/:code
 * Mobile-friendly referral landing page with zero PII leakage and zero open redirects.
 * Supports opening ADPAYON via custom scheme (adpayon://r/:code) or directing to the
 * configured Play Store / approved APK download destination.
 */
referralLinkRouter.get('/r/:code', async (req: Request, res: Response) => {
  const rawCode = String(req.params.code || '').trim().toUpperCase();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (!REFERRAL_CODE_REGEX.test(rawCode)) {
    res.status(400).send(
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invalid Referral Link</title></head><body style="font-family:sans-serif;background:#120428;color:#fff;padding:32px;text-align:center;"><h2>Invalid Referral Link</h2><p>This referral code is not valid.</p></body></html>`
    );
    return;
  }

  const referrer = await User.findOne({ referralCode: rawCode, status: 'ACTIVE' })
    .select('name referralCode')
    .lean();

  if (!referrer) {
    res.status(404).send(
      `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Referral Not Found</title></head><body style="font-family:sans-serif;background:#120428;color:#fff;padding:32px;text-align:center;"><h2>Referral Link Unavailable</h2><p>No active member was found for this invitation code.</p></body></html>`
    );
    return;
  }

  const safeCode = escapeHtml(referrer.referralCode);
  const safeInviter = escapeHtml(maskName(referrer.name));
  const deepLink = `adpayon://r/${encodeURIComponent(referrer.referralCode)}`;

  const rawInstallUrl = env.PLAY_STORE_URL
    ? buildPlayStoreInstallUrl(env.PLAY_STORE_URL, referrer.referralCode)
    : env.APPROVED_APK_DOWNLOAD_URL || null;
  const installLabel = env.PLAY_STORE_URL
    ? 'Install on Google Play'
    : 'Download Approved Android App';
  const safeInstallHref = rawInstallUrl && /^https:\/\//i.test(rawInstallUrl) ? escapeHtml(rawInstallUrl) : '';

  res.status(200).send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Join ADPAYON — Invitation</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#120428;color:#fff;font-family:system-ui,-apple-system,sans-serif;padding:20px;box-sizing:border-box}
    .card{max-width:420px;width:100%;background:#1e0a3c;border:1px solid rgba(167,139,250,.35);border-radius:20px;padding:28px;text-align:center;box-shadow:0 16px 40px rgba(0,0,0,.4)}
    .code{font-family:monospace;font-size:20px;font-weight:800;letter-spacing:2px;background:#120428;border:1px dashed #a78bfa;border-radius:12px;padding:12px;margin:16px 0;color:#facc15}
    .btn{display:block;width:100%;box-sizing:border-box;padding:14px 16px;border-radius:12px;font-weight:700;text-decoration:none;margin-top:10px;border:none;cursor:pointer;font-size:15px}
    .primary{background:#7c3aed;color:#fff}
    .secondary{background:#facc15;color:#1e0a3c}
    .ghost{background:rgba(255,255,255,.08);color:#e2e8f0}
    .muted{font-size:12px;color:#cbd5e1;margin-top:14px;line-height:1.5}
  </style>
</head>
<body>
  <div class="card">
    <h1 style="margin:0 0 8px;font-size:24px;">ADPAYON</h1>
    <p style="margin:0;color:#ddd6fe;font-size:14px;">Invited by <strong>${safeInviter}</strong></p>
    <div class="code" id="refCode">${safeCode}</div>
    <a class="btn primary" href="${escapeHtml(deepLink)}">Open in ADPAYON App</a>
    ${safeInstallHref ? `<a class="btn secondary" href="${safeInstallHref}">${escapeHtml(installLabel)}</a>` : ''}
    <button class="btn ghost" type="button" onclick="navigator.clipboard&&navigator.clipboard.writeText('${safeCode}').then(()=>this.textContent='Code Copied!')">Copy Referral Code</button>
    <p class="muted">Already installed? Tap <strong>Open in ADPAYON App</strong> to apply this invitation automatically during signup. For direct APK installs, reopen this link after installing.</p>
  </div>
</body>
</html>`);
});
