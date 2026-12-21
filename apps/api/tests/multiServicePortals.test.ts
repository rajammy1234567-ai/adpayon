import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AdmitadAffiliateProvider,
  CuelinksAffiliateProvider,
  DisabledAffiliateProvider,
  getAffiliateProvider,
} from '../src/services/affiliate/affiliateProvider';
import { DisabledRechargeProvider } from '../src/services/recharge/rechargeProvider';

describe('Multi-Service Portal Adapters — Affiliate & Bharat Connect Contracts', () => {
  it('1. Affiliate provider defaults to Disabled and fails closed without credentials', async () => {
    const provider = getAffiliateProvider();
    assert.equal(provider.name, 'disabled');
    assert.equal(provider.isEnabled, false);
    const offers = await provider.syncAuthorizedOffers();
    assert.deepEqual(offers, []);
    assert.throws(() => provider.parsePostbackConversion({}), /AFFILIATE_PROVIDER_DISABLED/);
  });

  it('2. Admitad & Cuelinks generate opaque non-PII subid links and normalize conversion statuses', () => {
    const admitad = new AdmitadAffiliateProvider('cid', 'csec', 'wid');
    const ref = admitad.buildOpaqueTrackingRef('64abc123', '64def456');
    assert.match(ref, /^ADP-[A-F0-9]{20}$/);
    assert.equal(ref.includes('+91'), false);

    const link = admitad.buildAffiliateDeepLink('https://example.com/product', ref);
    assert.ok(link.includes(`subid=${ref}`));

    const conv = admitad.parsePostbackConversion({
      subid: ref,
      action_id: 'ADM-9001',
      campaign_id: 'CMP-12',
      order_sum: '1499.00',
      payment_sum: '74.95',
      payment_status: 'approved',
      currency: 'INR',
    });
    assert.equal(conv.status, 'APPROVED');
    assert.equal(conv.orderValueMinorUnits, 149900);
    assert.equal(conv.commissionMinorUnits, 7495);

    const cuelinks = new CuelinksAffiliateProvider('cue-key');
    const rev = cuelinks.parsePostbackConversion({
      subid: ref,
      transaction_id: 'CUE-55',
      status: 'cancelled',
      sale_amount: '500',
      user_commission: '25',
    });
    assert.equal(rev.status, 'REVERSED');
    assert.equal(rev.commissionMinorUnits, 2500);
  });

  it('3. DisabledRechargeProvider exposes preview operators/plans but blocks live execution', async () => {
    const p = new DisabledRechargeProvider();
    assert.equal(p.isEnabled, false);
    const ops = await p.getOperators();
    assert.equal(ops.length, 4);
    const jioPlans = await p.getPlans('JIO');
    assert.ok(jioPlans.length >= 1);
    const res = await p.submitRecharge();
    assert.equal(res.outcome, 'FAILED');
    assert.equal(res.errorCode, 'PROVIDER_DISABLED');
  });
});
