import { apiClient } from './client';
import {
  AttendanceStatusResponse,
  SponsoredBannerItem,
  PlayEarnActivityInfo,
  PlayEarnSpinResult,
  PlayEarnScratchCard,
  PlayEarnQuizQuestion,
  VideoContentItem,
  ShoppingMerchantItem,
  CashbackClaimItem,
  ReferralLeaderboardEntry,
} from '@adpayon/shared';

// Attendance
export async function getAttendanceStatusApi(): Promise<AttendanceStatusResponse> {
  const res = await apiClient<{ success: boolean; data: AttendanceStatusResponse }>('/attendance/status', {
    requiresAuth: true,
  });
  return res.data;
}

export async function claimAttendanceApi(): Promise<{
  recordId?: string;
  message: string;
  currentStreak: number;
  dayOfCycle: number;
  pointsAwarded: number;
  usdValue: number;
  status?: string;
  claimedToday: boolean;
  attendanceDate?: string;
  ledgerEntryId?: string;
}> {
  const res = await apiClient<{ success: boolean; data: any }>('/attendance/check-in', {
    method: 'POST',
    requiresAuth: true,
  });
  return res.data;
}

import { API_BASE_URL } from './config';

// Banners
export function resolveBannerMediaUrl(url?: string): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  const origin = API_BASE_URL.replace(/\/api\/?$/, '');
  if (/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?(\/|$)/i.test(trimmed)) {
    return trimmed.replace(/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i, origin);
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  return `${origin}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

export async function getSponsoredBannersApi(placement?: string): Promise<SponsoredBannerItem[]> {
  const query = placement ? `?placement=${encodeURIComponent(placement)}` : '';
  const res = await apiClient<{ success: boolean; data: SponsoredBannerItem[] }>(`/banners${query}`);
  return (res.data || []).map((b) => {
    const resolvedMedia = resolveBannerMediaUrl(b.mediaUrl || b.imageUrl);
    return {
      ...b,
      imageUrl: resolvedMedia,
      mediaUrl: resolvedMedia,
      logoUrl: resolveBannerMediaUrl(b.logoUrl),
      detailPhotoUrl: resolveBannerMediaUrl(b.detailPhotoUrl),
    };
  });
}

export async function getBannerDetailApi(id: string): Promise<SponsoredBannerItem> {
  const res = await apiClient<{ success: boolean; data: SponsoredBannerItem }>(`/banners/${id}`);
  const b = res.data;
  const resolvedMedia = resolveBannerMediaUrl(b.mediaUrl || b.imageUrl);
  return {
    ...b,
    imageUrl: resolvedMedia,
    mediaUrl: resolvedMedia,
    logoUrl: resolveBannerMediaUrl(b.logoUrl),
    detailPhotoUrl: resolveBannerMediaUrl(b.detailPhotoUrl),
  };
}

export interface PublicAppConfig {
  attendanceRewards: number[];
  coinsPerRupee: number;
  coinsPer10Rupees: number;
  minWithdrawalCoins: number;
  minWithdrawalRupees: number;
  supportDetails: {
    whatsappNumber: string;
    email: string;
    businessEmail: string;
    timings: string;
    officeAddress: string;
  };
  referralConfig?: {
    referralSystemEnabled: boolean;
    rewardsEnabled: boolean;
    maxLevels: number;
    activeLevelsCount: number;
  };
  aboutUs?: {
    en: {
      tagline: string;
      overview: string;
      mission: string;
      payoutDisclosure: string;
      sections: Array<{ key: string; title: string; description: string }>;
    };
    hi: {
      tagline: string;
      overview: string;
      mission: string;
      payoutDisclosure: string;
      sections: Array<{ key: string; title: string; description: string }>;
    };
  };
  featureFlags?: {
    socialMediaEnabled?: boolean;
    businessPromotionEnabled?: boolean;
    academyEnabled?: boolean;
    marketingMaterialsEnabled?: boolean;
    financialCatalogueEnabled?: boolean;
    liveMeetingsDownlineHostEnabled?: boolean;
    scanDirectEnabled?: boolean;
  };
  version: number;
}

export async function getPublicAppConfigApi(): Promise<PublicAppConfig> {
  const res = await apiClient<{ success: boolean; data: PublicAppConfig }>('/config/public');
  return res.data;
}

export async function updateUserProfileApi(data: {
  name?: string;
  email?: string;
  state?: string;
  city?: string;
}): Promise<any> {
  const res = await apiClient<{ success: boolean; data: any }>('/users/profile', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    requiresAuth: true,
  });
  return res.data;
}

export async function trackBannerClickApi(id: string): Promise<void> {
  try {
    await apiClient(`/banners/${id}/click`, { method: 'POST' });
  } catch {
    // Non-blocking
  }
}

// Play & Earn Activities
export async function getPlayEarnActivitiesApi(): Promise<PlayEarnActivityInfo[]> {
  const res = await apiClient<{ success: boolean; data: PlayEarnActivityInfo[] }>('/play-earn/activities', {
    requiresAuth: true,
  });
  return res.data || [];
}

export async function spinWheelApi(): Promise<PlayEarnSpinResult> {
  const res = await apiClient<{ success: boolean; data: PlayEarnSpinResult }>('/play-earn/spin', {
    method: 'POST',
    requiresAuth: true,
  });
  return res.data;
}

export async function scratchCardApi(): Promise<PlayEarnScratchCard> {
  const res = await apiClient<{ success: boolean; data: PlayEarnScratchCard }>('/play-earn/scratch', {
    method: 'POST',
    requiresAuth: true,
  });
  return res.data;
}

export async function validatePuzzleApi(data: {
  finalBoard: number[];
  moves: number;
  elapsedSeconds: number;
}): Promise<{ pointsAwarded: number; usdValue: number; message: string; remainingAttempts: number }> {
  const res = await apiClient<{ success: boolean; data: any }>('/play-earn/puzzle/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    requiresAuth: true,
  });
  return res.data;
}

export async function getQuizQuestionsApi(): Promise<{ questions: PlayEarnQuizQuestion[]; remainingAttempts: number }> {
  const res = await apiClient<{ success: boolean; data: any }>('/play-earn/quiz/questions', {
    requiresAuth: true,
  });
  return res.data;
}

export async function submitQuizAnswersApi(answers: Record<string, number>): Promise<{
  correctCount: number;
  totalQuestions: number;
  pointsAwarded: number;
  usdValue: number;
  message: string;
  remainingAttempts: number;
}> {
  const res = await apiClient<{ success: boolean; data: any }>('/play-earn/quiz/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ answers }),
    requiresAuth: true,
  });
  return res.data;
}

// Video Content
export async function getPublishedVideosApi(category?: string): Promise<VideoContentItem[]> {
  const q = category && category !== 'ALL' ? `?category=${encodeURIComponent(category)}` : '';
  const res = await apiClient<{ success: boolean; data: VideoContentItem[] }>(`/videos${q}`);
  return res.data || [];
}

// Shopping & Cashback
export async function getShoppingMerchantsApi(): Promise<ShoppingMerchantItem[]> {
  const res = await apiClient<{ success: boolean; data: ShoppingMerchantItem[] }>('/shopping/merchants');
  return res.data || [];
}

export async function submitCashbackClaimApi(data: {
  merchantId: string;
  orderId: string;
  orderAmount: number;
  currency?: string;
  claimedPoints: number;
  proofFileId?: string;
  proofUrl?: string;
  notes?: string;
}): Promise<any> {
  const res = await apiClient<{ success: boolean; data: any }>('/shopping/claims', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    requiresAuth: true,
  });
  return res.data;
}

export async function getUserCashbackClaimsApi(): Promise<CashbackClaimItem[]> {
  const res = await apiClient<{ success: boolean; data: CashbackClaimItem[] }>('/shopping/my-claims', {
    requiresAuth: true,
  });
  return res.data || [];
}

// Leaderboard
export async function getReferralLeaderboardApi(): Promise<ReferralLeaderboardEntry[]> {
  const res = await apiClient<{ success: boolean; data: ReferralLeaderboardEntry[] }>('/referrals/leaderboard', {
    requiresAuth: true,
  });
  return res.data || [];
}

