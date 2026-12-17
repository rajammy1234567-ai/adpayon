import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import { CashbackClaim, ShoppingMerchant, User, WalletLedgerEntry } from '../src/models';
import {
  adminCreateMerchant,
  adminReviewCashbackClaim,
  getActiveMerchants,
} from '../src/controllers/cashback.controller';

const TEST_URI =
  'mongodb://127.0.0.1:27027/adpayon_test?replicaSet=rs0&directConnection=true';

function mockRes() {
  const out: { statusCode: number; body: any } = { statusCode: 200, body: null };
  return {
    out,
    status(code: number) {
      out.statusCode = code;
      return this;
    },
    json(payload: any) {
      out.body = payload;
      return this;
    },
  };
}

describe('Shopping & Cashback Portal Integration (adpayon_test)', () => {
  let adminId: Types.ObjectId;
  let userId: Types.ObjectId;
  let merchantId: Types.ObjectId;
  let claimId: Types.ObjectId;

  before(async () => {
    assert.ok(TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'));
    await mongoose.connect(TEST_URI, { dbName: 'adpayon_test' });
    await User.deleteMany({ mobile: { $in: ['+919999910001', '+919999910002'] } });
    await ShoppingMerchant.deleteMany({ name: 'ShopTest Merchant' });
    await CashbackClaim.deleteMany({ orderId: 'SHOPTEST-ORD-1' });
    await WalletLedgerEntry.deleteMany({ notes: { $regex: /SHOPTEST-ORD-1/ } });

    const admin = await User.create({
      mobile: '+919999910001',
      name: 'ShopTest Admin',
      passwordHash: 'hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: 'SHPADM01',
    });
    const user = await User.create({
      mobile: '+919999910002',
      name: 'ShopTest Customer',
      passwordHash: 'hash',
      role: 'USER',
      status: 'ACTIVE',
      referralCode: 'SHPCST01',
    });
    adminId = admin._id;
    userId = user._id;
  });

  after(async () => {
    await WalletLedgerEntry.deleteMany({ userId });
    await CashbackClaim.deleteMany({ orderId: 'SHOPTEST-ORD-1' });
    await ShoppingMerchant.deleteMany({ name: 'ShopTest Merchant' });
    await User.deleteMany({ _id: { $in: [adminId, userId] } });
    await mongoose.disconnect();
  });

  it('1. Admin publishes merchant and customer sees it dynamically', async () => {
    const res1 = mockRes();
    await adminCreateMerchant(
      {
        body: {
          name: 'ShopTest Merchant',
          logoUrl: 'https://example.com/logo.png',
          description: 'Test store',
          destinationUrl: 'https://example.com/store',
          cashbackTerms: 'Up to 5% PTS on verified purchase',
          isActive: true,
        },
      } as any,
      res1 as any
    );
    assert.equal(res1.out.statusCode, 201);
    merchantId = res1.out.body.data._id;

    const res2 = mockRes();
    await getActiveMerchants({} as any, res2 as any);
    assert.equal(res2.out.statusCode, 200);
    assert.ok(res2.out.body.data.some((m: any) => m.name === 'ShopTest Merchant'));
  });

  it('2. Admin approves verified claim once with audit reviewedBy; duplicate approval blocked (409)', async () => {
    const claim = await CashbackClaim.create({
      userId,
      merchantId,
      orderId: 'SHOPTEST-ORD-1',
      orderAmount: 500,
      currency: 'USD',
      claimedPoints: 250,
      proofFileId: 'proof-file-1',
      proofUrl: 'https://example.com/proof.png',
      status: 'PENDING',
    });
    claimId = claim._id;

    const resOk = mockRes();
    await adminReviewCashbackClaim(
      {
        params: { id: claimId.toString() },
        body: { decision: 'APPROVE', approvedPoints: 250, adminNotes: 'Verified invoice' },
        user: { _id: adminId },
      } as any,
      resOk as any
    );
    assert.equal(resOk.out.statusCode, 200);
    assert.equal(resOk.out.body?.data?.approvedPoints, 250);

    const updated = await CashbackClaim.findById(claimId).lean();
    assert.equal(updated?.status, 'APPROVED');
    assert.equal(updated?.reviewedBy?.toString(), adminId.toString());

    const ledgerCount = await WalletLedgerEntry.countDocuments({
      userId,
      idempotencyKey: `CASHBACK_${claimId.toString()}`,
    });
    assert.equal(ledgerCount, 1);

    // Duplicate approval must fail with 409
    const resDup = mockRes();
    await adminReviewCashbackClaim(
      {
        params: { id: claimId.toString() },
        body: { decision: 'APPROVE', approvedPoints: 250 },
        user: { _id: adminId },
      } as any,
      resDup as any
    );
    assert.equal(resDup.out.statusCode, 409);
    const ledgerCountAfter = await WalletLedgerEntry.countDocuments({ userId });
    assert.equal(ledgerCountAfter, 1);
  });
});
