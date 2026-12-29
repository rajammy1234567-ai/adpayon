import crypto from 'node:crypto';
import readline from 'node:readline';
import mongoose from 'mongoose';
import { User, AuthSession, AdminAuditLog, WalletLedgerEntry } from '../models';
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

const TARGET_USER_ID = '6b1d09cf9464c532d4ec2476';
const TARGET_MOBILE_SUFFIX = '55';
const PROTECTED_SUPER_ADMIN_SUFFIX = '94';

function maskMobile(mobile?: string | null): string {
  if (!mobile || mobile.length < 4) return '[none]';
  if (mobile.length <= 6) return `${mobile.slice(0, 2)}••${mobile.slice(-2)}`;
  return `${mobile.slice(0, 4)}••••••${mobile.slice(-2)}`;
}

function normalizeIndianMobileLoose(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && /^[6-9]/.test(digits)) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91') && /^[6-9]/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  return null;
}

export function assertSafeStagingUri(uri: string): void {
  const trimmed = uri.trim();
  if (!/^mongodb(\+srv)?:\/\//i.test(trimmed)) {
    throw new Error('Invalid MongoDB URI scheme. Expected mongodb:// or mongodb+srv://');
  }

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
      throw new Error(`SECURITY REFUSAL: Forbidden target database '${embeddedDb}'.`);
    }
  }
}

async function ask(rl: readline.Interface, prompt: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(prompt, (answer) => resolve(answer.trim()));
  });
}

async function getBaselineCounts(db: mongoose.mongo.Db) {
  const [totalUsers, customerUsers, adminUsers, walletEntries, campaigns, tasks] = await Promise.all([
    db.collection('users').countDocuments(),
    db.collection('users').countDocuments({ role: 'USER' }),
    db.collection('users').countDocuments({ role: { $in: ['ADMIN', 'SUB_ADMIN'] } }),
    db.collection('wallet_ledger_entries').countDocuments(),
    db.collection('campaigns').countDocuments(),
    db.collection('tasks').countDocuments(),
  ]);
  return { totalUsers, customerUsers, adminUsers, walletEntries, campaigns, tasks };
}

async function getUserWalletSummary(userId: mongoose.Types.ObjectId) {
  const [entryCount, balanceAgg] = await Promise.all([
    WalletLedgerEntry.countDocuments({ userId }),
    WalletLedgerEntry.aggregate([
      { $match: { userId, status: { $ne: 'REVERSED' } } },
      { $group: { _id: '$walletType', total: { $sum: '$amount' } } },
    ]),
  ]);
  return { entryCount, balancesByType: balanceAgg };
}

async function run(): Promise<void> {
  const isApply = process.argv.includes('--apply');
  const rawUri = (process.env.STAGING_MONGODB_URI || '').trim();
  delete process.env.STAGING_MONGODB_URI;

  const ownerMobileHintRaw = (process.env.STAGING_OWNER_MOBILE || '').trim();
  delete process.env.STAGING_OWNER_MOBILE;

  if (!rawUri) {
    throw new Error(
      'STAGING_MONGODB_URI is required. Run via scripts/run-convert-staging-owner-to-user.ps1 for hidden input.'
    );
  }

  assertSafeStagingUri(rawUri);

  if (!mongoose.Types.ObjectId.isValid(TARGET_USER_ID)) {
    throw new Error(`Invalid TARGET_USER_ID: ${TARGET_USER_ID}`);
  }

  console.log('\n===============================================================');
  console.log(`  ADPAYON STAGING OWNER-TO-USER CONVERSION (${isApply ? 'APPLY MODE' : 'READ-ONLY DRY RUN'})`);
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
        `SECURITY REFUSAL: Connected database '${db?.databaseName}' does not match '${EXPECTED_DB_NAME}'.`
      );
    }
    console.log(`Verified connected database: ${db.databaseName}`);

    const targetObjectId = new mongoose.Types.ObjectId(TARGET_USER_ID);
    const targetUser = await User.findById(targetObjectId).select('+passwordHash');
    if (!targetUser) {
      throw new Error(`Target user ${TARGET_USER_ID} not found in ${EXPECTED_DB_NAME}.`);
    }

    const mobile = targetUser.mobile || '';
    const accountType = targetUser.metadata?.accountType || '';
    const kycStatus = targetUser.metadata?.kycStatus || 'NOT_SUBMITTED';
    const hasKycDetails =
      Boolean(targetUser.metadata?.kycDetails) &&
      Object.keys(targetUser.metadata?.kycDetails || {}).length > 0;

    console.log('\n--- Preflight Target Account Inspection ---');
    console.log({
      id: targetUser._id.toString(),
      mobileMasked: maskMobile(mobile),
      name: targetUser.name,
      role: targetUser.role,
      status: targetUser.status,
      accountType,
      kycStatus,
      hasKycDetails,
      subAdminPermissions: targetUser.subAdminPermissions || [],
      sessionVersion: targetUser.sessionVersion ?? 0,
      referralCode: targetUser.referralCode,
      directReferralsCount: targetUser.directReferralsCount,
      mobileVerified: Boolean(targetUser.mobileVerified),
    });

    // Strict preflight assertions
    if (!mobile.endsWith(TARGET_MOBILE_SUFFIX)) {
      throw new Error(
        `PREFLIGHT REFUSAL: Target user mobile (${maskMobile(mobile)}) does not end with '${TARGET_MOBILE_SUFFIX}'.`
      );
    }
    if (targetUser.role !== 'ADMIN') {
      throw new Error(`PREFLIGHT REFUSAL: Expected role 'ADMIN', found '${targetUser.role}'.`);
    }
    if (accountType !== 'OWNER_ADMIN') {
      throw new Error(
        `PREFLIGHT REFUSAL: Expected metadata.accountType 'OWNER_ADMIN', found '${accountType}'.`
      );
    }
    if (targetUser.status !== 'SUSPENDED') {
      throw new Error(`PREFLIGHT REFUSAL: Expected status 'SUSPENDED', found '${targetUser.status}'.`);
    }

    // Confirm not currently configured OWNER_ADMIN_MOBILE
    const normalizedOwnerHint = ownerMobileHintRaw
      ? normalizeIndianMobileLoose(ownerMobileHintRaw)
      : null;
    if (ownerMobileHintRaw && !normalizedOwnerHint) {
      throw new Error('Provided OWNER_ADMIN_MOBILE hint is not a valid Indian mobile number.');
    }
    if (normalizedOwnerHint && normalizedOwnerHint === mobile) {
      throw new Error(
        'PREFLIGHT REFUSAL: Target account matches the provided OWNER_ADMIN_MOBILE. Refusing to convert active owner.'
      );
    }

    // Locate and verify the protected active Super Admin ending in 94
    const activeSuperAdmins = await User.find({
      role: 'ADMIN',
      status: 'ACTIVE',
      'metadata.accountType': 'OWNER_ADMIN',
    })
      .select('_id name mobile role status metadata.accountType sessionVersion')
      .lean();

    const protectedOwner = activeSuperAdmins.find((u) =>
      (u.mobile || '').endsWith(PROTECTED_SUPER_ADMIN_SUFFIX)
    );
    if (!protectedOwner) {
      throw new Error(
        `PREFLIGHT REFUSAL: Could not find active OWNER_ADMIN ending in '${PROTECTED_SUPER_ADMIN_SUFFIX}' to confirm replacement owner exists.`
      );
    }
    if (protectedOwner._id.toString() === TARGET_USER_ID) {
      throw new Error('PREFLIGHT REFUSAL: Protected Super Admin matches target ID.');
    }
    if (normalizedOwnerHint && protectedOwner.mobile !== normalizedOwnerHint) {
      throw new Error(
        'PREFLIGHT REFUSAL: Provided OWNER_ADMIN_MOBILE does not match the active OWNER_ADMIN ending in 94.'
      );
    }

    console.log('\nProtected Active Super Admin verified (will NOT be modified):', {
      id: protectedOwner._id.toString(),
      mobileMasked: maskMobile(protectedOwner.mobile),
      role: protectedOwner.role,
      status: protectedOwner.status,
      accountType: protectedOwner.metadata?.accountType,
    });

    const activeSessionsBefore = await AuthSession.countDocuments({
      userId: targetObjectId,
      revokedAt: null,
    });
    const walletBefore = await getUserWalletSummary(targetObjectId);
    const baselineBefore = await getBaselineCounts(db);

    console.log('\nTarget active sessions before:', activeSessionsBefore);
    console.log('Target wallet summary before:', walletBefore);
    console.log('Baseline collection counts before:', baselineBefore);

    const shouldResetSyntheticKyc = kycStatus === 'VERIFIED' && !hasKycDetails;
    console.log(
      `\nKYC review: kycStatus=${kycStatus}, hasKycDetails=${hasKycDetails} -> will ${
        shouldResetSyntheticKyc ? 'reset kycStatus to NOT_SUBMITTED (synthetic owner-bootstrap KYC)' : 'preserve kycStatus'
      }.`
    );

    if (!isApply) {
      console.log('\n[DRY RUN COMPLETE] No changes were written. Re-run with -Apply to execute.');
      return;
    }

    const confirmation = await ask(
      rl,
      `\nType CONVERT ${TARGET_USER_ID} to convert ${maskMobile(mobile)} to a standard USER: `
    );
    if (confirmation !== `CONVERT ${TARGET_USER_ID}`) {
      console.log('Aborted by operator. No changes made.');
      return;
    }

    // Generate cryptographically strong random password hash to invalidate any old Admin password
    const randomUnusableSecret = crypto.randomBytes(48).toString('hex');
    const newPasswordHash = await hashPassword(randomUnusableSecret);
    const previousPasswordHash = targetUser.passwordHash;
    const previousSessionVersion = targetUser.sessionVersion ?? 0;

    const nextMetadata: Record<string, any> = {
      ...(targetUser.metadata ? JSON.parse(JSON.stringify(targetUser.metadata)) : {}),
      language: targetUser.metadata?.language || 'en',
      accountType: 'USER',
      isDemoAdmin: false,
      demoPasswordOnly: false,
    };
    if (shouldResetSyntheticKyc) {
      nextMetadata.kycStatus = 'NOT_SUBMITTED';
      delete nextMetadata.kycDetails;
    }

    const now = new Date();
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: targetObjectId,
        role: 'ADMIN',
        status: 'SUSPENDED',
        'metadata.accountType': 'OWNER_ADMIN',
      },
      {
        $set: {
          role: 'USER',
          status: 'ACTIVE',
          subAdminPermissions: [],
          passwordHash: newPasswordHash,
          mobileVerified: true,
          mobileVerifiedAt: targetUser.mobileVerifiedAt || now,
          failedLoginAttempts: 0,
          lockUntil: null,
          metadata: nextMetadata,
        },
        $inc: { sessionVersion: 1 },
      },
      { new: true }
    ).select('+passwordHash');

    if (!updatedUser) {
      throw new Error('Atomic update failed: target account state changed concurrently.');
    }

    const sessionRevokeRes = await AuthSession.updateMany(
      { userId: targetObjectId, revokedAt: null },
      { $set: { revokedAt: now } }
    );

    const auditEntry = await AdminAuditLog.create({
      adminId: protectedOwner._id,
      action: 'OWNER_ADMIN_CONVERTED_TO_USER',
      targetEntity: 'User',
      targetId: TARGET_USER_ID,
      details: {
        mobileMasked: maskMobile(mobile),
        before: {
          role: 'ADMIN',
          status: 'SUSPENDED',
          accountType: 'OWNER_ADMIN',
          kycStatus,
          sessionVersion: previousSessionVersion,
          subAdminPermissions: targetUser.subAdminPermissions || [],
        },
        after: {
          role: updatedUser.role,
          status: updatedUser.status,
          accountType: updatedUser.metadata?.accountType,
          kycStatus: updatedUser.metadata?.kycStatus,
          sessionVersion: updatedUser.sessionVersion,
          subAdminPermissions: updatedUser.subAdminPermissions || [],
        },
        passwordHashRotated: updatedUser.passwordHash !== previousPasswordHash,
        revokedSessionsCount: sessionRevokeRes.modifiedCount,
        syntheticKycReset: shouldResetSyntheticKyc,
      },
      ipAddress: '127.0.0.1',
    });

    // Post-change verification
    const [
      reloadedUser,
      remainingActiveSessions,
      inAdminList,
      inCustomerList,
      reloadedProtectedOwner,
      walletAfter,
      baselineAfter,
    ] = await Promise.all([
      User.findById(targetObjectId).select('+passwordHash').lean(),
      AuthSession.countDocuments({ userId: targetObjectId, revokedAt: null }),
      User.exists({ _id: targetObjectId, role: { $in: ['ADMIN', 'SUB_ADMIN'] } }),
      User.exists({ _id: targetObjectId, role: 'USER' }),
      User.findById(protectedOwner._id).lean(),
      getUserWalletSummary(targetObjectId),
      getBaselineCounts(db),
    ]);

    console.log('\n--- Post-Change Verification ---');
    console.log({
      id: reloadedUser?._id.toString(),
      mobileMasked: maskMobile(reloadedUser?.mobile),
      role: reloadedUser?.role,
      status: reloadedUser?.status,
      accountType: reloadedUser?.metadata?.accountType,
      kycStatus: reloadedUser?.metadata?.kycStatus,
      subAdminPermissions: reloadedUser?.subAdminPermissions,
      sessionVersion: reloadedUser?.sessionVersion,
      mobileVerified: reloadedUser?.mobileVerified,
      passwordHashPreservedAndRotated:
        Boolean(reloadedUser?.passwordHash) && reloadedUser?.passwordHash !== previousPasswordHash,
      remainingActiveSessions,
      appearsInAdminAccountsList: Boolean(inAdminList),
      appearsInCustomerUsersList: Boolean(inCustomerList),
      auditLogId: auditEntry._id.toString(),
    });
    console.log('Protected Super Admin (94) untouched:', {
      id: reloadedProtectedOwner?._id.toString(),
      role: reloadedProtectedOwner?.role,
      status: reloadedProtectedOwner?.status,
      accountType: reloadedProtectedOwner?.metadata?.accountType,
      sessionVersion: reloadedProtectedOwner?.sessionVersion,
    });
    console.log('Wallet summary after:', walletAfter);
    console.log('Baseline collection counts after:', baselineAfter);
  } finally {
    rl.close();
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error('\nERROR:', err?.message || err);
  process.exit(1);
});
