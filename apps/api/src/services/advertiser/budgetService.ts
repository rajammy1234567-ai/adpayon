import mongoose, { ClientSession, Types } from 'mongoose';
import {
  AdvertiserAccount,
  AdvertiserBudgetLedger,
  IAdvertiserBudgetLedger,
} from '../../models';

export class BudgetOperationError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string
  ) {
    super(message);
    this.name = 'BudgetOperationError';
  }
}

function assertPositiveInt(amountPaise: number, label = 'amountPaise'): void {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new BudgetOperationError(400, 'INVALID_AMOUNT', `${label} must be a positive integer (paise).`);
  }
}

/**
 * Executes work inside a MongoDB multi-document transaction.
 * If an external ClientSession is supplied, joins it directly without starting/committing a nested transaction.
 */
async function withBudgetSession<T>(
  externalSession: ClientSession | undefined,
  work: (session: ClientSession) => Promise<T>
): Promise<T> {
  if (externalSession) {
    return work(externalSession);
  }
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

/**
 * Atomically applies authorized synthetic funding or positive adjustment to an advertiser's budget.
 * Account balance update and immutable ledger entry commit together in one MongoDB transaction.
 */
export async function creditAdvertiserBudget(params: {
  advertiserId: Types.ObjectId;
  amountPaise: number;
  entryType: 'SYNTHETIC_FUNDING' | 'ADMIN_ADJUSTMENT' | 'REFUND_REVERSAL';
  idempotencyKey: string;
  reason: string;
  actorId: Types.ObjectId;
  isSynthetic?: boolean;
  session?: ClientSession;
}): Promise<{ ledger: IAdvertiserBudgetLedger; duplicate: boolean }> {
  assertPositiveInt(params.amountPaise);

  try {
    return await withBudgetSession(params.session, async (session) => {
      const existing = await AdvertiserBudgetLedger.findOne({ idempotencyKey: params.idempotencyKey }).session(session);
      if (existing) {
        return { ledger: existing, duplicate: true };
      }

      const updated = await AdvertiserAccount.findByIdAndUpdate(
        params.advertiserId,
        { $inc: { budgetBalancePaise: params.amountPaise } },
        { returnDocument: 'after', session }
      );
      if (!updated || !updated.sponsorId) {
        throw new BudgetOperationError(404, 'ADVERTISER_NOT_FOUND', 'Active advertiser with Sponsor ID not found.');
      }

      const [ledger] = await AdvertiserBudgetLedger.create(
        [
          {
            advertiserId: updated._id,
            sponsorId: updated.sponsorId,
            entryType: params.entryType,
            amountPaise: params.amountPaise,
            availableAfterPaise: updated.budgetBalancePaise,
            reservedAfterPaise: updated.reservedBudgetPaise,
            spentAfterPaise: updated.spentBudgetPaise,
            idempotencyKey: params.idempotencyKey,
            reason: params.reason,
            actorId: params.actorId,
            actorRole: 'ADMIN',
            isSynthetic: params.isSynthetic ?? true,
          },
        ],
        { session }
      );
      return { ledger, duplicate: false };
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      const raced = await AdvertiserBudgetLedger.findOne({ idempotencyKey: params.idempotencyKey });
      if (raced) return { ledger: raced, duplicate: true };
    }
    throw err;
  }
}

/**
 * Atomically reserves campaign budget (available -> reserved) inside a MongoDB transaction.
 * Never allows negative available balance; ledger and balance commit or abort together.
 */
export async function reserveCampaignBudget(params: {
  advertiserId: Types.ObjectId;
  campaignId: Types.ObjectId;
  amountPaise: number;
  idempotencyKey: string;
  reason: string;
  actorId: Types.ObjectId;
  actorRole: 'ADMIN' | 'ADVERTISER' | 'SYSTEM';
  session?: ClientSession;
}): Promise<{ ledger: IAdvertiserBudgetLedger; duplicate: boolean }> {
  assertPositiveInt(params.amountPaise);

  try {
    return await withBudgetSession(params.session, async (session) => {
      const existing = await AdvertiserBudgetLedger.findOne({ idempotencyKey: params.idempotencyKey }).session(session);
      if (existing) {
        return { ledger: existing, duplicate: true };
      }

      const updated = await AdvertiserAccount.findOneAndUpdate(
        {
          _id: params.advertiserId,
          budgetBalancePaise: { $gte: params.amountPaise },
          sponsorId: { $exists: true, $ne: null },
        },
        {
          $inc: {
            budgetBalancePaise: -params.amountPaise,
            reservedBudgetPaise: params.amountPaise,
          },
        },
        { returnDocument: 'after', session }
      );

      if (!updated) {
        throw new BudgetOperationError(
          409,
          'INSUFFICIENT_ADVERTISER_BUDGET',
          'Insufficient available advertiser budget to reserve this campaign.'
        );
      }

      const [ledger] = await AdvertiserBudgetLedger.create(
        [
          {
            advertiserId: updated._id,
            sponsorId: updated.sponsorId!,
            entryType: 'CAMPAIGN_RESERVE',
            amountPaise: -params.amountPaise,
            availableAfterPaise: updated.budgetBalancePaise,
            reservedAfterPaise: updated.reservedBudgetPaise,
            spentAfterPaise: updated.spentBudgetPaise,
            campaignId: params.campaignId,
            idempotencyKey: params.idempotencyKey,
            reason: params.reason,
            actorId: params.actorId,
            actorRole: params.actorRole,
            isSynthetic: true,
          },
        ],
        { session }
      );
      return { ledger, duplicate: false };
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      const raced = await AdvertiserBudgetLedger.findOne({ idempotencyKey: params.idempotencyKey });
      if (raced) return { ledger: raced, duplicate: true };
    }
    throw err;
  }
}

/**
 * Atomically releases unused reserved budget back to available funds (reserved -> available)
 * inside a MongoDB transaction.
 */
export async function releaseCampaignBudget(params: {
  advertiserId: Types.ObjectId;
  campaignId: Types.ObjectId;
  amountPaise: number;
  idempotencyKey: string;
  reason: string;
  actorId: Types.ObjectId;
  actorRole: 'ADMIN' | 'ADVERTISER' | 'SYSTEM';
  session?: ClientSession;
}): Promise<{ ledger: IAdvertiserBudgetLedger; duplicate: boolean }> {
  assertPositiveInt(params.amountPaise);

  try {
    return await withBudgetSession(params.session, async (session) => {
      const existing = await AdvertiserBudgetLedger.findOne({ idempotencyKey: params.idempotencyKey }).session(session);
      if (existing) {
        return { ledger: existing, duplicate: true };
      }

      const updated = await AdvertiserAccount.findOneAndUpdate(
        {
          _id: params.advertiserId,
          reservedBudgetPaise: { $gte: params.amountPaise },
        },
        {
          $inc: {
            reservedBudgetPaise: -params.amountPaise,
            budgetBalancePaise: params.amountPaise,
          },
        },
        { returnDocument: 'after', session }
      );

      if (!updated) {
        throw new BudgetOperationError(
          409,
          'INSUFFICIENT_RESERVED_BUDGET',
          'Insufficient reserved budget to release.'
        );
      }

      const [ledger] = await AdvertiserBudgetLedger.create(
        [
          {
            advertiserId: updated._id,
            sponsorId: updated.sponsorId!,
            entryType: 'CAMPAIGN_RELEASE',
            amountPaise: params.amountPaise,
            availableAfterPaise: updated.budgetBalancePaise,
            reservedAfterPaise: updated.reservedBudgetPaise,
            spentAfterPaise: updated.spentBudgetPaise,
            campaignId: params.campaignId,
            idempotencyKey: params.idempotencyKey,
            reason: params.reason,
            actorId: params.actorId,
            actorRole: params.actorRole,
            isSynthetic: true,
          },
        ],
        { session }
      );
      return { ledger, duplicate: false };
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      const raced = await AdvertiserBudgetLedger.findOne({ idempotencyKey: params.idempotencyKey });
      if (raced) return { ledger: raced, duplicate: true };
    }
    throw err;
  }
}

/**
 * Atomically commits spend for an approved task completion (reserved -> spent)
 * inside a MongoDB transaction. Accepts an optional external session so task approval,
 * customer wallet credit, and advertiser spend commit together atomically.
 */
export async function commitTaskSpend(params: {
  advertiserId: Types.ObjectId;
  campaignId: Types.ObjectId;
  taskId: Types.ObjectId;
  taskCompletionId: Types.ObjectId;
  amountPaise: number;
  idempotencyKey: string;
  reason: string;
  actorId: Types.ObjectId;
  session?: ClientSession;
}): Promise<{ ledger: IAdvertiserBudgetLedger; duplicate: boolean }> {
  assertPositiveInt(params.amountPaise);

  try {
    return await withBudgetSession(params.session, async (session) => {
      const existing = await AdvertiserBudgetLedger.findOne({ idempotencyKey: params.idempotencyKey }).session(session);
      if (existing) {
        return { ledger: existing, duplicate: true };
      }

      const updated = await AdvertiserAccount.findOneAndUpdate(
        {
          _id: params.advertiserId,
          reservedBudgetPaise: { $gte: params.amountPaise },
        },
        {
          $inc: {
            reservedBudgetPaise: -params.amountPaise,
            spentBudgetPaise: params.amountPaise,
          },
        },
        { returnDocument: 'after', session }
      );

      if (!updated) {
        throw new BudgetOperationError(
          409,
          'INSUFFICIENT_RESERVED_BUDGET',
          'Insufficient reserved campaign budget to commit task spend.'
        );
      }

      const [ledger] = await AdvertiserBudgetLedger.create(
        [
          {
            advertiserId: updated._id,
            sponsorId: updated.sponsorId!,
            entryType: 'TASK_COMMIT_SPEND',
            amountPaise: -params.amountPaise,
            availableAfterPaise: updated.budgetBalancePaise,
            reservedAfterPaise: updated.reservedBudgetPaise,
            spentAfterPaise: updated.spentBudgetPaise,
            campaignId: params.campaignId,
            taskId: params.taskId,
            taskCompletionId: params.taskCompletionId,
            idempotencyKey: params.idempotencyKey,
            reason: params.reason,
            actorId: params.actorId,
            actorRole: 'ADMIN',
            isSynthetic: true,
          },
        ],
        { session }
      );
      return { ledger, duplicate: false };
    });
  } catch (err: any) {
    if (err?.code === 11000) {
      const raced = await AdvertiserBudgetLedger.findOne({ idempotencyKey: params.idempotencyKey });
      if (raced) return { ledger: raced, duplicate: true };
    }
    throw err;
  }
}
