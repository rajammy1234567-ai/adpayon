import { apiClient } from './client';

export interface WalletSummaryResponse {
  availablePoints: number;
  availableUsd: number;
  reservedPoints: number;
  reservedUsd: number;
  totalEarnedPoints: number;
  totalEarnedUsd: number;
  totalWithdrawnPoints: number;
  totalWithdrawnUsd: number;
  pointsConversionRate?: string;
  minWithdrawalPoints?: number;
  minWithdrawalUsd?: number;
  // Legacy INR fields
  availableBalancePaise: number;
  availableBalanceRupees: number;
  confirmedBalancePaise: number;
  confirmedBalanceRupees: number;
  reservedWithdrawalPaise: number;
  reservedWithdrawalRupees: number;
  totalEarnedPaise: number;
  totalEarnedRupees: number;
  totalWithdrawnPaise: number;
  totalWithdrawnRupees: number;
  pointsBalance: number;
  minWithdrawalPaise: number;
  minWithdrawalRupees: number;
  kycStatus?: string;
}

export interface WalletTransactionItem {
  id: string;
  type: string;
  amountPaise: number;
  amountRupees: number;
  pointsEquivalent: number;
  usdEquivalent?: number;
  rewardKind?: 'CASH' | 'PROMOTIONAL_POINTS';
  status: string;
  notes: string;
  createdAt: string;
  attendanceDate?: string;
  dayOfCycle?: number;
  currentStreak?: number;
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export async function fetchWalletSummaryApi(): Promise<WalletSummaryResponse> {
  const res = await apiClient<ApiResponse<WalletSummaryResponse>>('/wallet/summary', {
    method: 'GET',
    requiresAuth: true,
  });
  return res.data;
}

export async function fetchWalletTransactionsApi(
  page: number = 1
): Promise<{ transactions: WalletTransactionItem[] }> {
  const res = await apiClient<ApiResponse<{ transactions: WalletTransactionItem[] }>>(
    `/wallet/transactions?page=${page}`,
    {
      method: 'GET',
      requiresAuth: true,
    }
  );
  return res.data;
}

export async function submitWithdrawalApi(payload: {
  pointsAmount?: number;
  amountPaise?: number;
  payoutMode: 'BANK_ACCOUNT' | 'USDT_WALLET' | 'BANK_TRANSFER' | 'UPI' | 'USD_ACCOUNT';
  accountPassword: string;
  currency?: 'USD' | 'INR';
  quoteToken?: string;
  idempotencyKey?: string;
  beneficiaryDetails: {
    accountHolderName?: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
    usdtAddress?: string;
    network?: 'BEP20';
    usdAccount?: string;
    upiId?: string;
  };
}) {
  const res = await apiClient<ApiResponse<{ withdrawal: any; remainingPoints?: number }>>(
    '/wallet/withdraw',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: true,
    }
  );
  return res.data;
}

export async function submitKycApi(payload: {
  panNumber: string;
  aadhaarLast4?: string;
  accountHolderName?: string;
  bankAccount?: string;
  ifscCode?: string;
}) {
  const res = await apiClient<ApiResponse<{ kycStatus: string }>>('/users/kyc', {
    method: 'POST',
    body: JSON.stringify(payload),
    requiresAuth: true,
  });
  return res.data;
}

export async function deleteAccountApi() {
  const res = await apiClient<ApiResponse<{ message: string }>>('/users/delete-account', {
    method: 'POST',
    body: JSON.stringify({ confirmation: 'DELETE_MY_ACCOUNT' }),
    requiresAuth: true,
  });
  return res.data;
}

export interface RedemptionOptions {
  usdEnabled: boolean;
  minPaise: number;
  paisePerUsd?: number | null;
  usdInstructions?: string;
}

export interface RedemptionQuote {
  token: string;
  amountPaise: number;
  currency: 'INR' | 'USD';
  payoutMinor: number;
  paisePerUsd?: number;
  expiresAt: string;
}

export async function fetchRedemptionOptions(): Promise<RedemptionOptions> {
  const res = await apiClient<ApiResponse<RedemptionOptions>>('/wallet/redemption-policy', {
    method: 'GET',
    requiresAuth: true,
  });
  return res.data;
}

export async function fetchRedemptionQuote(amountPaise: number, currency: 'INR' | 'USD'): Promise<RedemptionQuote> {
  const res = await apiClient<ApiResponse<RedemptionQuote>>('/wallet/quote', {
    method: 'POST',
    body: JSON.stringify({ amountPaise, currency }),
    requiresAuth: true,
  });
  return res.data;
}

export interface CurrencyWithdrawalLimits {
  minMinor: number;
  maxMinor: number;
  dailyLimitMinor: number;
  monthlyLimitMinor: number;
  feePercentBps: number;
  fixedFeeMinor: number;
}

export interface RedemptionOptionsResponse {
  livePayoutsEnabled: boolean;
  emergencyDisabled: boolean;
  inrEnabled: boolean;
  usdEnabled: boolean;
  methods: {
    upi: boolean;
    inrBank: boolean;
    usdInternationalBank: boolean;
  };
  supportedCountries: string[];
  kycRequired: boolean;
  beneficiaryVerificationRequired: boolean;
  kycStatus: string;
  inrLimits: CurrencyWithdrawalLimits;
  usdLimits: CurrencyWithdrawalLimits;
  paisePerUsd: number | null;
  usdInstructions: string;
  payoutProviderStatus: string;
  version: number;
}

export interface PayoutBeneficiaryItem {
  id: string;
  currency: 'INR' | 'USD';
  method: 'UPI' | 'INR_BANK' | 'USD_INTERNATIONAL_BANK';
  label: string;
  countryCode: string;
  details: {
    upiId?: string;
    accountHolderName: string;
    accountNumberMasked?: string;
    ifscCode?: string;
    bankName?: string;
    swiftBic?: string;
    ibanOrRouting?: string;
    bankCountry?: string;
  };
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejectionReason?: string;
  createdAt: string;
}

export interface WithdrawalHistoryItem {
  id: string;
  referenceNumber: string;
  currency: 'INR' | 'USD';
  payoutMode: string;
  payoutMinor: number;
  feeMinor: number;
  netPayoutMinor: number;
  amountPaise: number;
  status: string;
  payoutReference?: string;
  rejectionReason?: string;
  createdAt: string;
  processedAt?: string | null;
}

export async function getRedemptionOptionsApi(): Promise<RedemptionOptionsResponse> {
  const res = await apiClient<ApiResponse<RedemptionOptionsResponse>>('/wallet/redemption-options', {
    method: 'GET',
    requiresAuth: true,
  });
  return res.data;
}

export async function listBeneficiariesApi(): Promise<PayoutBeneficiaryItem[]> {
  const res = await apiClient<ApiResponse<{ beneficiaries: PayoutBeneficiaryItem[] }>>(
    '/wallet/beneficiaries',
    { method: 'GET', requiresAuth: true }
  );
  return res.data?.beneficiaries || [];
}

export async function createBeneficiaryApi(payload: {
  currency: 'INR' | 'USD';
  method: 'UPI' | 'INR_BANK' | 'USD_INTERNATIONAL_BANK';
  label: string;
  countryCode: string;
  accountHolderName: string;
  upiId?: string;
  accountNumber?: string;
  ifscCode?: string;
  bankName?: string;
  swiftBic?: string;
  ibanOrRouting?: string;
  bankCountry?: string;
}): Promise<PayoutBeneficiaryItem> {
  const res = await apiClient<ApiResponse<{ beneficiary: PayoutBeneficiaryItem }>>(
    '/wallet/beneficiaries',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: true,
    }
  );
  return res.data.beneficiary;
}

export async function deleteBeneficiaryApi(id: string): Promise<void> {
  await apiClient(`/wallet/beneficiaries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    requiresAuth: true,
  });
}

export async function listMyWithdrawalsApi(): Promise<WithdrawalHistoryItem[]> {
  const res = await apiClient<ApiResponse<{ withdrawals: WithdrawalHistoryItem[] }>>(
    '/wallet/withdrawals',
    { method: 'GET', requiresAuth: true }
  );
  return res.data?.withdrawals || [];
}

export async function submitWithdrawalFoundationApi(payload: {
  currency: 'INR' | 'USD';
  payoutMode: 'UPI' | 'INR_BANK' | 'USD_INTERNATIONAL_BANK';
  amountMinor: number;
  beneficiaryId: string;
  idempotencyKey: string;
}) {
  const res = await apiClient<ApiResponse<{ duplicate: boolean; withdrawal: WithdrawalHistoryItem }>>(
    '/wallet/withdraw',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      requiresAuth: true,
    }
  );
  return res;
}
