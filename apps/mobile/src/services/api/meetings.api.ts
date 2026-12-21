import { apiClient } from './client';

export interface CustomerMeetingItem {
  id: string;
  title: string;
  description: string;
  platform: 'GOOGLE_MEET' | 'ZOOM';
  meetingUrl: string;
  scheduledAt: string;
  durationMinutes: number;
  displayStatus: 'LIVE' | 'UPCOMING' | 'EXPIRED' | 'CANCELLED' | 'COMPLETED';
  canJoin: boolean;
  cancellationReason?: string;
}

export async function getCustomerMeetingsApi(): Promise<CustomerMeetingItem[]> {
  const res = await apiClient<{
    success: boolean;
    data: { meetings: CustomerMeetingItem[] };
  }>('/meetings');
  return res.data?.meetings || [];
}
