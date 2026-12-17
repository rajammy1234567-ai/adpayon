import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose, { Types } from 'mongoose';
import { AdvertiserAccount, Campaign, Sponsor, Task, User } from '../src/models';
import {
  approveAdminAdvertiserCampaign,
  approveAdminAdvertiserTask,
  createAdvertiserCampaign,
  createAdvertiserTask,
  submitAdvertiserCampaign,
} from '../src/controllers/advertiser.controller';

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

describe('Offline-Commercial Advertiser Workflow (adpayon_test)', () => {
  let adminId: Types.ObjectId;
  let adv: any;
  let spn: any;
  let createdCampaignId: string;
  let createdTaskId: string;

  before(async () => {
    assert.ok(TEST_URI.includes('127.0.0.1:27027') && TEST_URI.includes('adpayon_test'));
    await mongoose.connect(TEST_URI, { dbName: 'adpayon_test' });
    await User.deleteMany({ mobile: '+919999900001' });
    await AdvertiserAccount.deleteMany({ mobile: '+919999900002' });
    await Sponsor.deleteMany({ sponsorId: 'SPN-XFFRNE234567' });
    await Campaign.deleteMany({ name: 'Offline Test Campaign' });
    await Task.deleteMany({ title: 'Offline Test Task' });

    const admin = await User.create({
      mobile: '+919999900001',
      name: 'Offline Admin',
      passwordHash: 'hash',
      role: 'ADMIN',
      status: 'ACTIVE',
      referralCode: 'OFFADM01',
    });
    adminId = admin._id;
    spn = await Sponsor.create({
      sponsorId: 'SPN-XFFRNE234567',
      displayName: 'Offline Brand',
      status: 'ACTIVE',
      createdBy: adminId,
    });
    adv = await AdvertiserAccount.create({
      businessName: 'Offline Brand',
      contactPerson: 'Offline Owner',
      mobile: '+919999900002',
      passwordHash: 'hash',
      status: 'ACTIVE',
      sponsorRef: spn._id,
      sponsorId: spn.sponsorId,
      budgetBalancePaise: 0,
      reservedBudgetPaise: 0,
      spentBudgetPaise: 0,
    });
  });

  after(async () => {
    await Task.deleteMany({ title: 'Offline Test Task' });
    await Campaign.deleteMany({ name: 'Offline Test Campaign' });
    await AdvertiserAccount.deleteMany({ _id: adv._id });
    await Sponsor.deleteMany({ _id: spn._id });
    await User.deleteMany({ _id: adminId });
    await mongoose.disconnect();
  });

  it('1. Advertiser creates campaign with NO budget required and submits for approval', async () => {
    const res1 = mockRes();
    await createAdvertiserCampaign(
      { body: { name: 'Offline Test Campaign' }, advertiser: adv } as any,
      res1 as any
    );
    assert.equal(res1.out.statusCode, 201);
    assert.equal(res1.out.body?.data?.campaign?.advertiserBudgetPaise, 0);
    createdCampaignId = res1.out.body.data.campaign.id;

    const res2 = mockRes();
    await submitAdvertiserCampaign(
      { params: { id: createdCampaignId }, advertiser: adv, ip: '127.0.0.1' } as any,
      res2 as any
    );
    assert.equal(res2.out.statusCode, 200);
    assert.equal(res2.out.body?.data?.submitted, true);
  });

  it('2. Admin activates offline-commercial campaign without prepaid wallet reservation', async () => {
    const res = mockRes();
    await approveAdminAdvertiserCampaign(
      { params: { id: createdCampaignId }, user: { _id: adminId, role: 'ADMIN' } } as any,
      res as any
    );
    assert.equal(res.out.statusCode, 200);
    assert.equal(res.out.body?.data?.status, 'ACTIVE');
    assert.equal(res.out.body?.data?.commercialMode, 'OFFLINE_COMMERCIAL');
  });

  it('3. Advertiser creates task with NO rewardPoints or totalCap; defaults to unlimited DRAFT', async () => {
    const res = mockRes();
    await createAdvertiserTask(
      {
        body: {
          campaignId: createdCampaignId,
          title: 'Offline Test Task',
          description: 'Follow brand instructions and submit feedback.',
          category: 'MANUAL_VERIFY',
        },
        advertiser: adv,
      } as any,
      res as any
    );
    assert.equal(res.out.statusCode, 201);
    assert.equal(res.out.body?.data?.task?.status, 'DRAFT');
    createdTaskId = res.out.body.data.task.id;
  });

  it('4. Rejects publication without offline commercial confirmation; publishes with Admin-assigned PTS', async () => {
    const resFail = mockRes();
    await approveAdminAdvertiserTask(
      {
        params: { id: createdTaskId },
        body: { action: 'APPROVE', rewardPoints: 150, offlineCommercialAuthorized: false },
        user: { _id: adminId, role: 'ADMIN' },
        ip: '127.0.0.1',
      } as any,
      resFail as any
    );
    assert.equal(resFail.out.statusCode, 400);
    assert.equal(resFail.out.body?.error?.code, 'OFFLINE_AUTH_REQUIRED');

    const resOk = mockRes();
    await approveAdminAdvertiserTask(
      {
        params: { id: createdTaskId },
        body: { action: 'APPROVE', rewardPoints: 150, offlineCommercialAuthorized: true },
        user: { _id: adminId, role: 'ADMIN' },
        ip: '127.0.0.1',
      } as any,
      resOk as any
    );
    assert.equal(resOk.out.statusCode, 200);
    assert.equal(resOk.out.body?.data?.task?.status, 'PUBLISHED');
    assert.equal(resOk.out.body?.data?.task?.rewardPoints, 150);
    assert.equal(resOk.out.body?.data?.task?.totalCap, 100_000_000);
  });
});
