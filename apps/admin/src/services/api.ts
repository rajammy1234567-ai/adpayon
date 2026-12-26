import {
  Campaign,
  Task,
  TaskCompletion,
  AdminAuditLog,
  PlatformMetrics,
  AdminUser,
  Pagination,
  AdminNewsArticle,
  Category,
  Offer,
} from '../types';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').trim().replace(/\/+$/, '');
export const API_ORIGIN = /^https?:\/\//i.test(API_BASE) ? API_BASE.replace(/\/api$/i, '') : '';

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  if (url.startsWith('/') && API_ORIGIN) {
    return `${API_ORIGIN}${url}`;
  }
  return url;
}

export class ApiError extends Error {
  public code?: string;
  public details?: any;
  public fieldErrors?: Record<string, string>;
  public retryAfterSeconds?: number;

  constructor(
    message: string,
    code?: string,
    details?: any,
    fieldErrors?: Record<string, string>,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.details = details;
    this.fieldErrors = fieldErrors;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const isSandboxMode =
  import.meta.env.VITE_APP_ENV === 'sandbox' ||
  (typeof window !== 'undefined' && window.location.port === '5174');

const STORAGE_PREFIX = isSandboxMode ? 'adpayon_sandbox_admin_' : 'adpayon_admin_';

export const STORAGE_KEYS = {
  ACCESS_TOKEN: `${STORAGE_PREFIX}access_token`,
  REFRESH_TOKEN: `${STORAGE_PREFIX}refresh_token`,
  USER: `${STORAGE_PREFIX}user`,
};

class ApiClient {
  private accessToken: string | null = null;
  private refreshToken: string | null = null;

  constructor() {
    this.accessToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    this.refreshToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
  }

  public setTokens(access: string, refresh: string) {
    this.accessToken = access;
    this.refreshToken = refresh;
    localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, access);
    localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, refresh);
  }

  public clearTokens() {
    this.accessToken = null;
    this.refreshToken = null;
    localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER);
  }

  public hasToken(): boolean {
    return !!this.accessToken;
  }

  public getRefreshToken(): string | null {
    return this.refreshToken;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit & { timeoutMs?: number } = {}
  ): Promise<T> {
    const { timeoutMs = 15000, signal: userSignal, ...fetchOptions } = options;

    const controller = new AbortController();
    let isTimedOut = false;

    const timeoutId = setTimeout(() => {
      isTimedOut = true;
      controller.abort();
    }, timeoutMs);

    if (userSignal) {
      if (userSignal.aborted) {
        controller.abort();
      } else {
        userSignal.addEventListener('abort', () => controller.abort(), { once: true });
      }
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(fetchOptions.headers as Record<string, string>),
    };

    if (!this.accessToken && typeof window !== 'undefined') {
      this.accessToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    }

    if (this.accessToken) {
      headers['Authorization'] = `Bearer ${this.accessToken}`;
    }

    const config: RequestInit = {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    };

    let response: Response;
    try {
      response = await fetch(`${API_BASE}${endpoint}`, config);
    } catch (err: any) {
      if (err.name === 'AbortError' || isTimedOut) {
        throw new ApiError(
          'Request timed out. The backend server took too long to respond. Please verify connectivity and try again.',
          'TIMEOUT'
        );
      }
      throw new ApiError(
        err.message || 'Network communication error. Unable to connect to server.',
        'NETWORK_ERROR'
      );
    } finally {
      clearTimeout(timeoutId);
    }

    // Automatic token rotation on 401 Unauthorized
    if (response.status === 401 && this.refreshToken && !endpoint.includes('/auth/')) {
      const refreshed = await this.tryRefreshToken();
      if (refreshed) {
        headers['Authorization'] = `Bearer ${this.accessToken}`;
        response = await fetch(`${API_BASE}${endpoint}`, { ...config, headers });
      } else {
        this.clearTokens();
        window.location.href = '/login';
        throw new Error('Session expired. Please log in again.');
      }
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const retryAfterHeader = response.headers.get('Retry-After');
      const retryAfterSeconds =
        typeof data.error?.retryAfterSeconds === 'number'
          ? data.error.retryAfterSeconds
          : retryAfterHeader && /^\d+$/.test(retryAfterHeader)
          ? Number(retryAfterHeader)
          : undefined;
      const errorMsg = data.error?.message || data.error?.code || `Request failed with status ${response.status}`;
      throw new ApiError(errorMsg, data.error?.code, data.error?.details, data.error?.fieldErrors, retryAfterSeconds);
    }

    return data;
  }

  private async tryRefreshToken(): Promise<boolean> {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: this.refreshToken }),
      });
      if (!res.ok) return false;
      const body = await res.json();
      if (body.success && body.data?.tokens) {
        this.setTokens(body.data.tokens.accessToken, body.data.tokens.refreshToken);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  // --- Auth Endpoints ---
  public async login(
    identifier: string,
    password: string,
    options: { signal?: AbortSignal; timeoutMs?: number } = {}
  ) {
    const res = await this.request<{
      success: boolean;
      data: {
        mfaRequired?: boolean;
        accessToken: string;
        refreshToken: string;
        admin: AdminUser;
      };
    }>('/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, mobile: identifier, password }),
      ...options,
    });
    if (res.success && res.data.accessToken) {
      this.setTokens(res.data.accessToken, res.data.refreshToken);
      localStorage.setItem('adpayon_admin_user', JSON.stringify(res.data.admin));
    }
    return res;
  }

  public async changeOwnPassword(currentPassword: string, newPassword: string) {
    return this.request<{ success: boolean; message: string }>('/admin/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  }

  public async logout() {
    try {
      if (this.refreshToken) {
        await this.request('/admin/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refreshToken: this.refreshToken }),
        });
      }
    } finally {
      this.clearTokens();
    }
  }

  public async getMe() {
    return this.request<{ success: boolean; data: { admin: AdminUser } }>('/admin/auth/me');
  }

  // --- Metrics ---
  public async getMetrics() {
    return this.request<{ success: boolean; data: PlatformMetrics }>('/admin/metrics');
  }

  // --- Campaigns ---
  public async listCampaigns(query: { page?: number; limit?: number; status?: string } = {}) {
    const params = new URLSearchParams();
    if (query.page) params.set('page', query.page.toString());
    if (query.limit) params.set('limit', query.limit.toString());
    if (query.status && query.status !== 'ALL') params.set('status', query.status);

    return this.request<{
      success: boolean;
      data: { campaigns: Campaign[]; pagination: Pagination };
    }>(`/admin/campaigns?${params.toString()}`);
  }

  public async getCampaign(id: string) {
    return this.request<{ success: boolean; data: { campaign: Campaign } }>(`/admin/campaigns/${id}`);
  }

  public async createCampaign(data: {
    name: string;
    advertiserName: string;
    description?: string;
    advertiserBudgetPaise: number;
    authorizedAgreementRef?: string;
    isSandbox?: boolean;
    startDate?: string;
    endDate?: string;
  }) {
    return this.request<{ success: boolean; data: { campaign: Campaign } }>('/admin/campaigns', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async updateCampaign(id: string, data: Partial<Campaign>) {
    return this.request<{ success: boolean; data: { campaign: Campaign } }>(`/admin/campaigns/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  public async revealCampaignSecret(id: string) {
    return this.request<{ success: boolean; data: { campaignId: string; webhookSecret: string } }>(
      `/admin/campaigns/${id}/reveal-secret`,
      { method: 'POST' }
    );
  }

  // --- Tasks ---
  public async listTasks(query: { page?: number; limit?: number; campaignId?: string; status?: string } = {}) {
    const params = new URLSearchParams();
    if (query.page) params.set('page', query.page.toString());
    if (query.limit) params.set('limit', query.limit.toString());
    if (query.campaignId) params.set('campaignId', query.campaignId);
    if (query.status && query.status !== 'ALL') params.set('status', query.status);

    return this.request<{
      success: boolean;
      data: { tasks: Task[]; pagination: Pagination };
    }>(`/admin/tasks?${params.toString()}`);
  }

  public async getTask(id: string) {
    return this.request<{ success: boolean; data: { task: Task } }>(`/admin/tasks/${id}`);
  }

  public async createTask(data: {
    campaignId: string;
    title: string;
    description: string;
    category: string;
    verificationMethod: string;
    rewardPoints: number;
    totalCap: number;
    dailyCapPerUser: number;
    dwellTimeSeconds: number;
    targeting?: {
      minAncestryDepth?: number;
      kycRequired?: boolean;
      allowedStates?: string[];
    };
    externalActionUrl?: string;
    instructions?: string;
    articleReadConfig?: any;
    videoWatchConfig?: any;
    appInstallConfig?: any;
    expiresAt?: string;
  }) {
    return this.request<{ success: boolean; data: { task: Task } }>('/admin/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async updateTask(id: string, data: Partial<Task> & { articleReadConfig?: any; videoWatchConfig?: any; appInstallConfig?: any; expiresAt?: string }) {
    return this.request<{ success: boolean; data: { task: Task } }>(`/admin/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  public async publishTask(id: string) {
    return this.request<{ success: boolean; data: { task: Task } }>(`/admin/tasks/${id}/publish`, {
      method: 'POST',
    });
  }

  public async pauseTask(id: string) {
    return this.request<{ success: boolean; data: { task: Task } }>(`/admin/tasks/${id}/pause`, {
      method: 'POST',
    });
  }

  public async expireTask(id: string) {
    return this.request<{ success: boolean; data: { task: Task } }>(`/admin/tasks/${id}/expire`, {
      method: 'POST',
    });
  }

  // --- Completions & Review Queue ---
  public async listCompletions(query: {
    page?: number;
    limit?: number;
    status?: string;
    verificationMethod?: string;
    taskId?: string;
  } = {}) {
    const params = new URLSearchParams();
    if (query.page) params.set('page', query.page.toString());
    if (query.limit) params.set('limit', query.limit.toString());
    if (query.status && query.status !== 'ALL') params.set('status', query.status);
    if (query.verificationMethod && query.verificationMethod !== 'ALL') {
      params.set('verificationMethod', query.verificationMethod);
    }
    if (query.taskId) params.set('taskId', query.taskId);

    return this.request<{
      success: boolean;
      data: { completions: TaskCompletion[]; pagination: Pagination };
    }>(`/admin/tasks/completions?${params.toString()}`);
  }

  public async reviewCompletion(id: string, data: {
    status: 'VERIFIED' | 'REJECTED';
    adminReviewNotes: string;
    rejectionReason?: string;
  }) {
    return this.request<{ success: boolean; data: { completion: any } }>(
      `/admin/tasks/completions/${id}/review`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  }

  // --- Audit Logs ---
  public async listAuditLogs(query: { page?: number; limit?: number; action?: string; targetEntity?: string } = {}) {
    const params = new URLSearchParams();
    if (query.page) params.set('page', query.page.toString());
    if (query.limit) params.set('limit', query.limit.toString());
    if (query.action) params.set('action', query.action);
    if (query.targetEntity) params.set('targetEntity', query.targetEntity);

    return this.request<{
      success: boolean;
      data: { logs: AdminAuditLog[]; pagination: Pagination };
    }>(`/admin/audit-logs?${params.toString()}`);
  }

  // --- Curated News Articles ---
  public async listNews() {
    return this.request<{
      success: boolean;
      data: AdminNewsArticle[];
    }>('/admin/news');
  }

  public async createNews(data: {
    title: string;
    summary: string;
    source: string;
    url: string;
    category?: string;
    priority?: number;
    isPublished?: boolean;
  }) {
    return this.request<{
      success: boolean;
      data: AdminNewsArticle;
    }>('/admin/news', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async updateNews(
    id: string,
    data: Partial<{
      title: string;
      summary: string;
      source: string;
      url: string;
      category: string;
      priority: number;
      isPublished: boolean;
    }>
  ) {
    return this.request<{
      success: boolean;
      data: AdminNewsArticle;
    }>(`/admin/news/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  public async publishNews(id: string) {
    return this.request<{
      success: boolean;
      data: { id: string; isPublished: boolean; publishedAt: string };
    }>(`/admin/news/${id}/publish`, {
      method: 'POST',
    });
  }

  public async unpublishNews(id: string) {
    return this.request<{
      success: boolean;
      data: { id: string; isPublished: boolean };
    }>(`/admin/news/${id}/unpublish`, {
      method: 'POST',
    });
  }

  public async deleteNews(id: string) {
    return this.request<{
      success: boolean;
      message: string;
    }>(`/admin/news/${id}`, {
      method: 'DELETE',
    });
  }

  // --- Category Management ---
  public async listCategories(status?: string) {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request<{
      success: boolean;
      data: Category[];
    }>(`/admin/categories${query}`);
  }

  public async createCategory(data: Partial<Category>) {
    return this.request<{
      success: boolean;
      data: Category;
    }>('/admin/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async updateCategory(id: string, data: Partial<Category>) {
    return this.request<{
      success: boolean;
      data: Category;
    }>(`/admin/categories/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  public async deleteCategory(id: string) {
    return this.request<{
      success: boolean;
      message: string;
    }>(`/admin/categories/${id}`, {
      method: 'DELETE',
    });
  }

  // --- Offer Management ---
  public async listOffers(params?: {
    categoryId?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const queryParts: string[] = [];
    if (params?.categoryId) queryParts.push(`categoryId=${encodeURIComponent(params.categoryId)}`);
    if (params?.status) queryParts.push(`status=${encodeURIComponent(params.status)}`);
    if (params?.search) queryParts.push(`search=${encodeURIComponent(params.search)}`);
    if (params?.page) queryParts.push(`page=${params.page}`);
    if (params?.limit) queryParts.push(`limit=${params.limit}`);
    const query = queryParts.length ? `?${queryParts.join('&')}` : '';

    return this.request<{
      success: boolean;
      data: {
        items: Offer[];
        pagination: {
          page: number;
          limit: number;
          total: number;
          totalPages: number;
        };
      };
    }>(`/admin/offers${query}`);
  }

  public async getRedemptionPolicy() {
    return this.request<{ success: boolean; data: any }>('/admin/redemption-policy');
  }
  public async saveRedemptionPolicy(data: any) {
    return this.request('/admin/redemption-policy', { method: 'PUT', body: JSON.stringify(data) });
  }
  public async listAdminBeneficiaries(status: string = 'ALL') {
    return this.request<{ success: boolean; data: { beneficiaries: any[] } }>(
      `/admin/beneficiaries?status=${encodeURIComponent(status)}`
    );
  }
  public async reviewAdminBeneficiary(id: string, data: { verificationStatus: 'VERIFIED' | 'REJECTED'; rejectionReason?: string }) {
    return this.request(`/admin/beneficiaries/${id}/review`, { method: 'POST', body: JSON.stringify(data) });
  }
  public async getWithdrawalReconciliation() {
    return this.request<{ success: boolean; data: { summaryByCurrencyAndStatus: any[]; auditLogs: any[] } }>(
      '/admin/withdrawals/reconciliation'
    );
  }
  public async listPayoutRequests(status: string, page: number) {
    return this.request<{ success: boolean; data: { withdrawals: any[]; pagination: { pages: number } } }>(`/admin/withdrawals?status=${encodeURIComponent(status)}&page=${page}`);
  }
  public async reviewPayoutRequest(id: string, data: { status: string; adminReviewNotes: string; payoutReference?: string }) {
    return this.request(`/admin/withdrawals/${id}/review`, { method: 'POST', body: JSON.stringify(data) });
  }

  public async listOfferSubmissions(status: string, page: number) {
    return this.request<{ success: boolean; data: { items: any[]; pagination: { totalPages: number } } }>(`/admin/offer-submissions?status=${encodeURIComponent(status)}&page=${page}`);
  }
  public async reviewOfferSubmission(id: string, status: string, reviewNotes: string) {
    return this.request(`/admin/offer-submissions/${id}/review`, { method: 'POST', body: JSON.stringify({ status, reviewNotes }) });
  }

  public async getOffer(id: string) {
    return this.request<{
      success: boolean;
      data: Offer;
    }>(`/admin/offers/${id}`);
  }

  public async createOffer(data: Partial<Offer>) {
    return this.request<{
      success: boolean;
      data: Offer;
    }>('/admin/offers', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  public async updateOffer(id: string, data: Partial<Offer>) {
    return this.request<{
      success: boolean;
      data: Offer;
    }>(`/admin/offers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  public async deleteOffer(id: string) {
    return this.request<{
      success: boolean;
      message: string;
    }>(`/admin/offers/${id}`, {
      method: 'DELETE',
    });
  }

  // Sponsored Banners
  public async listBanners() {
    return this.request<{ success: boolean; data: any[] }>('/admin/banners');
  }
  public async createBanner(data: any) {
    return this.request<{ success: boolean; data: any }>('/admin/banners', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }
  public async updateBanner(id: string, data: any) {
    return this.request<{ success: boolean; data: any }>(`/admin/banners/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }
  public async deleteBanner(id: string) {
    return this.request<{ success: boolean; message: string }>(`/admin/banners/${id}`, {
      method: 'DELETE',
    });
  }
  public async uploadCampaignMedia(file: File): Promise<{
    fileId: string;
    url: string;
    mimeType?: string;
    mediaType?: 'IMAGE' | 'VIDEO' | 'PDF';
    size?: number;
  }> {
    const formData = new FormData();
    formData.append('media', file);
    const token = this.accessToken || localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    const res = await fetch(`${API_BASE}/admin/uploads/media`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      throw new ApiError(json?.error?.message || 'Failed to upload image');
    }
    return json.data;
  }

  // Play & Earn Activities
  public async getPlayEarnConfigs() {
    return this.request<{ success: boolean; data: any[] }>('/admin/play-earn/configs');
  }
  public async updatePlayEarnConfig(activityType: string, data: any) {
    return this.request<{ success: boolean; data: any }>(`/admin/play-earn/configs/${activityType}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // Video Content
  public async listVideos() {
    return this.request<{ success: boolean; data: any[] }>('/admin/videos');
  }
  public async createVideo(data: any) {
    return this.request<{ success: boolean; data: any }>('/admin/videos', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }
  public async updateVideo(id: string, data: any) {
    return this.request<{ success: boolean; data: any }>(`/admin/videos/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }
  public async deleteVideo(id: string) {
    return this.request<{ success: boolean; message: string }>(`/admin/videos/${id}`, {
      method: 'DELETE',
    });
  }

  // Shopping Merchants & Cashback Claims
  public async listMerchants() {
    return this.request<{ success: boolean; data: any[] }>('/admin/shopping/merchants');
  }
  public async createMerchant(data: any) {
    return this.request<{ success: boolean; data: any }>('/admin/shopping/merchants', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }
  public async updateMerchant(id: string, data: any) {
    return this.request<{ success: boolean; data: any }>(`/admin/shopping/merchants/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }
  public async deleteMerchant(id: string) {
    return this.request<{ success: boolean; message: string }>(`/admin/shopping/merchants/${id}`, {
      method: 'DELETE',
    });
  }
  public async listCashbackClaims(status?: string) {
    const q = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request<{ success: boolean; data: any[] }>(`/admin/shopping/claims${q}`);
  }
  public async reviewCashbackClaim(id: string, data: { decision: 'APPROVE' | 'REJECT'; approvedPoints?: number; rejectionReason?: string; adminNotes?: string }) {
    return this.request<{ success: boolean; data: any }>(`/admin/shopping/claims/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // Daily Attendance Settings & Records
  public async getAttendanceSettings() {
    return this.request<{
      success: boolean;
      data: {
        attendanceEnabled: boolean;
        attendanceRewards: number[];
        totalCycleReward: number;
        timezone: string;
        version: number;
        updatedAt?: string;
      };
    }>('/admin/attendance/settings');
  }
  public async updateAttendanceSettings(data: {
    attendanceEnabled?: boolean;
    attendanceRewards?: number[];
  }) {
    return this.request<{
      success: boolean;
      data: {
        attendanceEnabled: boolean;
        attendanceRewards: number[];
        totalCycleReward: number;
        timezone: string;
        version: number;
        updatedAt?: string;
      };
    }>('/admin/attendance/settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }
  public async listAttendanceRecords(page = 1, limit = 20) {
    return this.request<{
      success: boolean;
      data: { records: any[]; total: number; page: number; limit: number };
    }>(`/admin/attendance/records?page=${page}&limit=${limit}`);
  }

  // App, Attendance & Support Config
  public async getAppConfig() {
    return this.request<{ success: boolean; data: any }>('/admin/config');
  }
  public async updateAppConfig(data: {
    attendanceRewards?: number[];
    minWithdrawalCoins?: number;
    supportDetails?: {
      whatsappNumber: string;
      email: string;
      businessEmail: string;
      timings: string;
      officeAddress: string;
    };
  }) {
    return this.request<{ success: boolean; data: any }>('/admin/config', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // Offer18 Integration
  public async fetchOffer18Offers() {
    return this.request<{ success: boolean; data: any[] }>('/admin/offer18/offers');
  }
  public async importOffer18Offer(data: any) {
    return this.request<{ success: boolean; data: any }>('/admin/offer18/import', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // 8-Level Referral Management
  public async getReferralPolicy() {
    return this.request<{ success: boolean; data: any }>('/admin/referrals/policy');
  }
  public async updateReferralPolicy(data: any) {
    return this.request<{ success: boolean; data: any }>('/admin/referrals/policy', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }
  public async getReferralOverview() {
    return this.request<{ success: boolean; data: any }>('/admin/referrals/overview');
  }
  public async searchReferralUsers(q = '', page = 1) {
    return this.request<{ success: boolean; data: any }>(
      `/admin/referrals/users?q=${encodeURIComponent(q)}&page=${page}`
    );
  }
  public async getUserReferralNetwork(userId: string) {
    return this.request<{ success: boolean; data: any }>(`/admin/referrals/users/${userId}/network`);
  }
  public async getReferralLedger(status = 'ALL', page = 1) {
    return this.request<{ success: boolean; data: any }>(
      `/admin/referrals/ledger?status=${encodeURIComponent(status)}&page=${page}`
    );
  }
  public async reverseReferralReward(entryId: string, reason: string) {
    return this.request<{ success: boolean; data: any }>(`/admin/referrals/ledger/${entryId}/reverse`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }
  public async getReferralAudit() {
    return this.request<{ success: boolean; data: any }>('/admin/referrals/audit');
  }

  // Google AdMob & Advertisement Configuration
  public async getAdConfig() {
    return this.request<{ success: boolean; data: { config: any; diagnostics: any; auditLogs?: any[] } }>('/admin/ads/config');
  }
  public async updateAdConfig(data: any) {
    return this.request<{ success: boolean; data: any }>('/admin/ads/config', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // Centralized Push & In-App Notification Management
  public async getPushProviderStatus() {
    return this.request<{ success: boolean; data: any }>('/admin/notifications/provider/status');
  }
  public async listAdminNotifications(params?: { status?: string; type?: string; page?: number; limit?: number }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.type) qs.set('type', params.type);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const query = qs.toString();
    return this.request<{ success: boolean; data: { items: any[]; pagination: Pagination } }>(
      `/admin/notifications${query ? `?${query}` : ''}`
    );
  }
  public async getAdminNotificationDetails(id: string) {
    return this.request<{ success: boolean; data: { campaign: any; sampleFailures: any[] } }>(
      `/admin/notifications/${id}`
    );
  }
  public async previewNotificationAudience(payload: { audienceType: string; audienceFilter?: any }) {
    return this.request<{ success: boolean; data: { audienceCount: number } }>(
      '/admin/notifications/preview-audience',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  }
  public async createAdminNotification(payload: any) {
    return this.request<{ success: boolean; data: any }>('/admin/notifications', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  public async cancelAdminNotification(id: string) {
    return this.request<{ success: boolean; data: any }>(`/admin/notifications/${id}/cancel`, {
      method: 'POST',
    });
  }
  public async retryAdminNotification(id: string) {
    return this.request<{ success: boolean; data: any }>(`/admin/notifications/${id}/retry`, {
      method: 'POST',
    });
  }
  public async processDueNotifications() {
    return this.request<{ success: boolean; data: any }>('/admin/notifications/process-due', {
      method: 'POST',
    });
  }

  // Advertiser Management (Super Admin)
  public async listAdminAdvertisers(params?: { status?: string; search?: string }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const query = qs.toString();
    return this.request<{ success: boolean; data: { items: any[] } }>(
      `/admin/advertisers${query ? `?${query}` : ''}`
    );
  }
  public async approveAdminAdvertiser(id: string, existingSponsorId?: string) {
    return this.request<{ success: boolean; data: any }>(`/admin/advertisers/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(existingSponsorId ? { existingSponsorId } : {}),
    });
  }
  public async rejectAdminAdvertiser(id: string, reason: string) {
    return this.request<{ success: boolean; data: any }>(`/admin/advertisers/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }
  public async suspendAdminAdvertiser(id: string, reason: string) {
    return this.request<{ success: boolean; data: any }>(`/admin/advertisers/${id}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }
  public async fundAdminAdvertiser(
    id: string,
    payload: { amountPaise: number; reason: string; idempotencyKey: string }
  ) {
    return this.request<{ success: boolean; data: any }>(`/admin/advertisers/${id}/fund`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  public async getAdminAdvertiserLedger(id: string) {
    return this.request<{ success: boolean; data: { items: any[] } }>(
      `/admin/advertisers/${id}/ledger`
    );
  }
  public async listAdminAdvertiserTasks(status = 'DRAFT') {
    return this.request<{ success: boolean; data: { items: any[]; eligibleUserCount: number } }>(
      `/admin/advertisers/tasks?status=${encodeURIComponent(status)}`
    );
  }
  public async approveAdminAdvertiserTask(
    id: string,
    payload: { action: 'APPROVE' | 'REJECT'; rewardPoints?: number; offlineCommercialAuthorized?: boolean; reason?: string }
  ) {
    return this.request<{ success: boolean; data: { task: any } }>(
      `/admin/advertisers/tasks/${id}/approve`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  }

  // Mobile Recharge Management (Super Admin)
  public async listAdminRecharges(params?: { status?: string; search?: string }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    const query = qs.toString();
    return this.request<{ success: boolean; data: { provider: any; counts: Record<string, number>; items: any[] } }>(
      `/admin/recharges${query ? `?${query}` : ''}`
    );
  }
  public async reconcileAdminRecharge(
    id: string,
    payload: { action: 'MARK_SUCCESS' | 'REFUND' | 'CHECK_STATUS'; notes: string }
  ) {
    return this.request<{ success: boolean; data: any }>(`/admin/recharges/${id}/reconcile`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  // --- Live Meetings & Training ---
  public async listAdminMeetings(status?: string) {
    const qs = status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '';
    return this.request<{ success: boolean; data: { meetings: any[] } }>(`/admin/meetings${qs}`);
  }
  public async searchMeetingAudienceUsers(q: string) {
    return this.request<{ success: boolean; data: { users: { id: string; name: string; mobile: string }[] } }>(
      `/admin/meetings/audience-users?q=${encodeURIComponent(q)}`
    );
  }
  public async createAdminMeeting(payload: {
    title: string;
    description: string;
    agenda?: string;
    passcode?: string;
    platform: 'GOOGLE_MEET' | 'ZOOM';
    meetingUrl: string;
    scheduledAt: string;
    durationMinutes: number;
    audienceType: 'ALL_USERS' | 'SELECTED_USERS' | 'DOWNLINE';
    targetUserIds?: string[];
    hostUserId?: string;
    attendanceCode?: string;
    attendanceRewardPoints?: number;
    recurrenceFrequency?: 'NONE' | 'WEEKLY';
    weeklyOccurrences?: number;
    publishImmediately?: boolean;
    sendAnnouncement?: boolean;
  }) {
    return this.request<{ success: boolean; data: { meeting: any; announcementCreated: boolean } }>(
      '/admin/meetings',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  }
  public async updateAdminMeeting(
    id: string,
    payload: Partial<{
      title: string;
      description: string;
      agenda: string;
      passcode: string;
      platform: 'GOOGLE_MEET' | 'ZOOM';
      meetingUrl: string;
      scheduledAt: string;
      durationMinutes: number;
      audienceType: 'ALL_USERS' | 'SELECTED_USERS' | 'DOWNLINE';
      targetUserIds: string[];
      hostUserId: string;
      attendanceCode: string;
      attendanceRewardPoints: number;
      isPublished: boolean;
    }>
  ) {
    return this.request<{ success: boolean; data: { meeting: any } }>(`/admin/meetings/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }
  public async publishAdminMeeting(id: string) {
    return this.request<{ success: boolean; data: { meeting: any } }>(`/admin/meetings/${id}/publish`, {
      method: 'POST',
    });
  }
  public async cancelAdminMeeting(id: string, reason?: string) {
    return this.request<{ success: boolean; data: { meeting: any } }>(`/admin/meetings/${id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || '' }),
    });
  }
  public async completeAdminMeeting(id: string) {
    return this.request<{ success: boolean; data: { meeting: any } }>(`/admin/meetings/${id}/complete`, {
      method: 'POST',
    });
  }
  public async announceAdminMeeting(id: string) {
    return this.request<{ success: boolean; data: { announced: boolean; campaignId?: string } }>(
      `/admin/meetings/${id}/announce`,
      { method: 'POST' }
    );
  }

  // --- Social Media Department ---
  public async listSocialMediaTasks() {
    return this.request<{ success: boolean; data: { tasks: any[] } }>('/admin/social-media/tasks');
  }
  public async createSocialMediaTask(payload: any) {
    return this.request<{ success: boolean; data: { task: any } }>('/admin/social-media/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  public async updateSocialMediaTask(id: string, payload: any) {
    return this.request<{ success: boolean; data: { task: any } }>(`/admin/social-media/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }
  public async listSocialMediaSubmissions(
    params?: string | { status?: string; platform?: string; search?: string }
  ) {
    const query =
      typeof params === 'string'
        ? params
          ? `?status=${encodeURIComponent(params)}`
          : ''
        : (() => {
            const sp = new URLSearchParams();
            if (params?.status) sp.set('status', params.status);
            if (params?.platform) sp.set('platform', params.platform);
            if (params?.search) sp.set('search', params.search);
            const str = sp.toString();
            return str ? `?${str}` : '';
          })();
    return this.request<{ success: boolean; data: { submissions: any[] } }>(
      `/admin/social-media/submissions${query}`
    );
  }
  public async reviewSocialMediaSubmission(
    id: string,
    payload: {
      decision: 'APPROVE' | 'REJECT' | 'REQUEST_RESUBMISSION';
      rejectionReason?: string;
      notes?: string;
    }
  ) {
    return this.request<{ success: boolean; data: any }>(`/admin/social-media/submissions/${id}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  public async listSocialMediaAuditLogs() {
    return this.request<{ success: boolean; data: { logs: any[] } }>('/admin/social-media/audit-logs');
  }
  public async fetchAuthorizedBlobUrl(rawUrl: string): Promise<string> {
    const resolved = resolveMediaUrl(rawUrl);
    if (!resolved) throw new Error('Empty media URL');
    const token = this.accessToken || localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    const res = await fetch(resolved, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      throw new Error(`Unable to load authorized asset (${res.status})`);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  }

  // --- Offer18 Affiliate & S2S Management ---
  public async getOffer18Settings() {
    return this.request<{ success: boolean; data: any }>('/admin/offer18/settings');
  }
  public async updateOffer18Settings(payload: any) {
    return this.request<{ success: boolean; data: any }>('/admin/offer18/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }
  public async getOffer18ConnectionStatus() {
    return this.request<{ success: boolean; data: any }>('/admin/offer18/status');
  }
  public async listImportedOffer18Offers() {
    return this.request<{ success: boolean; data: { offers: any[] } }>('/admin/offer18/imported');
  }
  public async updateImportedOffer18Offer(id: string, payload: any) {
    return this.request<{ success: boolean; data: any }>(`/admin/offer18/offers/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }
  public async getOffer18ConversionsAndReport(status = '') {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request<{ success: boolean; data: { conversions: any[]; reconciliation: any } }>(
      `/admin/offer18/conversions${qs}`
    );
  }

  // --- Scoped Admin & Sub-Admin Management (Super Admin only) ---
  public async listSubAdmins() {
    return this.request<{
      success: boolean;
      data: { subAdmins: any[]; availablePermissions: string[] };
    }>('/admin/accounts');
  }
  public async createOrUpdateSubAdmin(payload: {
    mobile: string;
    name: string;
    email?: string;
    role?: 'ADMIN' | 'SUB_ADMIN';
    fullAccess?: boolean;
    password?: string;
    permissions: string[];
  }) {
    return this.request<{ success: boolean; data: { subAdmin: any } }>('/admin/accounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  public async updateSubAdminPermissions(
    id: string,
    permissions?: string[],
    isActive?: boolean,
    extras?: { role?: 'ADMIN' | 'SUB_ADMIN'; fullAccess?: boolean; newPassword?: string }
  ) {
    return this.request<{ success: boolean; data: { subAdmin: any } }>(
      `/admin/accounts/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          ...(permissions !== undefined ? { permissions } : {}),
          ...(isActive !== undefined ? { isActive } : {}),
          ...(extras || {}),
        }),
      }
    );
  }

  // --- ADPAYON Academy ---
  public async listAcademyCourses() {
    return this.request<{ success: boolean; data: { courses: any[] } }>('/admin/academy/courses');
  }
  public async createAcademyCourse(payload: any) {
    return this.request<{ success: boolean; data: { course: any } }>('/admin/academy/courses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  public async updateAcademyCourse(id: string, payload: any) {
    return this.request<{ success: boolean; data: { course: any } }>(`/admin/academy/courses/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  // --- Marketing Materials ---
  public async listMarketingMaterials() {
    return this.request<{ success: boolean; data: { materials: any[] } }>('/admin/marketing-materials');
  }
  public async createMarketingMaterial(payload: any) {
    return this.request<{ success: boolean; data: { material: any } }>('/admin/marketing-materials', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  public async updateMarketingMaterial(id: string, payload: any) {
    return this.request<{ success: boolean; data: { material: any } }>(`/admin/marketing-materials/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  // --- Help & Support Tickets + Financial Catalogue Preview ---
  public async listSupportTickets(status = '') {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request<{ success: boolean; data: { tickets: any[] } }>(`/admin/support/tickets${qs}`);
  }
  public async replySupportTicket(id: string, payload: { status: string; adminReply?: string }) {
    return this.request<{ success: boolean; data: { ticket: any } }>(`/admin/support/tickets/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }
  public async listFinancialProducts() {
    return this.request<{ success: boolean; data: { products: any[] } }>('/admin/financial-catalogue/products');
  }
  public async createFinancialProduct(payload: any) {
    return this.request<{ success: boolean; data: { product: any } }>('/admin/financial-catalogue/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  public async updateFinancialProduct(id: string, payload: any) {
    return this.request<{ success: boolean; data: { product: any } }>(
      `/admin/financial-catalogue/products/${id}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    );
  }
  public async listFinancialLeads(status = '') {
    const qs = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request<{ success: boolean; data: { leads: any[] } }>(`/admin/financial-catalogue/leads${qs}`);
  }
  public async updateFinancialLeadStatus(id: string, payload: { status: string; adminNotes?: string }) {
    return this.request<{ success: boolean; data: { lead: any } }>(
      `/admin/financial-catalogue/leads/${id}`,
      { method: 'PUT', body: JSON.stringify(payload) }
    );
  }

  // --- App Config & Feature Flags ---
  public async getAdminConfig() {
    return this.request<{ success: boolean; data: any }>('/admin/config');
  }
  public async updateAdminConfigFeatureFlags(featureFlags: Record<string, boolean>) {
    return this.request<{ success: boolean; data: any }>('/admin/config', {
      method: 'PUT',
      body: JSON.stringify({ featureFlags }),
    });
  }
  public async updateAdminAboutUs(aboutUs: any) {
    return this.request<{ success: boolean; data: any }>('/admin/config', {
      method: 'PUT',
      body: JSON.stringify({ aboutUs }),
    });
  }
}

export const api = new ApiClient();
