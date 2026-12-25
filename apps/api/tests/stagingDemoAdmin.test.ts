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

test('stagingDemoAdmin: RBAC allowlist permits staging content CRUD and blocks payouts, secrets, policy, and security mutations', () => {
  // Allowed read/analytics routes
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/metrics').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/users').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/withdrawals').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/referrals/overview').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/referrals/users').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/referrals/ledger').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/ranks/policy').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/ads/config').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/attendance/settings').allowed, true);

  // Allowed staging content management & upload mutations
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/auth/logout').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/uploads/media').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/banners').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/banners/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('DELETE', '/api/admin/banners/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/videos').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/videos/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('DELETE', '/api/admin/videos/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/news').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PATCH', '/api/admin/news/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/news/abc123/publish').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/news/abc123/unpublish').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('DELETE', '/api/admin/news/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/offers').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/offers/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('DELETE', '/api/admin/offers/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/tasks').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PATCH', '/api/admin/tasks/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/tasks/abc123/publish').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/tasks/abc123/pause').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/categories').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/categories/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('DELETE', '/api/admin/categories/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/campaigns').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PATCH', '/api/admin/campaigns/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/shopping/merchants').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/shopping/merchants/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('DELETE', '/api/admin/shopping/merchants/abc123').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/play-earn/configs/SPIN_WHEEL').allowed, true);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/ads/config').allowed, true);

  // Strictly blocked sensitive/payout/reward/policy/security routes
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/withdrawals/123/review').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/offer-submissions/123/review').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/shopping/claims/123/review').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/play-earn/attempts/123/review').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/attendance/records/123/review').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/tasks/completions/123/review').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/referrals/ledger/123/reverse').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/redemption-policy').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/referrals/policy').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/ranks/policy').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/config').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/attendance/settings').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/campaigns/123/reveal-secret').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/audit-logs').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('GET', '/api/admin/referrals/audit').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/staging/demo-admin').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('PUT', '/api/admin/auth/admin-mobile').allowed, false);
  assert.equal(isDemoAdminRouteAllowed('POST', '/api/admin/auth/client-admins').allowed, false);
});
