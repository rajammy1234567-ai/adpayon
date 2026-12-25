import { apiClient, getAccessToken } from './client';
import { API_BASE_URL } from './config';

export function resolveMobileMediaUrl(rawUrl?: string): string {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  const origin = API_BASE_URL.replace(/\/api\/?$/, '');
  if (/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?(\/|$)/i.test(url)) {
    return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:\d+)?/i, origin);
  }
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) return url;
  return `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
}

export async function uploadProofImageApi(asset: {
  uri: string;
  name?: string;
  type?: string;
}): Promise<{ fileId: string; url: string }> {
  const formData = new FormData();
  formData.append('proof', {
    uri: asset.uri,
    name: asset.name || `proof-${Date.now()}.jpg`,
    type: asset.type || 'image/jpeg',
  } as any);

  const token = getAccessToken();
  const res = await fetch(`${API_BASE_URL}/uploads/proof`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  const json = await res.json();
  if (!res.ok || !json?.success) {
    throw new Error(json?.error?.message || 'Failed to upload proof screenshot.');
  }
  return json.data;
}

// --- Social Media Department ---
export async function getSocialMediaDashboardApi() {
  const res = await apiClient<{ success: boolean; data: any }>('/social-media/dashboard');
  return res.data;
}

export async function updateSocialHandlesApi(handles: Record<string, string>) {
  const res = await apiClient<{ success: boolean; data: any }>('/social-media/handles', {
    method: 'PUT',
    body: JSON.stringify(handles),
  });
  return res.data;
}

export async function submitSocialMediaProofApi(payload: {
  taskId: string;
  socialHandle?: string;
  proofUrl?: string;
  proofImageUrl?: string;
  notes?: string;
}) {
  const res = await apiClient<{ success: boolean; data: any; message?: string }>('/social-media/submissions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res;
}

export async function resubmitSocialMediaProofApi(
  submissionId: string,
  payload: {
    socialHandle?: string;
    proofUrl?: string;
    proofImageUrl?: string;
    notes?: string;
  }
) {
  const res = await apiClient<{ success: boolean; data: any; message?: string }>(
    `/social-media/submissions/${encodeURIComponent(submissionId)}/resubmit`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    }
  );
  return res;
}

// --- Customer Business Promotion ---
export async function getMyBusinessPromotionApi() {
  const res = await apiClient<{ success: boolean; data: any }>('/business-promotion/me');
  return res.data;
}

export async function enrollBusinessPromotionApi(payload: {
  businessName: string;
  contactPerson: string;
  website?: string;
  businessRegNumber?: string;
}) {
  const res = await apiClient<{ success: boolean; data: any; message?: string }>('/business-promotion/enroll', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res;
}

export async function createBusinessCampaignApi(payload: {
  name: string;
  description?: string;
  advertiserBudgetPaise: number;
  reserveBudgetNow?: boolean;
}) {
  const res = await apiClient<{ success: boolean; data: any }>('/business-promotion/campaigns', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function createBusinessTaskApi(payload: {
  campaignId: string;
  title: string;
  description: string;
  rewardPoints?: number;
  instructions?: string;
  externalActionUrl?: string;
}) {
  const res = await apiClient<{ success: boolean; data: any; message?: string }>('/business-promotion/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res;
}

export async function manageBusinessCampaignBudgetApi(
  campaignId: string,
  payload: { action: 'RESERVE' | 'RELEASE'; amountPaise: number }
) {
  const res = await apiClient<{ success: boolean; data: any }>(
    `/business-promotion/campaigns/${campaignId}/budget`,
    { method: 'POST', body: JSON.stringify(payload) }
  );
  return res.data;
}

// --- ADPAYON Academy ---
export async function listAcademyCoursesApi() {
  const res = await apiClient<{ success: boolean; data: any }>('/academy/courses');
  return res.data;
}

export async function getAcademyCourseDetailApi(courseId: string) {
  const res = await apiClient<{ success: boolean; data: any }>(`/academy/courses/${courseId}`);
  return res.data;
}

export async function completeAcademyLessonApi(courseId: string, lessonId: string) {
  const res = await apiClient<{ success: boolean; data: any }>(
    `/academy/courses/${courseId}/lessons/${encodeURIComponent(lessonId)}/complete`,
    { method: 'POST' }
  );
  return res.data;
}

export async function submitAcademyQuizApi(courseId: string, answers: Record<string, number>) {
  const res = await apiClient<{ success: boolean; data: any }>(`/academy/courses/${courseId}/quiz/submit`, {
    method: 'POST',
    body: JSON.stringify({ answers }),
  });
  return res.data;
}

// --- Marketing Materials ---
export async function listMarketingMaterialsApi(category?: string) {
  const qs = category && category !== 'ALL' ? `?category=${encodeURIComponent(category)}` : '';
  const res = await apiClient<{ success: boolean; data: any }>(`/marketing-materials${qs}`);
  return res.data;
}

export async function trackMarketingMaterialApi(id: string, action: 'DOWNLOAD' | 'SHARE') {
  const res = await apiClient<{ success: boolean; data: any }>(`/marketing-materials/${id}/track`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
  return res.data;
}

// --- Support Tickets & Financial Catalogue Preview ---
export async function listMySupportTicketsApi() {
  const res = await apiClient<{ success: boolean; data: { tickets: any[] } }>('/support/tickets');
  return res.data?.tickets || [];
}

export async function createSupportTicketApi(payload: {
  category: string;
  subject: string;
  message: string;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH';
}) {
  const res = await apiClient<{ success: boolean; data: { ticket: any }; message?: string }>('/support/tickets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res;
}

export async function listFinancialCataloguePreviewApi() {
  const res = await apiClient<{ success: boolean; data: any }>('/financial-catalogue/products');
  return res.data;
}

export async function submitFinancialLeadPreviewApi(payload: {
  productId: string;
  applicantName: string;
  applicantMobile: string;
  applicantCity?: string;
  monthlyIncomeBand?: string;
  notes?: string;
  consentAccepted: boolean;
}) {
  const res = await apiClient<{ success: boolean; data: any; message?: string }>('/financial-catalogue/leads', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res;
}
