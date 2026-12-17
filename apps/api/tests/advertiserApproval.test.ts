import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import { AdvertiserAccount, Sponsor, User } from '../src/models';
import { approveAdminAdvertiser } from '../src/controllers/advertiser.controller';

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

describe('Advertiser Approval — Atomic Sponsor ID Assignment Regression', () => {
  let adminId: Types.ObjectId;
  let advId: Types.ObjectId;
  let createdSponsorId: string | undefined;

  before(async () => {
    assert.ok(TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'));
    await mongoose.connect(TEST_URI, { dbName: 'adpayon_test' });
    await User.deleteMany({ mobile: '+919999880001' });
    await AdvertiserAccount.deleteMany({ mobile: '+919999880002' });
    await Sponsor.deleteMany({ displayName: 'Adv Approval Regression Co' });

    const admin = await User.create({
      mobile: '+919999880001',
      name: 'Approval Test Admin',
      passwordHash: 'hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: 'APRTEST1',
    });
    const adv = await AdvertiserAccount.create({
      businessName: 'Adv Approval Regression Co',
      contactPerson: 'QA Tester',
      mobile: '+919999880002',
      email: 'approval.reg@adpayon.test',
      passwordHash: 'hash',
      status: 'PENDING_APPROVAL',
      budgetBalancePaise: 0,
      reservedBudgetPaise: 0,
      spentBudgetPaise: 0,
    });
    adminId = admin._id;
    advId = adv._id;
  });

  after(async () => {
    await User.deleteMany({ _id: adminId });
    await AdvertiserAccount.deleteMany({ _id: advId });
    if (createdSponsorId) {
      await Sponsor.deleteMany({ sponsorId: createdSponsorId });
    }
    await Sponsor.deleteMany({ displayName: 'Adv Approval Regression Co' });
    await mongoose.disconnect();
  });

  it('1. Persists permanent unique Sponsor ID + sponsorRef atomically on approval (no Mongoose immutable drop)', async () => {
    const req: any = {
      params: { id: advId.toString() },
      body: {},
      user: { _id: adminId, role: 'ADMIN' },
      ip: '127.0.0.1',
    };
    const res = mockRes();
    await approveAdminAdvertiser(req, res as any);

    assert.equal(res.out.statusCode, 200);
    assert.equal(res.out.body?.success, true);
    const advResp = res.out.body?.data?.advertiser;
    assert.equal(advResp?.status, 'ACTIVE');
    assert.match(advResp?.sponsorId || '', /^SPN-[A-Z2-9]{12}$/);
    createdSponsorId = advResp.sponsorId;

    const dbAdv = await AdvertiserAccount.findById(advId).lean();
    assert.equal(dbAdv?.status, 'ACTIVE');
    assert.equal(dbAdv?.sponsorId, createdSponsorId);
    assert.ok(dbAdv?.sponsorRef, 'sponsorRef must be persisted on AdvertiserAccount');

    const sponsorCount = await Sponsor.countDocuments({ displayName: 'Adv Approval Regression Co' });
    assert.equal(sponsorCount, 1);
  });

  it('2. Repeated approval is idempotent and never creates duplicate Sponsor documents', async () => {
    const req: any = {
      params: { id: advId.toString() },
      body: {},
      user: { _id: adminId, role: 'ADMIN' },
      ip: '127.0.0.1',
    };
    const res = mockRes();
    await approveAdminAdvertiser(req, res as any);

    assert.equal(res.out.statusCode, 200);
    assert.equal(res.out.body?.data?.advertiser?.sponsorId, createdSponsorId);

    const sponsorCount = await Sponsor.countDocuments({ displayName: 'Adv Approval Regression Co' });
    assert.equal(sponsorCount, 1, 'Repeated approval must not create duplicate Sponsors');
  });
});
