import { apiClient } from './client';

export interface CustomerMeetingItem {
  id: string;
  title: string;
  description: string;
  agenda?: string;
  passcode?: string;
  platform: 'GOOGLE_MEET' | 'ZOOM';
  meetingUrl: string;
  scheduledAt: string;
  durationMinutes: number;
  audienceType?: 'ALL_USERS' | 'SELECTED_USERS' | 'DOWNLINE';
  hostName?: string;
  isHost?: boolean;
  recurrence?: {
    frequency: 'NONE' | 'WEEKLY';
    occurrenceNumber?: number;
    totalOccurrences?: number;
  };
  hasAttendanceCode?: boolean;
  attendanceRewardPoints?: number;
  checkedIn?: boolean;
  rewardPointsGranted?: number;
  displayStatus: 'LIVE' | 'UPCOMING' | 'EXPIRED' | 'CANCELLED' | 'COMPLETED';
  canJoin: boolean;
  cancellationReason?: string;
}

export interface MeetingsSummary {
  liveCount: number;
  upcomingCount: number;
  attendedCount: number;
  hostedCount: number;
  totalAttendancePoints: number;
  badges: string[];
}

export interface MeetingsDashboardData {
  meetings: CustomerMeetingItem[];
  canHostDownline: boolean;
  summary: MeetingsSummary;
}

export async function getCustomerMeetingsDashboardApi(): Promise<MeetingsDashboardData> {
  const res = await apiClient<{
    success: boolean;
    data: MeetingsDashboardData;
  }>('/meetings');
  return (
    res.data || {
      meetings: [],
      canHostDownline: false,
      summary: {
        liveCount: 0,
        upcomingCount: 0,
        attendedCount: 0,
        hostedCount: 0,
        totalAttendancePoints: 0,
        badges: [],
      },
    }
  );
}

export async function getCustomerMeetingsApi(): Promise<CustomerMeetingItem[]> {
  const data = await getCustomerMeetingsDashboardApi();
  return data.meetings || [];
}

export async function hostDownlineMeetingApi(payload: {
  title: string;
  description?: string;
  agenda?: string;
  passcode?: string;
  platform: 'GOOGLE_MEET' | 'ZOOM';
  meetingUrl: string;
  scheduledAt: string;
  durationMinutes?: number;
  attendanceCode?: string;
  recurrenceFrequency?: 'NONE' | 'WEEKLY';
  weeklyOccurrences?: number;
}) {
  const res = await apiClient<{ success: boolean; data: any }>('/meetings/downline', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function submitMeetingAttendanceApi(meetingId: string, code: string) {
  const res = await apiClient<{
    success: boolean;
    data: { meetingId: string; checkedIn: boolean; rewardPointsGranted: number };
  }>(`/meetings/${meetingId}/attendance`, {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
  return res.data;
}
