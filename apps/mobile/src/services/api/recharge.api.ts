import { apiClient } from './client';

export interface RechargeOperatorItem {
  code: string;
  name: string;
  active: boolean;
}

export interface RechargePlanApiItem {
  planId: string;
  operatorCode: string;
  title: string;
  amountPaise: number;
  validity: string;
  benefits: string;
  pointsRequired: number;
  isSynthetic: boolean;
}

export interface RechargeTxApiItem {
  id: string;
  rechargeCode: string;
  mobileMasked: string;
  operatorCode: string;
  planTitle: string;
  amountPaise: number;
  pointsRequired: number;
  status: string;
  providerRef: string | null;
  failureReason: string | null;
  isSynthetic: boolean;
  createdAt: string;
}

interface Envelope<T> {
  success: boolean;
  data?: T;
  error?: { code?: string; message?: string };
}

export async function fetchRechargeConfigApi() {
  const res = await apiClient<
    Envelope<{
      provider: { activeProvider: string; isEnabled: boolean; isSynthetic: boolean };
      policy: { policyVersion: number; pointsPerRupee: number };
      availablePoints: number;
      operators: RechargeOperatorItem[];
    }>
  >('/recharge/config');
  if (!res.success || !res.data) throw new Error(res.error?.message || 'Unable to load recharge config');
  return res.data;
}

export async function fetchRechargePlansApi(operator: string) {
  const res = await apiClient<
    Envelope<{ isEnabled: boolean; isSynthetic: boolean; items: RechargePlanApiItem[] }>
  >(`/recharge/plans?operator=${encodeURIComponent(operator)}`);
  if (!res.success || !res.data) throw new Error(res.error?.message || 'Unable to load plans');
  return res.data;
}

export async function initiateRechargeApi(payload: {
  mobile: string;
  operatorCode: string;
  planId: string;
  idempotencyKey: string;
}) {
  const res = await apiClient<Envelope<{ transaction: RechargeTxApiItem; duplicate: boolean }>>(
    '/recharge/initiate',
    { method: 'POST', body: JSON.stringify(payload) }
  );
  if (!res.success || !res.data) throw new Error(res.error?.message || 'Recharge failed');
  return res.data;
}

export async function fetchMyRechargesApi() {
  const res = await apiClient<Envelope<{ items: RechargeTxApiItem[] }>>('/recharge/transactions');
  if (!res.success || !res.data) throw new Error(res.error?.message || 'Unable to load history');
  return res.data.items;
}
