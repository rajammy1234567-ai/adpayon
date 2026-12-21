import { env } from '../../config/env';

export interface RechargeOperator {
  code: string;
  name: string;
  active: boolean;
}

export interface RechargePlanItem {
  planId: string;
  operatorCode: string;
  title: string;
  amountPaise: number;
  validity: string;
  benefits: string;
  isSynthetic: boolean;
}

export interface RechargeSubmitRequest {
  clientRef: string;
  mobile: string;
  operatorCode: string;
  planId: string;
  amountPaise: number;
}

export interface RechargeProviderResult {
  outcome: 'SUCCESS' | 'PENDING' | 'FAILED' | 'AMBIGUOUS';
  providerRef?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface BillFetchRequest {
  billerId: string;
  category: 'POSTPAID' | 'DTH' | 'FASTAG' | 'ELECTRICITY' | 'GAS' | 'WATER' | 'BROADBAND';
  customerParams: Record<string, string>;
}

export interface BillFetchResponse {
  supported: boolean;
  billAmountPaise?: number;
  customerNameMasked?: string;
  dueDate?: string;
  billRef?: string;
  errorMessage?: string;
}

export interface ProviderBalanceInfo {
  providerName: string;
  availableBalancePaise: number | null;
  currency: 'INR';
  isLive: boolean;
}

export interface IRechargeProvider {
  readonly name: 'disabled' | 'mock';
  readonly isEnabled: boolean;
  readonly isSynthetic: boolean;
  getOperators(): Promise<RechargeOperator[]>;
  getPlans(operatorCode: string): Promise<RechargePlanItem[]>;
  fetchBill?(req: BillFetchRequest): Promise<BillFetchResponse>;
  getProviderBalance?(): Promise<ProviderBalanceInfo>;
  submitRecharge(req: RechargeSubmitRequest): Promise<RechargeProviderResult>;
  checkStatus(clientRef: string, providerRef?: string): Promise<RechargeProviderResult>;
}

const SANDBOX_OPERATORS: RechargeOperator[] = [
  { code: 'JIO', name: 'Jio (Sandbox)', active: true },
  { code: 'AIRTEL', name: 'Airtel (Sandbox)', active: true },
  { code: 'VI', name: 'Vi (Sandbox)', active: true },
  { code: 'BSNL', name: 'BSNL (Sandbox)', active: true },
];

const SANDBOX_PLANS: RechargePlanItem[] = [
  { planId: 'SB-JIO-199', operatorCode: 'JIO', title: '1.5 GB/day • 28 Days', amountPaise: 19900, validity: '28 days', benefits: 'Unlimited calls + 100 SMS/day (Sandbox)', isSynthetic: true },
  { planId: 'SB-JIO-299', operatorCode: 'JIO', title: '2 GB/day • 28 Days', amountPaise: 29900, validity: '28 days', benefits: 'Unlimited calls + 5G Data (Sandbox)', isSynthetic: true },
  { planId: 'SB-AIRTEL-199', operatorCode: 'AIRTEL', title: '2 GB Total • 28 Days', amountPaise: 19900, validity: '28 days', benefits: 'Unlimited calls + 300 SMS (Sandbox)', isSynthetic: true },
  { planId: 'SB-AIRTEL-349', operatorCode: 'AIRTEL', title: '1.5 GB/day • 28 Days', amountPaise: 34900, validity: '28 days', benefits: 'Unlimited calls + 100 SMS/day (Sandbox)', isSynthetic: true },
  { planId: 'SB-VI-199', operatorCode: 'VI', title: '2 GB Total • 28 Days', amountPaise: 19900, validity: '28 days', benefits: 'Unlimited calls (Sandbox)', isSynthetic: true },
  { planId: 'SB-BSNL-147', operatorCode: 'BSNL', title: '10 GB • 30 Days', amountPaise: 14700, validity: '30 days', benefits: 'Unlimited calls (Sandbox)', isSynthetic: true },
];

/**
 * Default production/staging fail-closed provider:
 * Exposes read-only preview operators and sample plans for UI visibility,
 * while strictly blocking all recharge execution (isEnabled = false).
 */
export class DisabledRechargeProvider implements IRechargeProvider {
  readonly name = 'disabled' as const;
  readonly isEnabled = false;
  readonly isSynthetic = false;

  async getOperators(): Promise<RechargeOperator[]> {
    return SANDBOX_OPERATORS.map((op) => ({
      ...op,
      name: op.code,
    }));
  }
  async getPlans(operatorCode: string): Promise<RechargePlanItem[]> {
    const upper = operatorCode.toUpperCase();
    return SANDBOX_PLANS.filter((p) => p.operatorCode === upper).map((p) => ({
      ...p,
      benefits: p.benefits.replace('(Sandbox)', '(Preview)'),
      isSynthetic: false,
    }));
  }
  async submitRecharge(): Promise<RechargeProviderResult> {
    return {
      outcome: 'FAILED',
      errorCode: 'PROVIDER_DISABLED',
      errorMessage: 'Mobile recharge provider is not configured or commercially activated yet.',
    };
  }
  async checkStatus(): Promise<RechargeProviderResult> {
    return {
      outcome: 'AMBIGUOUS',
      errorCode: 'PROVIDER_DISABLED',
      errorMessage: 'Recharge provider is disabled.',
    };
  }
}

/**
 * Deterministic mock provider strictly for isolated testing and local sandbox UAT.
 */
export class MockRechargeProvider implements IRechargeProvider {
  readonly name = 'mock' as const;
  readonly isEnabled = true;
  readonly isSynthetic = true;

  public nextOutcome: 'SUCCESS' | 'PENDING' | 'FAILED' | 'AMBIGUOUS' = 'SUCCESS';
  public statusOverrides: Map<string, RechargeProviderResult> = new Map();
  public submitCalls = 0;

  reset(): void {
    this.nextOutcome = 'SUCCESS';
    this.statusOverrides.clear();
    this.submitCalls = 0;
  }

  async getOperators(): Promise<RechargeOperator[]> {
    return SANDBOX_OPERATORS;
  }

  async getPlans(operatorCode: string): Promise<RechargePlanItem[]> {
    const code = operatorCode.toUpperCase();
    return SANDBOX_PLANS.filter((p) => p.operatorCode === code);
  }

  async submitRecharge(req: RechargeSubmitRequest): Promise<RechargeProviderResult> {
    this.submitCalls++;
    const ref = `MOCK-RCH-${req.clientRef.slice(-8)}`;
    if (this.nextOutcome === 'AMBIGUOUS') {
      return {
        outcome: 'AMBIGUOUS',
        providerRef: ref,
        errorCode: 'MOCK_TIMEOUT',
        errorMessage: 'Simulated ambiguous network timeout from recharge provider.',
      };
    }
    if (this.nextOutcome === 'FAILED') {
      return {
        outcome: 'FAILED',
        providerRef: ref,
        errorCode: 'OPERATOR_REJECTED',
        errorMessage: 'Simulated operator rejection.',
      };
    }
    if (this.nextOutcome === 'PENDING') {
      this.statusOverrides.set(req.clientRef, { outcome: 'PENDING', providerRef: ref });
      return { outcome: 'PENDING', providerRef: ref };
    }
    this.statusOverrides.set(req.clientRef, { outcome: 'SUCCESS', providerRef: ref });
    return { outcome: 'SUCCESS', providerRef: ref };
  }

  async checkStatus(clientRef: string, providerRef?: string): Promise<RechargeProviderResult> {
    return (
      this.statusOverrides.get(clientRef) || {
        outcome: 'AMBIGUOUS',
        providerRef,
        errorCode: 'STATUS_UNKNOWN',
        errorMessage: 'No deterministic mock status recorded.',
      }
    );
  }
}

const disabledSingleton = new DisabledRechargeProvider();
const mockSingleton = new MockRechargeProvider();
let providerOverride: IRechargeProvider | null = null;

export function setRechargeProviderOverride(provider: IRechargeProvider | null): void {
  providerOverride = provider;
}

export function getRechargeProvider(): IRechargeProvider {
  if (providerOverride) return providerOverride;
  if (
    env.RECHARGE_PROVIDER === 'mock' &&
    env.RECHARGE_ENABLED &&
    (env.NODE_ENV === 'test' || env.NODE_ENV === 'sandbox' || env.APP_ENV === 'sandbox')
  ) {
    return mockSingleton;
  }
  return disabledSingleton;
}

export function getRechargeProviderDiagnostics() {
  const provider = getRechargeProvider();
  return {
    configuredProvider: env.RECHARGE_PROVIDER,
    rechargeEnabled: env.RECHARGE_ENABLED,
    activeProvider: provider.name,
    isEnabled: provider.isEnabled,
    isSynthetic: provider.isSynthetic,
  };
}
