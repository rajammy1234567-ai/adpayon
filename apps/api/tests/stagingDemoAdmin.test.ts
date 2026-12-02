import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIENT_DEMO_ADMIN_MOBILE,
  isClientDemoPasswordOnlyAllowed,
  isDemoAdminRouteAllowed,
  isDemoAdminUser,
} from '../src/services/stagingDemoAdmin';
import { env } from '../src/config/env';

test('stagingDemoAdmin: allows password-only login strictly for designated demo account in client_staging', () => {
  const prevAppEnv = env.APP_ENV;
  try {
    (env as any).APP_ENV = 'client_staging';

    const validDemoAdmin = {
      role: 'ADMIN' as const,
      status: 'ACTIVE' as const,
      mobile: CLIENT_DEMO_ADMIN_MOBILE,
      metadata: {
        accountType: 'CLIENT_DEMO_ADMIN',
        isDemoAdmin: true,
        demoPasswordOnly: true,
      },
    };

    assert.equal(isDemoAdminUser(validDemoAdmin), true);
    assert.equal(isClientDemoPasswordOnlyAllowed(validDemoAdmin, 'adpayon_client_staging'), true);

    // Owner/Super-Admin must NEVER bypass 2FA
    const ownerAdmin = {
      role: 'ADMIN' as const,
      status: 'ACTIVE' as const,
      mobile: '+919876543210',
      metadata: {
        accountType: 'CLIENT_DEMO_ADMIN',
        isDemoAdmin: true,
        demoPasswordOnly: true,
      },
    };
    assert.equal(isClientDemoPasswordOnlyAllowed(ownerAdmin, 'adpayon_client_staging'), false);

    // Unauthorized or non-demo admin must NEVER bypass 2FA
    const regularAdmin = {
      role: 'ADMIN' as const,
      status: 'ACTIVE' as const,
      mobile: CLIENT_DEMO_ADMIN_MOBILE,
      metadata: {},
    };
    assert.equal(isClientDemoPasswordOnlyAllowed(regularAdmin, 'adpayon_client_staging'), false);

    // Production DB or production APP_ENV must NEVER allow password-only login
    assert.equal(isClientDemoPasswordOnlyAllowed(validDemoAdmin, 'adpayon_prod'), false);
    (env as any).APP_ENV = 'production';
    assert.equal(isClientDemoPasswordOnlyAllowed(validDemoAdmin, 'adpayon_client_staging'), false);
  } finally {
    (env as any).APP_ENV = prevAppEnv;
  }
});

test('stagingDemoAdmin: RBAC allows preview GET routes and blocks destructive, payout, credential, and security mutations', () => {
  // Allowed preview routes
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/metrics').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/users').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/offers').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/news').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/videos').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/referrals/overview').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/referrals/users').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/ads/config').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/auth/logout').allowed, true);

  // Blocked sensitive/destructive/payout/security routes
  assert.equal(isDemoAdminRouteAllowed('DELETE', '/api/admin/offers/123').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('DELETE', '/api/admin/news/123').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/withdrawals/123/review').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/redemption-policy').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/config').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/referrals/policy').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/referrals/ledger/123/reverse').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/campaigns/123/reveal-secret').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/audit-logs').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/referrals/audit').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/ads/config').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/staging/demo-admin').allowed, false);
});
