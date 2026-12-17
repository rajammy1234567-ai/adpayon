import { apiClient } from './client';

export interface NotificationDeepLinkPayload {
  screen: string;
  params?: Record<string, string>;
}

export interface MobileNotificationItem {
  id: string;
  title: string;
  body: string;
  type: string;
  deepLink: NotificationDeepLinkPayload;
  readAt: string | null;
  isRead: boolean;
  pushStatus: string;
  createdAt: string;
}

export interface NotificationListResponse {
  items: MobileNotificationItem[];
  unreadCount: number;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: { message?: string };
}

export async function fetchNotificationsApi(params?: {
  page?: number;
  limit?: number;
  unreadOnly?: boolean;
}): Promise<NotificationListResponse> {
  const qs = new URLSearchParams();
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  if (params?.unreadOnly) qs.set('unreadOnly', 'true');
  const query = qs.toString();
  const res = await apiClient<ApiEnvelope<NotificationListResponse>>(
    `/notifications${query ? `?${query}` : ''}`
  );
  if (!res.success || !res.data) {
    throw new Error(res.error?.message || 'Unable to load notifications');
  }
  return res.data;
}

export async function fetchUnreadCountApi(): Promise<number> {
  const res = await apiClient<ApiEnvelope<{ unreadCount: number }>>('/notifications/unread-count');
  if (!res.success || !res.data) {
    return 0;
  }
  return Number(res.data.unreadCount || 0);
}

export async function markNotificationReadApi(id: string): Promise<{ unreadCount: number }> {
  const res = await apiClient<ApiEnvelope<{ unreadCount: number }>>(`/notifications/${id}/read`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.success || !res.data) {
    throw new Error(res.error?.message || 'Unable to mark notification as read');
  }
  return res.data;
}

export async function markAllNotificationsReadApi(): Promise<{ unreadCount: number }> {
  const res = await apiClient<ApiEnvelope<{ unreadCount: number }>>('/notifications/read-all', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.success || !res.data) {
    throw new Error(res.error?.message || 'Unable to mark all notifications as read');
  }
  return res.data;
}

export async function registerDevicePushTokenApi(payload: {
  token: string;
  platform: 'android' | 'ios';
  appVersion?: string;
  deviceLabel?: string;
  pushEnabled?: boolean;
}): Promise<void> {
  await apiClient<ApiEnvelope<any>>('/notifications/devices', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deactivateDevicePushTokenApi(token: string): Promise<void> {
  await apiClient<ApiEnvelope<any>>('/notifications/devices', {
    method: 'DELETE',
    body: JSON.stringify({ token }),
  });
}
