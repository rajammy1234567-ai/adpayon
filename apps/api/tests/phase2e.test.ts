import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import { RechargeTransaction, User, WalletLedgerEntry } from '../src/models';
import {
  DisabledRechargeProvider,
  MockRechargeProvider,
  setRechargeProviderOverride,
} from '../src/services/recharge/rechargeProvider';
import {
  getAvailableRedeemablePoints,
  initiateRecharge,
  maskRechargeMobile,
  RechargeError,
  refreshOrReconcileRecharge,
} from '../src/services/recharge/rechargeService';

const TEST_URI =
  process.env.MONGODB_URI ||
  'mongodb://127.0.0.1:27027/adpayon_test?replicaSet=rs0&directConnection=true';

describe('Phase 2E — Provider-Ready Mobile Recharge & Financial Settlement', () => {
  const mockProvider = new MockRechargeProvider();
  let customerId: Types.ObjectId;

  before(async () => {
    assert.ok(
      TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'),
      'Safety guard: Phase 2E tests must run exclusively against local adpayon_test!'
    );
    await mongoose.connect(TEST_URI);
    await Promise.all([
      RechargeTransaction.createIndexes(),
      WalletLedgerEntry.createIndexes(),
    ]);
    const cust = await User.create({
      mobile: '+919999880001',
      name: 'P2E Test Customer',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: 'P2ECST01',
    });
    customerId = cust._id;
  });

  after(async () => {
    setRechargeProviderOverride(null);
    await Promise.all([
      RechargeTransaction.deleteMany({}),
      WalletLedgerEntry.deleteMany({ idempotencyKey: /^(p2e-|rch-)/ }),
      User.deleteMany({ mobile: /^\+91999988/ }),
    ]);
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    mockProvider.reset();
    setRechargeProviderOverride(mockProvider);
    await Promise.all([
      RechargeTransaction.deleteMany({}),
      WalletLedgerEntry.deleteMany({ idempotencyKey: /^(p2e-|rch-)/ }),
    ]);
    // Credit 30,000 redeemable coins (₹300.00 INR at 100 coins = ₹1.00)
    await WalletLedgerEntry.create({
      userId: customerId,
      entryType: 'ADMIN_ADJUSTMENT',
      amountPaise: 30_000,
      pointsEquivalent: 30_000,
      status: 'CONFIRMED',
      balanceBeforePaise: 0,
      balanceAfterPaise: 30_000,
      idempotencyKey: `p2e-seed-${new Types.ObjectId()}`,
      metadata: { rewardPolicy: 'REDEEMABLE_V1', points: 30_000 },
    });
  });

  it('1. Disabled provider fails closed without touching wallet', async () => {
    setRechargeProviderOverride(new DisabledRechargeProvider());
    await assert.rejects(
      () =>
        initiateRecharge({
          userId: customerId,
          mobile: '+919876543210',
          operatorCode: 'JIO',
          planId: 'SB-JIO-199',
          idempotencyKey: 'p2e-disabled-001',
        }),
      (err: any) => err instanceof RechargeError && err.code === 'RECHARGE_PROVIDER_DISABLED'
    );
    assert.equal(await getAvailableRedeemablePoints(customerId), 30_000);
  });

  it('2. Successful mock recharge settles exactly once and blocks post-success refund', async () => {
    mockProvider.nextOutcome = 'SUCCESS';
    const { transaction, duplicate } = await initiateRecharge({
      userId: customerId,
      mobile: '+919876543210',
      operatorCode: 'JIO',
      planId: 'SB-JIO-199', // ₹199 -> 19,900 pts
      idempotencyKey: 'p2e-ok-001',
    });

    assert.equal(duplicate, false);
    assert.equal(transaction.status, 'SUCCESS');
    assert.equal(transaction.pointsRequired, 19_900);
    assert.ok(transaction.rechargeCode.startsWith('RCH-'));
    assert.equal(await getAvailableRedeemablePoints(customerId), 10_100);

    // Duplicate retry must NOT call provider again
    const retry = await initiateRecharge({
      userId: customerId,
      mobile: '+919876543210',
      operatorCode: 'JIO',
      planId: 'SB-JIO-199',
      idempotencyKey: 'p2e-ok-001',
    });
    assert.equal(retry.duplicate, true);
    assert.equal(mockProvider.submitCalls, 1);

    // Post-success refund MUST be rejected
    await assert.rejects(
      () =>
        refreshOrReconcileRecharge({
          transactionId: transaction._id,
          adminOverride: { action: 'REFUND', notes: 'Should fail', adminId: customerId },
        }),
      (err: any) => err instanceof RechargeError && err.code === 'CANNOT_REFUND_SUCCESS'
    );
  });

  it('3. Insufficient points rejected without creating transaction or ledger hold', async () => {
    await assert.rejects(
      () =>
        initiateRecharge({
          userId: customerId,
          mobile: '+919876543210',
          operatorCode: 'AIRTEL',
          planId: 'SB-AIRTEL-349', // ₹349 -> 34,900 pts > 30,000
          idempotencyKey: 'p2e-low-001',
        }),
      (err: any) => err instanceof RechargeError && err.code === 'INSUFFICIENT_POINTS'
    );
    assert.equal(await RechargeTransaction.countDocuments({}), 0);
  });

  it('4. Confirmed failure refunds reserved points exactly once', async () => {
    mockProvider.nextOutcome = 'FAILED';
    const { transaction } = await initiateRecharge({
      userId: customerId,
      mobile: '+919876543210',
      operatorCode: 'JIO',
      planId: 'SB-JIO-199',
      idempotencyKey: 'p2e-fail-001',
    });

    assert.equal(transaction.status, 'REFUNDED');
    assert.equal(await getAvailableRedeemablePoints(customerId), 30_000);
    assert.equal(
      await WalletLedgerEntry.countDocuments({
        entryType: 'WITHDRAWAL_REVERSED',
        referenceId: transaction._id,
      }),
      1
    );
  });

  it('5. Ambiguous timeout enters RECONCILIATION_REQUIRED and recovers via status enquiry', async () => {
    mockProvider.nextOutcome = 'AMBIGUOUS';
    const { transaction } = await initiateRecharge({
      userId: customerId,
      mobile: '+919876543210',
      operatorCode: 'JIO',
      planId: 'SB-JIO-199',
      idempotencyKey: 'p2e-amb-001',
    });

    assert.equal(transaction.status, 'RECONCILIATION_REQUIRED');
    // Points remain reserved (30,000 - 19,900 = 10,100 available) until verified!
    assert.equal(await getAvailableRedeemablePoints(customerId), 10_100);

    // Provider later confirms SUCCESS on status enquiry
    mockProvider.statusOverrides.set(transaction.rechargeCode, {
      outcome: 'SUCCESS',
      providerRef: 'MOCK-RECOVERED-1',
    });
    const recovered = await refreshOrReconcileRecharge({ transactionId: transaction._id });
    assert.equal(recovered.status, 'SUCCESS');
    assert.equal(await getAvailableRedeemablePoints(customerId), 10_100);
    assert.equal(mockProvider.submitCalls, 1, 'Must never blindly resubmit on ambiguous timeout');
    assert.equal(maskRechargeMobile('+919876543210'), '+91 98****3210');
  });
});
