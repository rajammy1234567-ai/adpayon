/**
 * Phase 2A Safe Migration & Backfill Utility for Permanent Public IDs
 *   - Sponsor IDs (SPN-XXXXXXXXXXXX) on `sponsors` & `campaigns`
 *   - Task IDs (TSK-XXXXXXXXXXXX) on `tasks`
 *
 * SAFETY GUARANTEES:
 *   - Dry-run is the DEFAULT mode (zero database writes).
 *   - Apply mode requires BOTH `--apply` AND `--confirm-db=<exact MONGODB_DB_NAME>`.
 *   - Never drops/syncs indexes (`syncIndexes()` is never called).
 *   - Never merges advertisers by display name alone; ambiguous legacy ownership is reported.
 *   - Never replaces existing non-empty invalid or conflicting IDs.
 *   - Never alters ObjectIds, wallet balances, referral relationships, or task rewards.
 *   - Cursor-based bounded batches with conditional atomic updates (idempotent & resumable).
 *
 * Usage:
 *   Dry-run (default):  node apps/api/dist/src/scripts/migratePublicIds.js
 *   Explicit apply:     node apps/api/dist/src/scripts/migratePublicIds.js --apply --confirm-db=adpayon_client_staging --batch-size=100
 *   Index audit only:   node apps/api/dist/src/scripts/migratePublicIds.js --verify-indexes
 */
import mongoose, { Types } from 'mongoose';
import { Campaign, Sponsor, Task } from '../models';
import {
  generateSponsorId,
  generateTaskId,
  isDuplicateKeyError,
  isValidSponsorId,
  isValidTaskId,
} from '../utils/publicIds';

export interface MigrationReport {
  mode: 'DRY_RUN' | 'APPLY' | 'VERIFY_INDEXES';
  database: string;
  batchSize: number;
  campaigns: {
    scanned: number;
    existingValidPreserved: number;
    missingIdentified: number;
    idsGenerated: number;
    updated: number;
    collisionsHandled: number;
    invalidOrConflicting: Array<{ id: string; sponsorId: unknown }>;
    ambiguousAdvertiserNames: Array<{ advertiserName: string; campaignCount: number; campaignIds: string[] }>;
    skipped: number;
    failed: number;
  };
  tasks: {
    scanned: number;
    existingValidPreserved: number;
    missingIdentified: number;
    idsGenerated: number;
    updated: number;
    collisionsHandled: number;
    invalidOrConflicting: Array<{ id: string; taskCode: unknown }>;
    duplicateTaskCodes: Array<{ taskCode: string; count: number }>;
    skipped: number;
    failed: number;
  };
  remainingWork: string[];
}

export async function runPublicIdMigration(options: {
  apply: boolean;
  batchSize?: number;
  dbName: string;
}): Promise<MigrationReport> {
  const batchSize = Math.min(500, Math.max(1, options.batchSize || 100));
  const report: MigrationReport = {
    mode: options.apply ? 'APPLY' : 'DRY_RUN',
    database: options.dbName,
    batchSize,
    campaigns: {
      scanned: 0,
      existingValidPreserved: 0,
      missingIdentified: 0,
      idsGenerated: 0,
      updated: 0,
      collisionsHandled: 0,
      invalidOrConflicting: [],
      ambiguousAdvertiserNames: [],
      skipped: 0,
      failed: 0,
    },
    tasks: {
      scanned: 0,
      existingValidPreserved: 0,
      missingIdentified: 0,
      idsGenerated: 0,
      updated: 0,
      collisionsHandled: 0,
      invalidOrConflicting: [],
      duplicateTaskCodes: [],
      skipped: 0,
      failed: 0,
    },
    remainingWork: [],
  };

  // Preflight 1: Detect duplicate non-empty taskCodes
  const dupTasks = await Task.aggregate([
    { $match: { taskCode: { $type: 'string', $ne: '' } } },
    { $group: { _id: '$taskCode', count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
  ]);
  for (const d of dupTasks) {
    report.tasks.duplicateTaskCodes.push({ taskCode: String(d._id), count: Number(d.count) });
  }

  // Preflight 2: Detect ambiguous legacy advertiserName groupings (multiple campaigns with same name & no sponsorRef)
  const ambigAdv = await Campaign.aggregate([
    {
      $match: {
        $or: [{ sponsorRef: { $exists: false } }, { sponsorRef: null }],
      },
    },
    {
      $group: {
        _id: { $toLower: { $trim: { input: { $ifNull: ['$advertiserName', ''] } } } },
        displayName: { $first: '$advertiserName' },
        count: { $sum: 1 },
        ids: { $push: '$_id' },
      },
    },
    { $match: { count: { $gt: 1 } } },
  ]);
  for (const a of ambigAdv) {
    report.campaigns.ambiguousAdvertiserNames.push({
      advertiserName: String(a.displayName || a._id || '(empty)'),
      campaignCount: Number(a.count),
      campaignIds: (a.ids || []).slice(0, 20).map((id: Types.ObjectId) => id.toString()),
    });
  }

  // Backfill Campaigns using cursor-based batches (never merges by display name)
  let lastCampaignId: Types.ObjectId | null = null;
  while (true) {
    const query: Record<string, unknown> = lastCampaignId ? { _id: { $gt: lastCampaignId } } : {};
    const batch = await Campaign.find(query)
      .select('_id sponsorId sponsorRef advertiserName createdBy')
      .sort({ _id: 1 })
      .limit(batchSize)
      .lean();
    if (batch.length === 0) break;

    for (const c of batch) {
      report.campaigns.scanned += 1;
      lastCampaignId = c._id as Types.ObjectId;

      if (c.sponsorId !== undefined && c.sponsorId !== null && c.sponsorId !== '') {
        if (isValidSponsorId(c.sponsorId)) {
          report.campaigns.existingValidPreserved += 1;
        } else {
          report.campaigns.invalidOrConflicting.push({ id: c._id.toString(), sponsorId: c.sponsorId });
          report.campaigns.skipped += 1;
        }
        continue;
      }

      report.campaigns.missingIdentified += 1;
      if (!options.apply) {
        report.campaigns.idsGenerated += 1;
        continue;
      }

      let done = false;
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const newSponsorId = generateSponsorId();
        try {
          const sponsor = await Sponsor.create({
            sponsorId: newSponsorId,
            displayName: (c.advertiserName || 'Legacy Advertiser').slice(0, 120),
            status: 'ACTIVE',
            createdBy: c.createdBy,
          });
          const upd = await Campaign.collection.updateOne(
            {
              _id: c._id,
              $or: [{ sponsorId: { $exists: false } }, { sponsorId: null }, { sponsorId: '' }],
            },
            {
              $set: {
                sponsorRef: sponsor._id,
                sponsorId: sponsor.sponsorId,
              },
            }
          );
          if (upd.modifiedCount === 1) {
            report.campaigns.idsGenerated += 1;
            report.campaigns.updated += 1;
          } else {
            // Concurrent writer already populated sponsorId; clean up orphan Sponsor
            await Sponsor.deleteOne({ _id: sponsor._id }).catch(() => {});
            report.campaigns.skipped += 1;
          }
          done = true;
          break;
        } catch (err) {
          if (isDuplicateKeyError(err) && attempt < 5) {
            report.campaigns.collisionsHandled += 1;
            continue;
          }
          report.campaigns.failed += 1;
          done = true;
          break;
        }
      }
      if (!done) report.campaigns.failed += 1;
    }
  }

  // Backfill Tasks using cursor-based batches
  let lastTaskId: Types.ObjectId | null = null;
  while (true) {
    const query: Record<string, unknown> = lastTaskId ? { _id: { $gt: lastTaskId } } : {};
    const batch = await Task.find(query)
      .select('_id taskCode')
      .sort({ _id: 1 })
      .limit(batchSize)
      .lean();
    if (batch.length === 0) break;

    for (const t of batch) {
      report.tasks.scanned += 1;
      lastTaskId = t._id as Types.ObjectId;

      if (t.taskCode !== undefined && t.taskCode !== null && t.taskCode !== '') {
        if (isValidTaskId(t.taskCode)) {
          report.tasks.existingValidPreserved += 1;
        } else {
          report.tasks.invalidOrConflicting.push({ id: t._id.toString(), taskCode: t.taskCode });
          report.tasks.skipped += 1;
        }
        continue;
      }

      report.tasks.missingIdentified += 1;
      if (!options.apply) {
        report.tasks.idsGenerated += 1;
        continue;
      }

      let done = false;
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        const newTaskCode = generateTaskId();
        try {
          const upd = await Task.collection.updateOne(
            {
              _id: t._id,
              $or: [{ taskCode: { $exists: false } }, { taskCode: null }, { taskCode: '' }],
            },
            { $set: { taskCode: newTaskCode } }
          );
          if (upd.modifiedCount === 1) {
            report.tasks.idsGenerated += 1;
            report.tasks.updated += 1;
          } else {
            report.tasks.skipped += 1;
          }
          done = true;
          break;
        } catch (err) {
          if (isDuplicateKeyError(err) && attempt < 5) {
            report.tasks.collisionsHandled += 1;
            continue;
          }
          report.tasks.failed += 1;
          done = true;
          break;
        }
      }
      if (!done) report.tasks.failed += 1;
    }
  }

  if (report.campaigns.invalidOrConflicting.length > 0) {
    report.remainingWork.push('Resolve invalid/conflicting legacy Campaign sponsorId records manually.');
  }
  if (report.campaigns.ambiguousAdvertiserNames.length > 0) {
    report.remainingWork.push('Review ambiguous legacy advertiserName groupings (never merged automatically).');
  }
  if (report.tasks.duplicateTaskCodes.length > 0 || report.tasks.invalidOrConflicting.length > 0) {
    report.remainingWork.push('Resolve duplicate or invalid Task taskCode records before enforcing strict uniqueness.');
  }
  if (!options.apply && (report.campaigns.missingIdentified > 0 || report.tasks.missingIdentified > 0)) {
    report.remainingWork.push('Re-run with --apply --confirm-db=<DB_NAME> after preflight & backup verification.');
  }

  return report;
}

function parseArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const verifyIndexesOnly = process.argv.includes('--verify-indexes');
  const confirmDb = parseArg('confirm-db');
  const batchSize = parseInt(parseArg('batch-size') || '100', 10) || 100;

  const mongoUri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME;

  if (!mongoUri || !dbName) {
    console.error('ABORT: MONGODB_URI and MONGODB_DB_NAME must be explicitly set.');
    process.exit(1);
  }

  if (apply && confirmDb !== dbName) {
    console.error(`ABORT: --apply requires exact --confirm-db=${dbName}.`);
    process.exit(1);
  }

  await mongoose.connect(mongoUri, { dbName, serverSelectionTimeoutMS: 5000 });
  const actualDb = mongoose.connection.db?.databaseName;
  if (actualDb !== dbName) {
    await mongoose.disconnect();
    console.error(`ABORT: Connected to '${actualDb}' instead of expected '${dbName}'.`);
    process.exit(1);
  }

  try {
    if (verifyIndexesOnly) {
      const [sponsorIdx, campaignIdx, taskIdx] = await Promise.all([
        Sponsor.collection.indexes().catch(() => []),
        Campaign.collection.indexes().catch(() => []),
        Task.collection.indexes().catch(() => []),
      ]);
      console.log(
        JSON.stringify(
          {
            mode: 'VERIFY_INDEXES',
            database: actualDb,
            sponsors: sponsorIdx.map((i) => ({ name: i.name, key: i.key, unique: !!i.unique })),
            campaigns: campaignIdx.map((i) => ({ name: i.name, key: i.key, unique: !!i.unique })),
            tasks: taskIdx.map((i) => ({ name: i.name, key: i.key, unique: !!i.unique })),
          },
          null,
          2
        )
      );
      return;
    }

    const report = await runPublicIdMigration({ apply, batchSize, dbName: actualDb });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Migration failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
