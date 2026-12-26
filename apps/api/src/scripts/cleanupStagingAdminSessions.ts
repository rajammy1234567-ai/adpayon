import readline from 'node:readline';
import mongoose from 'mongoose';
import { User, AuthSession, AdminAuditLog } from '../models';
import { hashPassword } from '../services/passwordService';

const EXPECTED_DB_NAME = 'adpayon_client_staging';
const FORBIDDEN_DB_NAMES = new Set([
  'adpayon_prod',
  'adpayon_production',
  'adpayon_dev',
  'adpayon_sandbox',
  'adpayon_test',
  'admin',
  'local',
  'config',
]);

function maskMobile(mobile?: string | null): string {
  if (!mobile || mobile.length < 4) return '[none]';
  if (mobile.length <= 6) return `${mobile.slice(0, 2)}••${mobile.slice(-2)}`;
  return `${mobile.slice(0, 4)}••••••${mobile.slice(-2)}`;
}

function maskEmail(email?: string | null): string {
  if (!email) return '[none]';
  const at = email.indexOf('@');
  if (at <= 1) return '***';
  return `${email.slice(0, 2)}***${email.slice(at)}`;
}

function normalizeIndianMobileLoose(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  return null;
}

/**
 * Validates that the supplied MongoDB URI does not point at production, dev, sandbox, or test DBs.
 * Note: Atlas SRV URIs with an empty path are allowed because mongoose.connect enforces dbName='adpayon_client_staging'.
 */
export function assertSafeStagingUri(uri: string): void {
  const trimmed = uri.trim();
  if (!/^mongodb(\+srv)?:\/\//i.test(trimmed)) {
    throw new Error('Invalid MongoDB URI scheme. Expected mongodb:// or mongodb+srv://');
  }

  // Extract optional path segment after userinfo@hostlist and before query string without logging URI
  const withoutScheme = trimmed.replace(/^mongodb(\+srv)?:\/\//i, '');
  const atIdx = withoutScheme.lastIndexOf('@');
  const hostAndPath = atIdx === -1 ? withoutScheme : withoutScheme.slice(atIdx + 1);
  const slashIdx = hostAndPath.indexOf('/');
  if (slashIdx !== -1) {
    const afterSlash = hostAndPath.slice(slashIdx + 1);
    const qIdx = afterSlash.indexOf('?');
    const embeddedDb = (qIdx === -1 ? afterSlash : afterSlash.slice(0, qIdx)).trim();
    if (embeddedDb && embeddedDb !== EXPECTED_DB_NAME) {
      throw new Error(
        `SECURITY REFUSAL: URI explicitly targets database '${embeddedDb}'. Only '${EXPECTED_DB_NAME}' is permitted.`
      );
    }
    if (FORBIDDEN_DB_NAMES.has(embeddedDb.toLowerCase())) {
      throw new Error(
        `SECURITY REFUSAL: Forbidden target database '${embeddedDb}'.`
      );
    }
  }
}

async function ask(rl: readline.Interface, prompt: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => resolve(answer.trim()));
  });
}

async function getBaselineCounts(db: mongoose.mongo.Db) {
  const [customerUsers, walletEntries, campaigns, tasks, socialTasks, academyCourses] = await Promise.all([
    db.collection('users').countDocuments({ role: 'USER' }),
    db.collection('wallet_ledger_entries').countDocuments(),
    db.collection('campaigns').countDocuments(),
    db.collection('tasks').countDocuments(),
    db.collection('social_media_tasks').countDocuments(),
    db.collection('academy_courses').countDocuments(),
  ]);
  return { customerUsers, walletEntries, campaigns, tasks, socialTasks, academyCourses };
}

async function run(): Promise<void> {
  const isApply = process.argv.includes('--apply');
  const rawUri = (process.env.STAGING_MONGODB_URI || '').trim();
  delete process.env.STAGING_MONGODB_URI;

  const ownerMobileHintRaw = (process.env.STAGING_OWNER_MOBILE || '').trim();
  delete process.env.STAGING_OWNER_MOBILE;

  const demoNewPassword = process.env.STAGING_DEMO_NEW_PASSWORD || '';
  delete process.env.STAGING_DEMO_NEW_PASSWORD;

  if (!rawUri) {
    throw new Error(
      'STAGING_MONGODB_URI is required. Run via scripts/run-staging-admin-cleanup.ps1 for hidden input.'
    );
  }

  assertSafeStagingUri(rawUri);

  console.log('\n===============================================================');
  console.log(`  ADPAYON STAGING ADMIN & SESSION CLEANUP (${isApply ? 'APPLY MODE' : 'READ-ONLY DRY RUN'})`);
  console.log('===============================================================\n');

  await mongoose.connect(rawUri, {
    dbName: EXPECTED_DB_NAME,
    serverSelectionTimeoutMS: 10000,
  });

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    const db = mongoose.connection.db;
    if (!db || db.databaseName !== EXPECTED_DB_NAME) {
      throw new Error(
        `CRITICAL DATABASE MISMATCH: Connected to '${db?.databaseName || 'unknown'}'. Expected '${EXPECTED_DB_NAME}'. Aborting.`
      );
    }

    console.log(`[VERIFIED] Connected strictly to database: ${db.databaseName}\n`);

    const baselineBefore = await getBaselineCounts(db);

    const admins = await User.find({ role: { $in: ['ADMIN', 'SUB_ADMIN'] } })
      .select('_id name mobile email role status sessionVersion metadata createdAt updatedAt')
      .sort({ createdAt: 1 })
      .lean();

    if (admins.length === 0) {
      console.log('No ADMIN or SUB_ADMIN accounts found in adpayon_client_staging.');
      return;
    }

    const activeSessionsByUser = await AuthSession.aggregate<{
      _id: mongoose.Types.ObjectId;
      activeCount: number;
      latestIssuedAt: Date;
    }>([
      {
        $match: {
          userId: { $in: admins.map((a) => a._id) },
          revokedAt: null,
        },
      },
      {
        $group: {
          _id: '$userId',
          activeCount: { $sum: 1 },
          latestIssuedAt: { $max: '$createdAt' },
        },
      },
    ]);

    const activeMap = new Map(
      activeSessionsByUser.map((row) => [row._id.toString(), row])
    );

    const normalizedOwnerHint = ownerMobileHintRaw ? normalizeIndianMobileLoose(ownerMobileHintRaw) : null;
    const ownerCandidates = admins.filter((a) => {
      if (normalizedOwnerHint) return a.mobile === normalizedOwnerHint;
      return a.role === 'ADMIN' && a.metadata?.accountType === 'OWNER_ADMIN' && a.metadata?.isDemoAdmin !== true;
    });

    let ownerId: string | null = ownerCandidates.length === 1 ? ownerCandidates[0]._id.toString() : null;

    console.log(`Found ${admins.length} Admin / Sub-Admin account(s):\n`);
    admins.forEach((a, idx) => {
      const sess = activeMap.get(a._id.toString());
      const isProtectedOwner = ownerId === a._id.toString();
      const accountType = String(a.metadata?.accountType || a.role);
      const demoFlag = a.metadata?.isDemoAdmin === true ? ' [DEMO_ADMIN]' : '';
      const ownerFlag = isProtectedOwner ? ' [PROTECTED_OWNER]' : '';
      console.log(
        `  [${idx + 1}] id=${a._id.toString()} | mobile=${maskMobile(a.mobile)} | email=${maskEmail(a.email)} | role=${a.role} | type=${accountType}${demoFlag}${ownerFlag} | status=${a.status} | sv=${a.sessionVersion || 0} | activeRefreshSessions=${sess?.activeCount || 0}`
      );
    });

    const totalActiveAdminSessions = activeSessionsByUser.reduce((sum, s) => sum + s.activeCount, 0);
    console.log(`\nTotal active Admin/Sub-Admin refresh sessions: ${totalActiveAdminSessions}`);
    console.log(
      `Customer/Content baseline: users(USER)=${baselineBefore.customerUsers}, walletEntries=${baselineBefore.walletEntries}, campaigns=${baselineBefore.campaigns}, tasks=${baselineBefore.tasks}, socialTasks=${baselineBefore.socialTasks}, academyCourses=${baselineBefore.academyCourses}\n`
    );

    if (!isApply) {
      console.log('[DRY RUN COMPLETE] Read-only check finished with 0 database writes.');
      console.log('Re-run with -Apply to review account actions and revoke Admin sessions.\n');
      return;
    }

    // Confirm unambiguous Owner Super Admin before allowing any account mutation
    if (!ownerId) {
      const ownerPickRaw = await ask(
        rl,
        `Enter index [1-${admins.length}] of your CURRENT Owner Super Admin account to PROTECT (never suspend): `
      );
      const ownerIdx = Number.parseInt(ownerPickRaw, 10) - 1;
      if (!Number.isInteger(ownerIdx) || ownerIdx < 0 || ownerIdx >= admins.length) {
        throw new Error('Aborting: Valid Owner Super Admin selection is required.');
      }
      ownerId = admins[ownerIdx]._id.toString();
    }

    const protectedOwner = admins.find((a) => a._id.toString() === ownerId)!;
    if (protectedOwner.status !== 'ACTIVE') {
      throw new Error(
        `Aborting: Selected Owner Super Admin (${maskMobile(protectedOwner.mobile)}) is not ACTIVE (status=${protectedOwner.status}).`
      );
    }

    console.log(
      `\nProtected Owner Super Admin confirmed: ${maskMobile(protectedOwner.mobile)} (id=${protectedOwner._id.toString()}). This account will NEVER be suspended or password-modified.\n`
    );

    let suspendedCount = 0;
    let rotatedCount = 0;
    const auditTargets: Array<{ id: string; mobileMasked: string; action: string }> = [];

    for (let i = 0; i < admins.length; i += 1) {
      const acct = admins[i];
      if (acct._id.toString() === ownerId) {
        continue;
      }

      const isDemo = acct.metadata?.isDemoAdmin === true || acct.metadata?.accountType === 'CLIENT_DEMO_ADMIN';
      const label = `[${i + 1}] ${maskMobile(acct.mobile)} (${acct.role} / ${acct.metadata?.accountType || acct.role}, current status=${acct.status})`;

      if (isDemo) {
        const choice = (
          await ask(rl, `\nDemo Admin ${label}\nChoose action: [s] Suspend, [r] Rotate password, [k] Keep as-is: `)
        ).toLowerCase();

        if (choice === 's') {
          if (acct.status === 'SUSPENDED') {
            console.log(`  -> Already SUSPENDED.`);
          } else {
            const confirm = await ask(rl, `  Type SUSPEND to confirm suspending ${maskMobile(acct.mobile)}: `);
            if (confirm === 'SUSPEND') {
              await User.updateOne(
                { _id: { $eq: acct._id, $ne: protectedOwner._id } },
                { $set: { status: 'SUSPENDED' } }
              );
              suspendedCount += 1;
              auditTargets.push({ id: acct._id.toString(), mobileMasked: maskMobile(acct.mobile), action: 'SUSPENDED' });
              console.log(`  -> Suspended ${maskMobile(acct.mobile)}.`);
            } else {
              console.log('  -> Skipped suspension.');
            }
          }
        } else if (choice === 'r') {
          if (!demoNewPassword || demoNewPassword.length < 12) {
            throw new Error(
              'Demo password rotation selected, but STAGING_DEMO_NEW_PASSWORD (>= 12 chars) was not supplied via hidden input.'
            );
          }
          const confirm = await ask(rl, `  Type ROTATE to confirm Demo Admin password rotation: `);
          if (confirm === 'ROTATE') {
            const passwordHash = await hashPassword(demoNewPassword);
            await User.updateOne(
              { _id: { $eq: acct._id, $ne: protectedOwner._id } },
              { $set: { passwordHash, failedLoginAttempts: 0, lockUntil: null } }
            );
            rotatedCount += 1;
            auditTargets.push({ id: acct._id.toString(), mobileMasked: maskMobile(acct.mobile), action: 'PASSWORD_ROTATED' });
            console.log(`  -> Rotated Demo Admin password for ${maskMobile(acct.mobile)}.`);
          } else {
            console.log('  -> Skipped password rotation.');
          }
        } else {
          console.log('  -> Left account unchanged.');
        }
        continue;
      }

      if (acct.status !== 'SUSPENDED') {
        const confirm = await ask(
          rl,
          `\nNon-Owner Admin ${label}\nType SUSPEND to disable this account (or press Enter to keep): `
        );
        if (confirm === 'SUSPEND') {
          await User.updateOne(
            { _id: { $eq: acct._id, $ne: protectedOwner._id } },
            { $set: { status: 'SUSPENDED' } }
          );
          suspendedCount += 1;
          auditTargets.push({ id: acct._id.toString(), mobileMasked: maskMobile(acct.mobile), action: 'SUSPENDED' });
          console.log(`  -> Suspended ${maskMobile(acct.mobile)}.`);
        } else {
          console.log('  -> Kept account active.');
        }
      } else {
        console.log(`\nNon-Owner Admin ${label} -> already SUSPENDED.`);
      }
    }

    // Revoke ALL active Admin/Sub-Admin refresh sessions and increment sessionVersion across all Admin/Sub-Admin accounts
    const allAdminIds = admins.map((a) => a._id);
    const revokeConfirm = await ask(
      rl,
      `\nRevoke ALL active refresh sessions and increment sessionVersion (+1) across ALL ${allAdminIds.length} Admin/Sub-Admin accounts (you will log back in once cleanly)? Type REVOKE to confirm: `
    );

    let revokedSessionsCount = 0;
    let bumpedVersionAccountsCount = 0;

    if (revokeConfirm === 'REVOKE') {
      const now = new Date();
      const [sessRes, verRes] = await Promise.all([
        AuthSession.updateMany(
          { userId: { $in: allAdminIds }, revokedAt: null },
          { $set: { revokedAt: now } }
        ),
        User.updateMany(
          { _id: { $in: allAdminIds } },
          { $inc: { sessionVersion: 1 }, $set: { failedLoginAttempts: 0, lockUntil: null } }
        ),
      ]);
      revokedSessionsCount = sessRes.modifiedCount;
      bumpedVersionAccountsCount = verRes.modifiedCount;

      await AdminAuditLog.create({
        adminId: protectedOwner._id,
        action: 'STAGING_ADMIN_CLEANUP_AND_SESSION_REVOCATION',
        targetEntity: 'AdminSecurity',
        targetId: protectedOwner._id.toString(),
        details: {
          database: EXPECTED_DB_NAME,
          suspendedCount,
          rotatedCount,
          revokedSessionsCount,
          bumpedVersionAccountsCount,
          targets: auditTargets,
        },
        ipAddress: '127.0.0.1',
      });
    } else {
      console.log('Skipped global session revocation.');
    }

    // Verification & integrity report
    const [remainingActiveSessions, adminsAfter, baselineAfter] = await Promise.all([
      AuthSession.countDocuments({ userId: { $in: allAdminIds }, revokedAt: null }),
      User.find({ role: { $in: ['ADMIN', 'SUB_ADMIN'] } })
        .select('_id mobile role status sessionVersion metadata')
        .sort({ createdAt: 1 })
        .lean(),
      getBaselineCounts(db),
    ]);

    console.log('\n===============================================================');
    console.log('  STAGING CLEANUP VERIFICATION REPORT');
    console.log('===============================================================');
    console.log(`Database verified:                 ${db.databaseName}`);
    console.log(`Protected Owner account:           ${maskMobile(protectedOwner.mobile)} (preserved ACTIVE)`);
    console.log(`Accounts suspended:                ${suspendedCount}`);
    console.log(`Accounts password-rotated:         ${rotatedCount}`);
    console.log(`Refresh sessions revoked:          ${revokedSessionsCount}`);
    console.log(`Accounts sessionVersion bumped:    ${bumpedVersionAccountsCount}`);
    console.log(`Remaining active Admin sessions:   ${remainingActiveSessions}`);
    console.log('\nPost-cleanup Admin / Sub-Admin states:');
    adminsAfter.forEach((a, idx) => {
      console.log(
        `  [${idx + 1}] ${maskMobile(a.mobile)} | role=${a.role} | status=${a.status} | sv=${a.sessionVersion || 0}`
      );
    });
    console.log('\nCustomer & Content Preservation Check (must match before/after):');
    console.log(
      `  USER accounts: ${baselineBefore.customerUsers} -> ${baselineAfter.customerUsers} | ` +
        `Wallet entries: ${baselineBefore.walletEntries} -> ${baselineAfter.walletEntries} | ` +
        `Campaigns: ${baselineBefore.campaigns} -> ${baselineAfter.campaigns} | ` +
        `Tasks: ${baselineBefore.tasks} -> ${baselineAfter.tasks} | ` +
        `Social tasks: ${baselineBefore.socialTasks} -> ${baselineAfter.socialTasks} | ` +
        `Academy courses: ${baselineBefore.academyCourses} -> ${baselineAfter.academyCourses}`
    );
    console.log('===============================================================\n');
  } finally {
    rl.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('\n[ERROR]', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
