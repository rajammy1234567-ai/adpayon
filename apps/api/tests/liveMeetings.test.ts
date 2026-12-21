import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Server } from 'node:http';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { createApp } from '../src/app';
import {
  User,
  LiveMeeting,
  NotificationCampaign,
  AdminAuditLog,
} from '../src/models';
import { createAuthSession } from '../src/services/tokenService';
import { hashPassword } from '../src/services/passwordService';
import { assertTestDatabaseIsolation } from '../src/testUtils/dbIsolation';

describe('Live Meetings & Training Integration Tests', () => {
  const app = createApp();
  let server: Server;
  let baseUrl: string;
  let isSuiteBlocked = false;

  const runHex = crypto.randomBytes(4).toString('hex');
  let adminUser: any;
  let userA: any;
  let userB: any;
  let adminToken: string;
  let userAToken: string;
  let userBToken: string;
  const createdMeetingIds: string[] = [];

  before(async () => {
    const isolation = await assertTestDatabaseIsolation();
    if (!isolation.allowed) {
      isSuiteBlocked = true;
      return;
    }

    server = app.listen(0);
    const addr = server.address() as any;
    baseUrl = `http://127.0.0.1:${addr.port}/api`;

    const pwHash = await hashPassword('MeetingTest!2026');
    adminUser = await User.create({
      name: `Meet Admin ${runHex}`,
      mobile: `+919881${crypto.randomInt(100000, 999999)}`,
      passwordHash: pwHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      mobileVerified: true,
      referralCode: `MADM${runHex.toUpperCase()}`,
    });

    userA = await User.create({
      name: `Meet UserA ${runHex}`,
      mobile: `+919882${crypto.randomInt(100000, 999999)}`,
      passwordHash: pwHash,
      role: 'USER',
      status: 'ACTIVE',
      mobileVerified: true,
      referralCode: `MUSA${runHex.toUpperCase()}`,
    });

    userB = await User.create({
      name: `Meet UserB ${runHex}`,
      mobile: `+919883${crypto.randomInt(100000, 999999)}`,
      passwordHash: pwHash,
      role: 'USER',
      status: 'ACTIVE',
      mobileVerified: true,
      referralCode: `MUSB${runHex.toUpperCase()}`,
    });

    const adminSession = await createAuthSession(
      adminUser._id,
      adminUser.role,
      adminUser.mobile,
      'liveMeetings.test',
      '127.0.0.1'
    );
    const sessionA = await createAuthSession(
      userA._id,
      userA.role,
      userA.mobile,
      'liveMeetings.test',
      '127.0.0.1'
    );
    const sessionB = await createAuthSession(
      userB._id,
      userB.role,
      userB.mobile,
      'liveMeetings.test',
      '127.0.0.1'
    );

    adminToken = adminSession.accessToken;
    userAToken = sessionA.accessToken;
    userBToken = sessionB.accessToken;
  });

  after(async () => {
    if (createdMeetingIds.length > 0) {
      await LiveMeeting.deleteMany({ _id: { $in: createdMeetingIds } });
      await NotificationCampaign.deleteMany({
        'sourceEntity.entityType': 'LiveMeeting',
        'sourceEntity.entityId': { $in: createdMeetingIds },
      });
      await AdminAuditLog.deleteMany({
        targetEntity: 'LiveMeeting',
        targetId: { $in: createdMeetingIds },
      });
    }
    if (adminUser || userA || userB) {
      await User.deleteMany({
        _id: { $in: [adminUser?._id, userA?._id, userB?._id].filter(Boolean) },
      });
    }
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await mongoose.disconnect();
  });

  it('rejects customer access to admin meeting endpoints', async (t) => {
    if (isSuiteBlocked) return t.skip('Test DB isolation blocked');
    const res = await fetch(`${baseUrl}/admin/meetings`, {
      headers: { Authorization: `Bearer ${userAToken}` },
    });
    assert.equal(res.status, 403);
  });

  it('rejects invalid non-HTTPS or non-Meet/Zoom URLs', async (t) => {
    if (isSuiteBlocked) return t.skip('Test DB isolation blocked');
    const futureIso = new Date(Date.now() + 3600_000).toISOString();

    const badHost = await fetch(`${baseUrl}/admin/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: 'Invalid Host',
        platform: 'GOOGLE_MEET',
        meetingUrl: 'https://evil.example.com/abc-defg-hij',
        scheduledAt: futureIso,
        durationMinutes: 45,
      }),
    });
    assert.equal(badHost.status, 400);

    const badZoomPath = await fetch(`${baseUrl}/admin/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: 'Invalid Zoom Path',
        platform: 'ZOOM',
        meetingUrl: 'https://us02web.zoom.us/about',
        scheduledAt: futureIso,
        durationMinutes: 45,
      }),
    });
    assert.equal(badZoomPath.status, 400);
  });

  it('creates, publishes, announces, targets selected users, and handles cancel/complete states', async (t) => {
    if (isSuiteBlocked) return t.skip('Test DB isolation blocked');
    const futureIso = new Date(Date.now() + 3600_000).toISOString();

    // 1. Create & publish ALL_USERS Google Meet + announcement
    const createRes1 = await fetch(`${baseUrl}/admin/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: `Orientation ${runHex}`,
        description: 'Live onboarding session',
        platform: 'GOOGLE_MEET',
        meetingUrl: 'https://meet.google.com/abc-defg-hij',
        scheduledAt: futureIso,
        durationMinutes: 60,
        audienceType: 'ALL_USERS',
        publishImmediately: true,
        sendAnnouncement: true,
      }),
    });
    assert.equal(createRes1.status, 201);
    const body1: any = await createRes1.json();
    assert.equal(body1.success, true);
    assert.equal(body1.data.announcementCreated, true);
    const meetId1 = body1.data.meeting.id;
    createdMeetingIds.push(meetId1);

    // Verify notification campaign created with LiveMeetings deep link
    const notif = await NotificationCampaign.findOne({
      'sourceEntity.entityType': 'LiveMeeting',
      'sourceEntity.entityId': meetId1,
    }).lean();
    assert.ok(notif);
    assert.equal(notif?.deepLink?.screen, 'LiveMeetings');

    // 2. Create SELECTED_USERS Zoom meeting for userA only
    const createRes2 = await fetch(`${baseUrl}/admin/meetings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: `VIP Zoom ${runHex}`,
        platform: 'ZOOM',
        meetingUrl: 'https://us02web.zoom.us/j/98765432100',
        scheduledAt: futureIso,
        durationMinutes: 30,
        audienceType: 'SELECTED_USERS',
        targetUserIds: [userA._id.toString()],
        publishImmediately: true,
      }),
    });
    assert.equal(createRes2.status, 201);
    const body2: any = await createRes2.json();
    const meetId2 = body2.data.meeting.id;
    createdMeetingIds.push(meetId2);

    // 3. Verify audience visibility: userA sees both, userB sees only meetId1
    const listA: any = await (
      await fetch(`${baseUrl}/meetings`, { headers: { Authorization: `Bearer ${userAToken}` } })
    ).json();
    const idsA = (listA.data.meetings || []).map((m: any) => m.id);
    assert.ok(idsA.includes(meetId1));
    assert.ok(idsA.includes(meetId2));

    const listB: any = await (
      await fetch(`${baseUrl}/meetings`, { headers: { Authorization: `Bearer ${userBToken}` } })
    ).json();
    const idsB = (listB.data.meetings || []).map((m: any) => m.id);
    assert.ok(idsB.includes(meetId1));
    assert.ok(!idsB.includes(meetId2));

    // 4. Cancel meetId2 & verify userA sees CANCELLED and empty meetingUrl
    const cancelRes = await fetch(`${baseUrl}/admin/meetings/${meetId2}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ reason: 'Rescheduled' }),
    });
    assert.equal(cancelRes.status, 200);

    // 5. Complete meetId1
    const completeRes = await fetch(`${baseUrl}/admin/meetings/${meetId1}/complete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(completeRes.status, 200);

    const listAAfter: any = await (
      await fetch(`${baseUrl}/meetings`, { headers: { Authorization: `Bearer ${userAToken}` } })
    ).json();
    const m1After = listAAfter.data.meetings.find((m: any) => m.id === meetId1);
    const m2After = listAAfter.data.meetings.find((m: any) => m.id === meetId2);
    assert.equal(m1After.displayStatus, 'COMPLETED');
    assert.equal(m1After.canJoin, false);
    assert.equal(m2After.displayStatus, 'CANCELLED');
    assert.equal(m2After.canJoin, false);
    assert.equal(m2After.meetingUrl, '');
  });
});
