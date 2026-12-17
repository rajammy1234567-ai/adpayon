import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import { AdvertiserAccount, Campaign, Sponsor, User } from '../src/models';
import { submitAdvertiserCampaign } from '../src/controllers/advertiser.controller';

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

describe('Advertiser Campaign Submission Regression (adpayon_test)', () => {
  let adminId: Types.ObjectId;
  let advA: any;
  let advB: any;
  let spnA: any;
  let spnB: any;
  let draftCamp: any;
  let activeCamp: any;
  let underfundedCamp: any;

  before(async () => {
    assert.ok(TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'));
    await mongoose.connect(TEST_URI, { dbName: 'adpayon_test' });

    await User.deleteMany({ mobile: '+919999890001' });
    await AdvertiserAccount.deleteMany({ mobile: { $in: ['+919999890002', '+919999890003'] } });
    await Sponsor.deleteMany({ sponsorId: { $in: ['SPN-SUBMTTA23456', 'SPN-SUBMTTB23456'] } });
    await Campaign.deleteMany({ name: { $regex: /^SubTest / } });

    const admin = await User.create({
      mobile: '+919999890001',
      name: 'SubTest Admin',
      passwordHash: 'hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: 'SUBADM01',
    });
    adminId = admin._id;

    spnA = await Sponsor.create({ sponsorId: 'SPN-SUBMTTA23456', displayName: 'SubTest A', status: 'ACTIVE', createdBy: adminId });
    spnB = await Sponsor.create({ sponsorId: 'SPN-SUBMTTB23456', displayName: 'SubTest B', status: 'ACTIVE', createdBy: adminId });

    advA = await AdvertiserAccount.create({
      businessName: 'SubTest A',
      contactPerson: 'Owner A',
      mobile: '+919999890002',
      passwordHash: 'hash',
      status: 'ACTIVE',
      sponsorRef: spnA._id,
      sponsorId: spnA.sponsorId,
      budgetBalancePaise: 50_000,
      reservedBudgetPaise: 0,
      spentBudgetPaise: 0,
    });
    advB = await AdvertiserAccount.create({
      businessName: 'SubTest B',
      contactPerson: 'Owner B',
      mobile: '+919999890003',
      passwordHash: 'hash',
      status: 'ACTIVE',
      sponsorRef: spnB._id,
      sponsorId: spnB.sponsorId,
      budgetBalancePaise: 50_000,
      reservedBudgetPaise: 0,
      spentBudgetPaise: 0,
    });

    draftCamp = await Campaign.create({
      sponsorRef: spnA._id,
      sponsorId: spnA.sponsorId,
      name: 'SubTest Draft Campaign',
      advertiserName: advA.businessName,
      status: 'DRAFT',
      isSandbox: true,
      advertiserBudgetPaise: 20_000,
      spentBudgetPaise: 0,
      authorizedAgreementRef: 'SUB-AGR-1',
      webhookSecret: 'sub_webhook_secret_32chars_ok_123',
      createdBy: advA._id,
    });
    activeCamp = await Campaign.create({
      sponsorRef: spnA._id,
      sponsorId: spnA.sponsorId,
      name: 'SubTest Active Campaign',
      advertiserName: advA.businessName,
      status: 'ACTIVE',
      isSandbox: true,
      advertiserBudgetPaise: 10_000,
      spentBudgetPaise: 0,
      authorizedAgreementRef: 'SUB-AGR-2',
      webhookSecret: 'sub_webhook_secret_32chars_ok_456',
      createdBy: advA._id,
    });
    underfundedCamp = await Campaign.create({
      sponsorRef: spnA._id,
      sponsorId: spnA.sponsorId,
      name: 'SubTest Overbudget Campaign',
      advertiserName: advA.businessName,
      status: 'DRAFT',
      isSandbox: true,
      advertiserBudgetPaise: 999_000,
      spentBudgetPaise: 0,
      authorizedAgreementRef: 'SUB-AGR-3',
      webhookSecret: 'sub_webhook_secret_32chars_ok_789',
      createdBy: advA._id,
    });
  });

  after(async () => {
    await Campaign.deleteMany({ name: { $regex: /^SubTest / } });
    await AdvertiserAccount.deleteMany({ _id: { $in: [advA._id, advB._id] } });
    await Sponsor.deleteMany({ _id: { $in: [spnA._id, spnB._id] } });
    await User.deleteMany({ _id: adminId });
    await mongoose.disconnect();
  });

  it('1. Owning advertiser submits DRAFT campaign successfully', async () => {
    const res = mockRes();
    await submitAdvertiserCampaign(
      { params: { id: draftCamp._id.toString() }, advertiser: advA, ip: '127.0.0.1' } as any,
      res as any
    );
    assert.equal(res.out.statusCode, 200);
    assert.equal(res.out.body?.success, true);
    assert.equal(res.out.body?.data?.submitted, true);
  });

  it('2. Blocks cross-advertiser campaign submission (strict isolation)', async () => {
    const res = mockRes();
    await submitAdvertiserCampaign(
      { params: { id: draftCamp._id.toString() }, advertiser: advB, ip: '127.0.0.1' } as any,
      res as any
    );
    assert.equal(res.out.statusCode, 404);
    assert.equal(res.out.body?.error?.code, 'NOT_FOUND');
  });

  it('3. Duplicate submission on ACTIVE campaign is idempotent', async () => {
    const res = mockRes();
    await submitAdvertiserCampaign(
      { params: { id: activeCamp._id.toString() }, advertiser: advA, ip: '127.0.0.1' } as any,
      res as any
    );
    assert.equal(res.out.statusCode, 200);
    assert.equal(res.out.body?.data?.campaign?.status, 'ACTIVE');
  });

  it('4. Rejects submission when campaign budget exceeds available advertiser balance', async () => {
    const res = mockRes();
    await submitAdvertiserCampaign(
      { params: { id: underfundedCamp._id.toString() }, advertiser: advA, ip: '127.0.0.1' } as any,
      res as any
    );
    assert.equal(res.out.statusCode, 409);
    assert.equal(res.out.body?.error?.code, 'INSUFFICIENT_ADVERTISER_BUDGET');
  });
});
