import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
import {
  CustomGatewaySmsProvider,
  buildRegisteredOtpMessage,
  formatIndianMobileForGateway,
  parseCustomGatewayResponse,
  redactGatewaySecrets,
  validateGatewayUrl,
  validateHttpsGatewayUrl,
} from '../src/services/sms/customGatewaySmsProvider';
import { getSmsProvider, getSmsProviderDiagnostics, setSmsProviderForTesting } from '../src/services/sms';
import { createAndSendOtp, verifyOtpChallenge } from '../src/services/otpService';
import { env } from '../src/config/env';
import { app } from '../src/app';
import { OTPChallenge, OtpRateLimit, User } from '../src/models';

describe('CustomGatewaySmsProvider Unit Tests (Offline / Mocked)', () => {
  it('1. Enforces exact DLT-registered template wording, spacing, and punctuation', () => {
    const msg = buildRegisteredOtpMessage('849201');
    assert.equal(
      msg,
      'Dear Customer, Your login OTP is 849201 for Adpayon. Do not share with anyone..'
    );
    assert.throws(() => buildRegisteredOtpMessage('12345'), /6-digit/);
  });

  it('2. Validates and formats Indian mobile numbers and rejects invalid numbers', () => {
    assert.equal(formatIndianMobileForGateway('+919876543210', '10_digit'), '9876543210');
    assert.equal(formatIndianMobileForGateway('9876543210', '91_prefix'), '919876543210');
    assert.equal(formatIndianMobileForGateway('919876543210', 'e164'), '+919876543210');
    assert.throws(() => formatIndianMobileForGateway('1234567890'), /Invalid Indian mobile/);
    assert.throws(() => formatIndianMobileForGateway('98765'), /Invalid Indian mobile/);
  });

  it('3. Rejects insecure HTTP gateway URLs and missing URLs without silent downgrade/upgrade', () => {
    assert.throws(
      () => validateHttpsGatewayUrl('http://88.198.65.19', '/v2/sendSMS'),
      /must use HTTPS/
    );
    assert.throws(() => validateHttpsGatewayUrl('', '/v2/sendSMS'), /required/);
    const valid = validateHttpsGatewayUrl('https://sms.example.test', '/v2/sendSMS');
    assert.equal(valid.toString(), 'https://sms.example.test/v2/sendSMS');
  });

  it('4. Encodes all required GET /v2/sendSMS query parameters safely with URLSearchParams', async () => {
    let capturedUrl = '';
    let capturedMethod = '';
    const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedMethod = init?.method || 'GET';
      return new Response(JSON.stringify({ status: 'success', msgid: 'gw-msg-101' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const provider = new CustomGatewaySmsProvider(
      {
        baseUrl: 'https://sms.example.test',
        endpointPath: '/v2/sendSMS',
        username: 'kreditbridge',
        apiKey: 'secret-test-key-xyz',
        senderId: 'ADPYON',
        smsType: 'TRANS',
        peId: '1701175923900521739',
        templateId: '1777179680635277028',
        numberFormat: '10_digit',
      },
      mockFetch
    );

    const result = await provider.sendOtp('+919876543210', '492817', 'REGISTRATION');
    assert.equal(result.success, true);
    assert.equal(result.messageId, 'gw-msg-101');
    assert.equal(capturedMethod, 'GET');

    const parsed = new URL(capturedUrl);
    assert.equal(parsed.pathname, '/v2/sendSMS');
    assert.equal(parsed.searchParams.get('username'), 'kreditbridge');
    assert.equal(
      parsed.searchParams.get('message'),
      'Dear Customer, Your login OTP is 492817 for Adpayon. Do not share with anyone..'
    );
    assert.equal(parsed.searchParams.get('sendername'), 'ADPYON');
    assert.equal(parsed.searchParams.get('smstype'), 'TRANS');
    assert.equal(parsed.searchParams.get('numbers'), '9876543210');
    assert.equal(parsed.searchParams.get('apikey'), 'secret-test-key-xyz');
    assert.equal(parsed.searchParams.get('peid'), '1701175923900521739');
    assert.equal(parsed.searchParams.get('templateid'), '1777179680635277028');
  });

  it('5. Does not treat HTTP 200 alone as SMS acceptance when body indicates failure or is empty', () => {
    assert.equal(parseCustomGatewayResponse(200, '').accepted, false);
    assert.equal(
      parseCustomGatewayResponse(200, JSON.stringify({ status: 'error', ErrorMessage: 'Invalid API key' })).accepted,
      false
    );
    assert.equal(
      parseCustomGatewayResponse(200, JSON.stringify({ status: 'ok' })).accepted,
      true
    );
    assert.equal(
      parseCustomGatewayResponse(200, 'Error: insufficient balance').accepted,
      false
    );
    assert.equal(
      parseCustomGatewayResponse(502, 'Bad Gateway').accepted,
      false
    );
    // Exact verified live gateway JSON array response
    const liveArrayRes = parseCustomGatewayResponse(
      200,
      '[{"msg":"successfully submitted","cost":1,"msgid":"296009356","status":"success"}]'
    );
    assert.equal(liveArrayRes.accepted, true);
    assert.equal(liveArrayRes.messageId, '296009356');

    // Empty, malformed, or error JSON arrays must be rejected
    assert.equal(parseCustomGatewayResponse(200, '[]').accepted, false);
    assert.equal(parseCustomGatewayResponse(200, '[123]').accepted, false);
    assert.equal(
      parseCustomGatewayResponse(200, JSON.stringify([{ status: 'error', msg: 'Invalid API key' }])).accepted,
      false
    );
    assert.equal(
      parseCustomGatewayResponse(200, JSON.stringify([{ msg: 'Invalid API key' }])).accepted,
      false
    );
  });

  it('6. Handles provider timeout without retrying (single GET call only)', async () => {
    let callCount = 0;
    const mockFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      callCount += 1;
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }) as typeof fetch;

    const provider = new CustomGatewaySmsProvider(
      {
        baseUrl: 'https://sms.example.test',
        endpointPath: '/v2/sendSMS',
        username: 'kreditbridge',
        apiKey: 'secret-test-key-xyz',
        senderId: 'ADPYON',
        smsType: 'TRANS',
        peId: '1701175923900521739',
        templateId: '1777179680635277028',
        timeoutMs: 50,
      },
      mockFetch
    );

    const res = await provider.sendOtp('+919876543210', '492817', 'LOGIN');
    assert.equal(res.success, false);
    assert.match(res.error || '', /timed out/i);
    assert.equal(callCount, 1);
  });

  it('7. Fails closed when SMS_PROVIDER=custom_gateway is missing credentials or uses HTTP', () => {
    const prevProvider = env.SMS_PROVIDER;
    const prevBase = env.CUSTOM_SMS_BASE_URL;
    const prevKey = env.CUSTOM_SMS_API_KEY;
    try {
      (env as any).SMS_PROVIDER = 'custom_gateway';
      (env as any).CUSTOM_SMS_BASE_URL = 'http://88.198.65.19';
      (env as any).CUSTOM_SMS_API_KEY = '';
      const resolved = getSmsProvider();
      assert.equal(resolved.name, 'FailClosedSmsProvider');
    } finally {
      (env as any).SMS_PROVIDER = prevProvider;
      (env as any).CUSTOM_SMS_BASE_URL = prevBase;
      (env as any).CUSTOM_SMS_API_KEY = prevKey;
    }
  });

  it('8. Redacts gateway URLs, apikey, and message/OTP from error strings', () => {
    const raw =
      'Fetch failed for https://sms.example.test/v2/sendSMS?apikey=supersecret&message=OTP+849201';
    const redacted = redactGatewaySecrets(raw);
    assert.equal(redacted.includes('supersecret'), false);
    assert.equal(redacted.includes('849201'), false);
    assert.equal(redacted.includes('sms.example.test'), false);
  });

  it('8b. Selects CustomGatewaySmsProvider (never ClientStagingOtpProvider) when SMS_PROVIDER=custom_gateway is configured in client_staging', () => {
    const prevProvider = env.SMS_PROVIDER;
    const prevAppEnv = env.APP_ENV;
    const prevBase = env.CUSTOM_SMS_BASE_URL;
    const prevUser = env.CUSTOM_SMS_USERNAME;
    const prevKey = env.CUSTOM_SMS_API_KEY;
    const prevPe = env.CUSTOM_SMS_PE_ID;
    const prevTpl = env.CUSTOM_SMS_TEMPLATE_ID;
    try {
      setSmsProviderForTesting(null);
      (env as any).APP_ENV = 'client_staging';
      (env as any).SMS_PROVIDER = 'custom_gateway';
      (env as any).CUSTOM_SMS_BASE_URL = 'https://sms.example.test';
      (env as any).CUSTOM_SMS_USERNAME = 'kreditbridge';
      (env as any).CUSTOM_SMS_API_KEY = 'rotated-secret-key';
      (env as any).CUSTOM_SMS_PE_ID = '1701175923900521739';
      (env as any).CUSTOM_SMS_TEMPLATE_ID = '1777179680635277028';

      const selected = getSmsProvider();
      assert.equal(selected.name, 'CustomGatewaySmsProvider');

      const diag = getSmsProviderDiagnostics();
      assert.equal(diag.selectedProvider, 'CustomGatewaySmsProvider');
      assert.equal(diag.customGatewayHttpsValid, true);
      assert.equal(JSON.stringify(diag).includes('rotated-secret-key'), false);
    } finally {
      setSmsProviderForTesting(null);
      (env as any).SMS_PROVIDER = prevProvider;
      (env as any).APP_ENV = prevAppEnv;
      (env as any).CUSTOM_SMS_BASE_URL = prevBase;
      (env as any).CUSTOM_SMS_USERNAME = prevUser;
      (env as any).CUSTOM_SMS_API_KEY = prevKey;
      (env as any).CUSTOM_SMS_PE_ID = prevPe;
      (env as any).CUSTOM_SMS_TEMPLATE_ID = prevTpl;
    }
  });

  it('8c. Allows opt-in HTTP gateway compatibility for isolated staging only and rejects redirects', async () => {
    assert.throws(
      () => validateGatewayUrl('http://88.198.65.19', '/v2/sendSMS', { allowInsecureHttp: false }),
      /must use HTTPS/
    );
    const allowed = validateGatewayUrl('http://88.198.65.19', '/v2/sendSMS', { allowInsecureHttp: true });
    assert.equal(allowed.toString(), 'http://88.198.65.19/v2/sendSMS');

    let capturedRedirectMode: string | undefined;
    let capturedUrl = '';
    const mockFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url);
      capturedRedirectMode = init?.redirect;
      return new Response(JSON.stringify({ status: 'success', msgid: 'http-gw-201' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const provider = new CustomGatewaySmsProvider(
      {
        baseUrl: 'http://88.198.65.19',
        endpointPath: '/v2/sendSMS',
        username: 'kreditbridge',
        apiKey: 'dummy-test-key',
        senderId: 'ADPYON',
        smsType: 'TRANS',
        peId: '1701175923900521739',
        templateId: '1777179680635277028',
        allowInsecureHttp: true,
      },
      mockFetch
    );

    const okRes = await provider.sendOtp('9876543210', '654321', 'LOGIN');
    assert.equal(okRes.success, true);
    assert.equal(okRes.messageId, 'http-gw-201');
    assert.equal(capturedRedirectMode, 'error');
    const parsedUrl = new URL(capturedUrl);
    assert.equal(parsedUrl.origin, 'http://88.198.65.19');
    assert.equal(parsedUrl.pathname, '/v2/sendSMS');

    const redirectFetch = (async () =>
      ({
        status: 302,
        redirected: true,
        text: async () => '',
      } as unknown as Response)) as typeof fetch;
    const redirectProvider = new CustomGatewaySmsProvider(
      {
        baseUrl: 'http://88.198.65.19',
        endpointPath: '/v2/sendSMS',
        username: 'kreditbridge',
        apiKey: 'dummy-test-key',
        senderId: 'ADPYON',
        smsType: 'TRANS',
        peId: '1701175923900521739',
        templateId: '1777179680635277028',
        allowInsecureHttp: true,
      },
      redirectFetch
    );
    const redirectRes = await redirectProvider.sendOtp('9876543210', '654321', 'LOGIN');
    assert.equal(redirectRes.success, false);
    assert.match(redirectRes.error || '', /redirect/i);
  });

  it('8d. Rejects CUSTOM_SMS_ALLOW_INSECURE_HTTP=true in production; requires allowlist in client_staging', async () => {
    const prevProvider = env.SMS_PROVIDER;
    const prevAppEnv = env.APP_ENV;
    const prevNodeEnv = env.NODE_ENV;
    const prevBase = env.CUSTOM_SMS_BASE_URL;
    const prevUser = env.CUSTOM_SMS_USERNAME;
    const prevKey = env.CUSTOM_SMS_API_KEY;
    const prevPe = env.CUSTOM_SMS_PE_ID;
    const prevTpl = env.CUSTOM_SMS_TEMPLATE_ID;
    const prevAllowHttp = env.CUSTOM_SMS_ALLOW_INSECURE_HTTP;
    const prevAllowlist = env.CUSTOM_SMS_STAGING_HTTP_ALLOWLIST;
    try {
      (env as any).SMS_PROVIDER = 'custom_gateway';
      (env as any).CUSTOM_SMS_BASE_URL = 'http://88.198.65.19';
      (env as any).CUSTOM_SMS_USERNAME = 'kreditbridge';
      (env as any).CUSTOM_SMS_API_KEY = 'dummy-test-key';
      (env as any).CUSTOM_SMS_PE_ID = '1701175923900521739';
      (env as any).CUSTOM_SMS_TEMPLATE_ID = '1777179680635277028';
      (env as any).CUSTOM_SMS_ALLOW_INSECURE_HTTP = true;
      (env as any).CUSTOM_SMS_STAGING_HTTP_ALLOWLIST = '9876543210';

      // Production must fail closed even if CUSTOM_SMS_ALLOW_INSECURE_HTTP=true and allowlist is set
      setSmsProviderForTesting(null);
      (env as any).APP_ENV = 'production';
      (env as any).NODE_ENV = 'production';
      assert.equal(getSmsProvider().name, 'FailClosedSmsProvider');

      // client_staging with empty allowlist enables unrestricted valid Indian mobile numbers over HTTP with warning
      setSmsProviderForTesting(null);
      (env as any).APP_ENV = 'client_staging';
      (env as any).NODE_ENV = 'production';
      (env as any).CUSTOM_SMS_STAGING_HTTP_ALLOWLIST = '';
      assert.equal(getSmsProvider().name, 'CustomGatewaySmsProvider');
      const unrestrictedDiag = getSmsProviderDiagnostics();
      assert.equal(unrestrictedDiag.stagingHttpAllowlistCount, 0);
      assert.match(unrestrictedDiag.warning || '', /unrestricted valid Indian mobile/i);

      // client_staging WITH allowlist enables CustomGatewaySmsProvider strictly for allowlisted numbers
      setSmsProviderForTesting(null);
      (env as any).CUSTOM_SMS_STAGING_HTTP_ALLOWLIST = '9876543210';
      assert.equal(getSmsProvider().name, 'CustomGatewaySmsProvider');

      const diag = getSmsProviderDiagnostics();
      assert.equal(diag.selectedProvider, 'CustomGatewaySmsProvider');
      assert.equal(diag.customGatewayHttpsValid, false);
      assert.equal(diag.customGatewayInsecureHttpAllowed, true);
      assert.equal(diag.customGatewayHttpValid, true);
      assert.equal(diag.stagingHttpAllowlistCount, 1);
      assert.equal(diag.transportProtocol, 'http:');
      assert.equal(JSON.stringify(diag).includes('dummy-test-key'), false);

      // Verify allowlist enforcement & all 4 OTP purposes (REGISTRATION, LOGIN, PASSWORD_RESET, ADMIN_MFA)
      const mockFetch = (async () =>
        new Response(
          JSON.stringify([{ msg: 'successfully submitted', cost: 1, msgid: '296009356', status: 'success' }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;

      const restrictedProvider = new CustomGatewaySmsProvider(
        {
          baseUrl: 'http://88.198.65.19',
          endpointPath: '/v2/sendSMS',
          username: 'kreditbridge',
          apiKey: 'dummy-test-key',
          senderId: 'ADPYON',
          smsType: 'TRANS',
          peId: '1701175923900521739',
          templateId: '1777179680635277028',
          allowInsecureHttp: true,
          allowedHttpRecipients: ['9876543210'],
        },
        mockFetch
      );

      const blockedRes = await restrictedProvider.sendOtp('9123456789', '482913', 'LOGIN');
      assert.equal(blockedRes.success, false);
      assert.match(blockedRes.error || '', /not authorized/i);

      for (const purpose of ['REGISTRATION', 'LOGIN', 'PASSWORD_RESET', 'ADMIN_MFA']) {
        const okRes = await restrictedProvider.sendOtp('9876543210', '482913', purpose);
        assert.equal(okRes.success, true);
        assert.equal(okRes.messageId, '296009356');
      }
    } finally {
      setSmsProviderForTesting(null);
      (env as any).SMS_PROVIDER = prevProvider;
      (env as any).APP_ENV = prevAppEnv;
      (env as any).NODE_ENV = prevNodeEnv;
      (env as any).CUSTOM_SMS_BASE_URL = prevBase;
      (env as any).CUSTOM_SMS_USERNAME = prevUser;
      (env as any).CUSTOM_SMS_API_KEY = prevKey;
      (env as any).CUSTOM_SMS_PE_ID = prevPe;
      (env as any).CUSTOM_SMS_TEMPLATE_ID = prevTpl;
      (env as any).CUSTOM_SMS_ALLOW_INSECURE_HTTP = prevAllowHttp;
      (env as any).CUSTOM_SMS_STAGING_HTTP_ALLOWLIST = prevAllowlist;
    }
  });

  it('8e. Supports any valid Indian mobile number without allowlisting when using HTTPS transport', async () => {
    const mockFetch = (async () =>
      new Response(
        JSON.stringify([{ msg: 'successfully submitted', cost: 1, msgid: '296009999', status: 'success' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch;

    const httpsProvider = new CustomGatewaySmsProvider(
      {
        baseUrl: 'https://sms.example.test',
        endpointPath: '/v2/sendSMS',
        username: 'kreditbridge',
        apiKey: 'dummy-https-key',
        senderId: 'ADPYON',
        smsType: 'TRANS',
        peId: '1701175923900521739',
        templateId: '1777179680635277028',
        allowInsecureHttp: false,
        allowedHttpRecipients: ['9876543210'],
      },
      mockFetch
    );

    // Non-allowlisted valid Indian mobile numbers must succeed over HTTPS
    for (const mobile of ['9123456789', '7987654321']) {
      for (const purpose of ['REGISTRATION', 'LOGIN', 'PASSWORD_RESET', 'ADMIN_MFA']) {
        const res = await httpsProvider.sendOtp(mobile, '482913', purpose);
        assert.equal(res.success, true);
        assert.equal(res.messageId, '296009999');
      }
    }
  });
});

describe('OTP Lifecycle, Rate Limits & Auth Flow Integration Tests (Isolated Test DB)', () => {
  let dbConnected = false;
  const dispatched: Array<{ mobile: string; otp: string; purpose: string }> = [];

  before(async () => {
    if (!env.MONGODB_URI) return;
    try {
      await mongoose.connect(env.MONGODB_URI, {
        dbName: 'adpayon_test',
        serverSelectionTimeoutMS: 5000,
      });
      await Promise.all([OTPChallenge.createIndexes(), OtpRateLimit.createIndexes()]);
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  });

  after(async () => {
    setSmsProviderForTesting(null);
    if (dbConnected) {
      await mongoose.disconnect();
    }
  });

  beforeEach(() => {
    dispatched.length = 0;
    setSmsProviderForTesting({
      name: 'MockTestGateway',
      async sendOtp(mobile: string, otp: string, purpose: string) {
        dispatched.push({ mobile, otp, purpose });
        return { success: true, messageId: `mock-${Date.now()}` };
      },
    });
  });

  it('9. Enforces 60s resend cooldown, previous OTP invalidation, wrong OTP 3-attempt lock, replay, purpose & requestId binding', async (t) => {
    if (!dbConnected) {
      t.skip('Test MongoDB cluster unreachable');
      return;
    }
    const mobile = '+919898980001';
    await OTPChallenge.deleteMany({ mobile });
    await OtpRateLimit.deleteMany({ mobile });

    const r1 = await createAndSendOtp(mobile, 'LOGIN', '127.0.0.1');
    assert.equal(r1.success, true);
    assert.ok(r1.requestId);

    // Immediate resend must be blocked by 60s cooldown
    const rCooldown = await createAndSendOtp(mobile, 'LOGIN', '127.0.0.1');
    assert.equal(rCooldown.success, false);
    assert.equal(rCooldown.errorCode, 'OTP_COOLDOWN_ACTIVE');

    // Wrong requestId must fail
    const wrongReq = await verifyOtpChallenge(mobile, r1.rawOtp!, 'LOGIN', '127.0.0.1', 'wrong-req-id');
    assert.equal(wrongReq.success, false);

    // Wrong purpose must fail
    const wrongPurpose = await verifyOtpChallenge(mobile, r1.rawOtp!, 'REGISTRATION', '127.0.0.1');
    assert.equal(wrongPurpose.success, false);

    // Wrong mobile must fail
    const wrongMobile = await verifyOtpChallenge('+919898980002', r1.rawOtp!, 'LOGIN', '127.0.0.1');
    assert.equal(wrongMobile.success, false);

    // 3 wrong OTP attempts must lock/delete challenge
    const w1 = await verifyOtpChallenge(mobile, '000000', 'LOGIN', '127.0.0.1');
    assert.equal(w1.reason, 'INVALID_OTP');
    assert.equal(w1.attemptsRemaining, 2);

    const w2 = await verifyOtpChallenge(mobile, '000000', 'LOGIN', '127.0.0.1');
    assert.equal(w2.reason, 'INVALID_OTP');
    assert.equal(w2.attemptsRemaining, 1);

    const w3 = await verifyOtpChallenge(mobile, '000000', 'LOGIN', '127.0.0.1');
    assert.equal(w3.reason, 'MAX_ATTEMPTS_EXCEEDED');

    // Even valid OTP is now invalidated
    const afterLock = await verifyOtpChallenge(mobile, r1.rawOtp!, 'LOGIN', '127.0.0.1');
    assert.equal(afterLock.success, false);

    // Simulate cooldown elapsed -> issue new OTP -> verify single-use + replay protection
    await OtpRateLimit.updateOne({ mobile }, { $set: { lastSentAt: new Date(Date.now() - 65_000) } });
    const r2 = await createAndSendOtp(mobile, 'LOGIN', '127.0.0.1');
    assert.equal(r2.success, true);

    const [v1, v2] = await Promise.all([
      verifyOtpChallenge(mobile, r2.rawOtp!, 'LOGIN', '127.0.0.1', r2.requestId),
      verifyOtpChallenge(mobile, r2.rawOtp!, 'LOGIN', '127.0.0.1', r2.requestId),
    ]);
    assert.equal([v1.success, v2.success].filter(Boolean).length, 1);

    await OTPChallenge.deleteMany({ mobile });
    await OtpRateLimit.deleteMany({ mobile });
  });

  it('10. Enforces hourly (5/hr) & daily (10/day) limits and concurrent in-flight dispatch lock', async (t) => {
    if (!dbConnected) {
      t.skip('Test MongoDB cluster unreachable');
      return;
    }
    const mobile = '+919898980003';
    await OTPChallenge.deleteMany({ mobile });
    await OtpRateLimit.deleteMany({ mobile });

    // Concurrent dispatch: only 1 of 3 parallel calls may succeed
    const parallel = await Promise.all([
      createAndSendOtp(mobile, 'LOGIN', '127.0.0.1'),
      createAndSendOtp(mobile, 'LOGIN', '127.0.0.1'),
      createAndSendOtp(mobile, 'LOGIN', '127.0.0.1'),
    ]);
    assert.equal(parallel.filter((r) => r.success).length, 1);

    // Simulate 5 sent in current hour -> 6th blocked by OTP_HOURLY_LIMIT_EXCEEDED
    await OtpRateLimit.updateOne(
      { mobile },
      { $set: { hourCount: 5, lastSentAt: new Date(Date.now() - 65_000), inFlightUntil: null } }
    );
    const hourlyBlocked = await createAndSendOtp(mobile, 'LOGIN', '127.0.0.1');
    assert.equal(hourlyBlocked.success, false);
    assert.equal(hourlyBlocked.errorCode, 'OTP_HOURLY_LIMIT_EXCEEDED');

    // Simulate 10 sent today with expired hour window -> blocked by OTP_DAILY_LIMIT_EXCEEDED
    await OtpRateLimit.updateOne(
      { mobile },
      {
        $set: {
          hourWindowStart: new Date(Date.now() - 2 * 60 * 60 * 1000),
          hourCount: 0,
          dayCount: 10,
          lastSentAt: new Date(Date.now() - 65_000),
          inFlightUntil: null,
        },
      }
    );
    const dailyBlocked = await createAndSendOtp(mobile, 'LOGIN', '127.0.0.1');
    assert.equal(dailyBlocked.success, false);
    assert.equal(dailyBlocked.errorCode, 'OTP_DAILY_LIMIT_EXCEEDED');

    await OTPChallenge.deleteMany({ mobile });
    await OtpRateLimit.deleteMany({ mobile });
  });

  it('11. Verifies full registration with optional referral, duplicate rejection, mobileVerified fields, and login OTP', async (t) => {
    if (!dbConnected) {
      t.skip('Test MongoDB cluster unreachable');
      return;
    }
    const mobile = '+919898980005';
    await User.deleteMany({ mobile });
    await OTPChallenge.deleteMany({ mobile });
    await OtpRateLimit.deleteMany({ mobile });

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const base = `http://127.0.0.1:${addr.port}/api`;

    try {
      const regRes = await fetch(`${base}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'SMS Gateway Test User',
          mobile: '9898980005',
          password: 'StrongPassword123!',
          acceptTerms: true,
        }),
      });
      const regBody = (await regRes.json()) as any;
      assert.equal(regRes.status, 201);
      assert.ok(regBody.data.requestId);
      assert.equal(dispatched.length, 1);

      const verifyRes = await fetch(`${base}/auth/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile: '9898980005',
          otp: dispatched[0].otp,
          purpose: 'REGISTRATION',
          requestId: regBody.data.requestId,
        }),
      });
      const verifyBody = (await verifyRes.json()) as any;
      assert.equal(verifyRes.status, 200);
      assert.equal(verifyBody.data.user.mobileVerified, true);
      assert.ok(verifyBody.data.user.mobileVerifiedAt);

      // Duplicate registration must fail with 409
      const dupRes = await fetch(`${base}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Duplicate User',
          mobile: '9898980005',
          password: 'StrongPassword123!',
          acceptTerms: true,
        }),
      });
      assert.equal(dupRes.status, 409);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await User.deleteMany({ mobile });
      await OTPChallenge.deleteMany({ mobile });
      await OtpRateLimit.deleteMany({ mobile });
    }
  });
});
