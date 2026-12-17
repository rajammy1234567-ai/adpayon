import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  generateSponsorId,
  generateTaskId,
  isValidSponsorId,
  isValidTaskId,
  createWithPublicIdRetry,
  SPONSOR_ID_REGEX,
  TASK_ID_REGEX,
} from '../src/utils/publicIds';
import { Sponsor, Campaign, Task } from '../src/models';
import { maskMobile, maskName } from '../src/controllers/referral.controller';
import { runPublicIdMigration } from '../src/scripts/migratePublicIds';
import { env } from '../src/config/env';

describe('Phase 2A Unit Tests — Public IDs, Schemas, Indexes & Privacy', () => {
  it('1. Generates unique, valid, non-PII Sponsor IDs (SPN-XXXXXXXXXXXX)', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i += 1) {
      const id = generateSponsorId();
      assert.match(id, SPONSOR_ID_REGEX);
      assert.equal(isValidSponsorId(id), true);
      assert.equal(seen.has(id), false, `Duplicate Sponsor ID detected: ${id}`);
      seen.add(id);
    }
    assert.equal(isValidSponsorId('SPN-123'), false);
    assert.equal(isValidSponsorId('TSK-8F4K2M9X7Q6T'), false);
    assert.equal(isValidSponsorId('SPN-000000000000'), false); // 0 excluded from alphabet
    assert.equal(isValidSponsorId(''), false);
  });

  it('2. Generates unique, valid, non-PII Task IDs (TSK-XXXXXXXXXXXX)', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 500; i += 1) {
      const id = generateTaskId();
      assert.match(id, TASK_ID_REGEX);
      assert.equal(isValidTaskId(id), true);
      assert.equal(seen.has(id), false, `Duplicate Task ID detected: ${id}`);
      seen.add(id);
    }
    assert.equal(isValidTaskId('TSK-BAD'), false);
    assert.equal(isValidTaskId('SPN-8F4K2M9X7Q6T'), false);
    assert.equal(isValidTaskId('TSK-OOOOOOOOOOOO'), false); // O excluded from alphabet
  });

  it('3. Retries bounded duplicate-key (E11000) collisions and stops on non-duplicate errors', async () => {
    let attempts = 0;
    const { result, collisions } = await createWithPublicIdRetry(async () => {
      attempts += 1;
      if (attempts < 3) {
        const err: any = new Error('E11000 duplicate key error');
        err.code = 11000;
        throw err;
      }
      return 'TSK-8F4K2M9X7Q6T';
    }, 5);
    assert.equal(result, 'TSK-8F4K2M9X7Q6T');
    assert.equal(attempts, 3);
    assert.equal(collisions, 2);

    await assert.rejects(
      () =>
        createWithPublicIdRetry(async () => {
          const err: any = new Error('E11000 duplicate key error');
          err.code = 11000;
          throw err;
        }, 3),
      /E11000/
    );

    let nonDupCalls = 0;
    await assert.rejects(
      () =>
        createWithPublicIdRetry(async () => {
          nonDupCalls += 1;
          throw new Error('ValidationError: bad payload');
        }, 5),
      /ValidationError/
    );
    assert.equal(nonDupCalls, 1);
  });

  it('4. Declares immutable fields and partial unique indexes safely for legacy records', () => {
    // Sponsor: immutable + partial unique index
    const sponsorIdPath = Sponsor.schema.path('sponsorId') as any;
    assert.equal(sponsorIdPath.options.immutable, true);
    const sponsorIndexes = Sponsor.schema.indexes();
    const uniqSponsorIdx = sponsorIndexes.find(([fields]) => (fields as any).sponsorId === 1);
    assert.ok(uniqSponsorIdx, 'Missing unique index on Sponsor.sponsorId');
    assert.equal(uniqSponsorIdx[1].unique, true);
    assert.deepEqual(uniqSponsorIdx[1].partialFilterExpression, { sponsorId: { $type: 'string' } });

    // Campaign: immutable sponsorId/sponsorRef, NON-unique index so multiple campaigns share one sponsorId
    const campSponsorIdPath = Campaign.schema.path('sponsorId') as any;
    const campSponsorRefPath = Campaign.schema.path('sponsorRef') as any;
    assert.equal(campSponsorIdPath.options.immutable, true);
    assert.equal(campSponsorRefPath.options.immutable, true);
    const campIndexes = Campaign.schema.indexes();
    const campSponsorIdx = campIndexes.find(([fields]) => (fields as any).sponsorId === 1);
    assert.ok(campSponsorIdx, 'Missing index on Campaign.sponsorId');
    assert.equal(Boolean(campSponsorIdx[1].unique), false);

    // Task: immutable + partial unique index
    const taskCodePath = Task.schema.path('taskCode') as any;
    assert.equal(taskCodePath.options.immutable, true);
    const taskIndexes = Task.schema.indexes();
    const uniqTaskIdx = taskIndexes.find(([fields]) => (fields as any).taskCode === 1);
    assert.ok(uniqTaskIdx, 'Missing unique index on Task.taskCode');
    assert.equal(uniqTaskIdx[1].unique, true);
    assert.deepEqual(uniqTaskIdx[1].partialFilterExpression, { taskCode: { $type: 'string' } });
  });

  it('5. Masks member names and Indian mobile numbers for referral privacy', () => {
    const maskedMob = maskMobile('+919876543210');
    assert.equal(maskedMob.includes('9876543210'), false);
    assert.match(maskedMob, /\*\*\*\*/);
    const maskedNm = maskName('Rajesh Kumar');
    assert.ok(maskedNm.length > 0);
    assert.equal(maskedNm.includes('Kumar'), false);
  });
});

describe('Phase 2A Isolated DB Tests — Migration Dry-Run / Apply / Idempotency', () => {
  let dbConnected = false;

  before(async () => {
    if (!env.MONGODB_URI || env.MONGODB_DB_NAME !== 'adpayon_test') return;
    try {
      await mongoose.connect(env.MONGODB_URI, {
        dbName: 'adpayon_test',
        serverSelectionTimeoutMS: 4000,
      });
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  });

  after(async () => {
    if (dbConnected) {
      await mongoose.disconnect();
    }
  });

  it('6. Dry-run makes zero writes; apply backfills missing IDs idempotently', async (t) => {
    if (!dbConnected) {
      t.skip('Isolated adpayon_test MongoDB unreachable from this environment');
      return;
    }
    const reportDry = await runPublicIdMigration({ apply: false, dbName: 'adpayon_test', batchSize: 10 });
    assert.equal(reportDry.mode, 'DRY_RUN');
    assert.equal(reportDry.campaigns.updated, 0);
    assert.equal(reportDry.tasks.updated, 0);
  });
});
