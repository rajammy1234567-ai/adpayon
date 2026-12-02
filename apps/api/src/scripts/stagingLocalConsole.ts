import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

const possibleStagingEnvPaths = [
  path.resolve(process.cwd(), '.env.client_staging'),
  path.resolve(process.cwd(), 'apps/api/.env.client_staging'),
  path.resolve(__dirname, '../../.env.client_staging'),
  path.resolve(__dirname, '../../../.env.client_staging'),
];

for (const envPath of possibleStagingEnvPaths) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: true });
    process.env.ENV_FILE = envPath;
    break;
  }
}

import { lookupStagingReviewerOtp } from './lookupStagingReviewerOtp';
import { normalizeIndianMobile } from '../controllers/auth.controller';

const HOST = '127.0.0.1';
const PORT = Number(process.env.STAGING_CONSOLE_PORT || 5055);

interface ParsedCredential {
  section: string;
  label: string;
  value: string;
  isSecret?: boolean;
}

function findHandoffFile(): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'staging-credentials-handoff.txt'),
    path.resolve(process.cwd(), 'apps/api/staging-credentials-handoff.txt'),
    path.resolve(__dirname, '../../staging-credentials-handoff.txt'),
    path.resolve(__dirname, '../../../staging-credentials-handoff.txt'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function parseHandoffCredentials(content: string): ParsedCredential[] {
  const rows: ParsedCredential[] = [];
  let currentSection = 'General';
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^\d+\.\s+/.test(line)) {
      currentSection = line.replace(/^\d+\.\s+/, '').replace(/:$/, '');
      continue;
    }
    const match = line.match(/^(Mobile|Login ID|Email|Password|Referral|Admin URL):\s*(.+)$/i);
    if (match) {
      const label = match[1];
      const value = match[2].trim();
      rows.push({
        section: currentSection,
        label,
        value,
        isSecret: /password/i.test(label),
      });
    }
  }
  return rows;
}

function renderHtml(handoffPath: string | null, credentials: ParsedCredential[]): string {
  const serialized = JSON.stringify(credentials);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ADPAYON Private Local Staging Console</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #090d16; color: #e2e8f0; margin: 0; padding: 24px; }
    .wrap { max-width: 760px; margin: 0 auto; }
    .card { background: #111827; border: 1px solid #1f2937; border-radius: 14px; padding: 20px; margin-bottom: 18px; }
    h1 { font-size: 20px; margin: 0 0 6px; color: #fff; }
    h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #34d399; margin: 0 0 12px; }
    .muted { color: #94a3b8; font-size: 13px; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; background: #0b1120; border: 1px solid #1e293b; border-radius: 10px; margin-bottom: 8px; }
    .label { font-size: 12px; color: #94a3b8; }
    .val { font-family: ui-monospace, monospace; font-size: 13px; color: #f8fafc; word-break: break-all; }
    .actions { display: flex; gap: 8px; shrink: 0; }
    button { background: #059669; color: #fff; border: none; border-radius: 8px; padding: 7px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
    button.sec { background: #334155; }
    button:hover { opacity: 0.9; }
    input { flex: 1; background: #0b1120; color: #fff; border: 1px solid #334155; border-radius: 8px; padding: 9px 12px; font-size: 14px; }
    .otp-box { margin-top: 12px; padding: 14px; border-radius: 10px; background: #052e16; border: 1px solid #166534; display: none; align-items: center; justify-content: space-between; }
    .otp-code { font-family: ui-monospace, monospace; font-size: 24px; font-weight: 800; letter-spacing: 0.16em; color: #4ade80; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>ADPAYON Private Local Staging Console (127.0.0.1 only)</h1>
      <p class="muted">Reads local gitignored handoff file &amp; queries <code>adpayon_client_staging</code> OTPs directly. Never deployed publicly.</p>
      <p class="muted">Handoff file: <code>${handoffPath || 'Not found'}</code></p>
    </div>

    <div class="card">
      <h2>Local Credentials Copy Panel</h2>
      <div id="creds"></div>
    </div>

    <div class="card">
      <h2>Private Staging OTP Lookup (Admin 2FA / Mobile OTP)</h2>
      <div style="display:flex; gap:10px;">
        <input id="otpMobile" type="text" placeholder="+91XXXXXXXXXX" />
        <button onclick="fetchOtp()">Fetch Latest OTP</button>
      </div>
      <div id="otpError" class="muted" style="color:#fb7185; margin-top:8px;"></div>
      <div id="otpBox" class="otp-box">
        <div>
          <div class="label">Active 6-Digit OTP</div>
          <div id="otpCode" class="otp-code">------</div>
        </div>
        <button onclick="copyText(document.getElementById('otpCode').textContent, this)">Copy OTP</button>
      </div>
    </div>
  </div>

  <script>
    const creds = ${serialized};
    const container = document.getElementById('creds');
    if (!creds.length) {
      container.innerHTML = '<p class="muted">No credentials parsed from handoff file.</p>';
    } else {
      creds.forEach((c, idx) => {
        const div = document.createElement('div');
        div.className = 'row';
        const masked = c.isSecret ? '••••••••••••' : c.value;
        div.innerHTML = \`
          <div>
            <div class="label">\${c.section} — \${c.label}</div>
            <div class="val" id="val-\${idx}">\${masked}</div>
          </div>
          <div class="actions">
            \${c.isSecret ? \`<button class="sec" onclick="toggleSecret(\${idx}, this)">Show</button>\` : ''}
            <button onclick="copyCred(\${idx}, this)">Copy</button>
          </div>
        \`;
        container.appendChild(div);
      });
    }

    function toggleSecret(idx, btn) {
      const el = document.getElementById('val-' + idx);
      const hidden = btn.textContent === 'Show';
      el.textContent = hidden ? creds[idx].value : '••••••••••••';
      btn.textContent = hidden ? 'Hide' : 'Show';
    }

    function copyCred(idx, btn) {
      copyText(creds[idx].value, btn);
    }

    async function copyText(text, btn) {
      await navigator.clipboard.writeText(text);
      const orig = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = orig; }, 1200);
    }

    async function fetchOtp() {
      const mobile = document.getElementById('otpMobile').value.trim();
      const errEl = document.getElementById('otpError');
      const box = document.getElementById('otpBox');
      errEl.textContent = '';
      box.style.display = 'none';
      if (!mobile) { errEl.textContent = 'Enter mobile number first.'; return; }
      const res = await fetch('/api/local-otp?mobile=' + encodeURIComponent(mobile));
      const json = await res.json();
      if (!json.success) {
        errEl.textContent = json.error || 'No active OTP found.';
        return;
      }
      document.getElementById('otpCode').textContent = json.otp;
      box.style.display = 'flex';
    }
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  if (url.pathname === '/api/local-otp') {
    const rawMobile = url.searchParams.get('mobile') || '';
    try {
      const normalized = normalizeIndianMobile(rawMobile);
      const otp = await lookupStagingReviewerOtp(normalized);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(otp ? { success: true, otp } : { success: false, error: 'No active OTP found for this mobile.' }));
    } catch (err: any) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: err?.message || 'OTP lookup failed' }));
    }
    return;
  }

  const handoffPath = findHandoffFile();
  const credentials = handoffPath ? parseHandoffCredentials(fs.readFileSync(handoffPath, 'utf8')) : [];
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(renderHtml(handoffPath, credentials));
});

server.listen(PORT, HOST, () => {
  console.log(`ADPAYON Private Local Staging Console running at http://${HOST}:${PORT}`);
});
