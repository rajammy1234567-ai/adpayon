import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Lock,
  Plus,
  Repeat,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { THEME } from '../../constants/theme';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';
import { appAlert } from '../../utils/feedback';
import { getPublicAppConfigApi } from '../../services/api/features.api';
import {
  CustomerMeetingItem,
  getCustomerMeetingsDashboardApi,
  hostDownlineMeetingApi,
  MeetingsSummary,
  submitMeetingAttendanceApi,
} from '../../services/api/meetings.api';
import { useWalletStore } from '../../store/walletStore';

const TOP_ATTENDER_TARGET = 5;
const LEADERSHIP_TARGET = 10;

const MEETING_BADGE_LABELS: Record<string, string> = {
  FIRST_SESSION: 'First Session',
  MEETING_REGULAR_5: 'Top Attender',
  TOP_ATTENDER: 'Top Attender',
  LEADERSHIP_SCHOLAR_10: 'Leadership Scholar',
  DOWNLINE_HOST: 'Team Host',
};

function getDefaultScheduleStrings() {
  const dt = new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    dateStr: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`,
    timeStr: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
  };
}

export const LiveMeetingsScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const bottomSpacing = useScreenBottomSpacing(56);
  const { fetchSummary } = useWalletStore();

  const [meetings, setMeetings] = useState<CustomerMeetingItem[]>([]);
  const [canHostDownline, setCanHostDownline] = useState(false);
  const [downlineHostAdminEnabled, setDownlineHostAdminEnabled] = useState(true);
  const [summary, setSummary] = useState<MeetingsSummary>({
    liveCount: 0,
    upcomingCount: 0,
    attendedCount: 0,
    hostedCount: 0,
    totalAttendancePoints: 0,
    badges: [],
  });
  const [tab, setTab] = useState<'UPCOMING' | 'HISTORY'>('UPCOMING');
  const [audienceFilter, setAudienceFilter] = useState<'ALL' | 'OFFICIAL' | 'TEAM'>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Check-in attendance code modal
  const [checkInMeeting, setCheckInMeeting] = useState<CustomerMeetingItem | null>(null);
  const [checkInCode, setCheckInCode] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);

  // Host downline meeting modal
  const defaults = getDefaultScheduleStrings();
  const [showHostModal, setShowHostModal] = useState(false);
  const [hostTitle, setHostTitle] = useState('');
  const [hostPlatform, setHostPlatform] = useState<'GOOGLE_MEET' | 'ZOOM'>('GOOGLE_MEET');
  const [hostUrl, setHostUrl] = useState('');
  const [hostAgenda, setHostAgenda] = useState('');
  const [hostPasscode, setHostPasscode] = useState('');
  const [hostDate, setHostDate] = useState(defaults.dateStr);
  const [hostTime, setHostTime] = useState(defaults.timeStr);
  const [hostDuration, setHostDuration] = useState('45');
  const [hostWeekly, setHostWeekly] = useState(false);
  const [hostWeeklyCount, setHostWeeklyCount] = useState('4');
  const [hostAttendanceCode, setHostAttendanceCode] = useState('');
  const [hosting, setHosting] = useState(false);

  const loadMeetings = useCallback(async () => {
    try {
      setErrorMsg(null);
      const [data, cfg] = await Promise.all([
        getCustomerMeetingsDashboardApi(),
        getPublicAppConfigApi().catch(() => null),
      ]);
      setMeetings(data.meetings || []);
      setCanHostDownline(Boolean(data.canHostDownline));
      setSummary(data.summary);
      if (cfg?.featureFlags && typeof cfg.featureFlags.liveMeetingsDownlineHostEnabled === 'boolean') {
        setDownlineHostAdminEnabled(cfg.featureFlags.liveMeetingsDownlineHostEnabled);
      } else {
        setDownlineHostAdminEnabled(true);
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error?.message || err?.message || 'Unable to load live meetings.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadMeetings();
    }, [loadMeetings])
  );

  const attendanceProgress = useMemo(() => {
    const attended = Number(summary.attendedCount || 0);
    const hasTopAttender =
      attended >= TOP_ATTENDER_TARGET ||
      summary.badges.includes('MEETING_REGULAR_5') ||
      summary.badges.includes('TOP_ATTENDER');
    const target = hasTopAttender ? LEADERSHIP_TARGET : TOP_ATTENDER_TARGET;
    const ratio = Math.min(1, Math.max(0, attended / target));
    return { attended, hasTopAttender, target, ratio };
  }, [summary]);

  const openCreateTeamModal = () => {
    const next = getDefaultScheduleStrings();
    setHostDate(next.dateStr);
    setHostTime(next.timeStr);
    setHostDuration('45');
    setHostWeekly(false);
    setHostWeeklyCount('4');
    setHostAttendanceCode('');
    setShowHostModal(true);
  };

  const handleJoinMeeting = async (meeting: CustomerMeetingItem) => {
    if (!meeting.canJoin || !meeting.meetingUrl) {
      appAlert('Unavailable', 'This meeting is no longer active.');
      return;
    }
    try {
      const supported = await Linking.canOpenURL(meeting.meetingUrl);
      if (!supported) {
        appAlert('Cannot Open Link', 'No app is available to open this meeting link.');
        return;
      }
      await Linking.openURL(meeting.meetingUrl);
    } catch {
      appAlert('Link Error', 'Unable to open the meeting link right now.');
    }
  };

  const handleCheckIn = async () => {
    if (!checkInMeeting || !checkInCode.trim()) return;
    setCheckingIn(true);
    try {
      const res = await submitMeetingAttendanceApi(checkInMeeting.id, checkInCode.trim().toUpperCase());
      setCheckInMeeting(null);
      setCheckInCode('');
      await loadMeetings();
      if (res.rewardPointsGranted > 0) {
        fetchSummary().catch(() => {});
      }
      appAlert(
        'Attendance Verified',
        res.rewardPointsGranted > 0
          ? `Checked in successfully! +${res.rewardPointsGranted} PTS credited to your wallet.`
          : 'Attendance verified and recorded.'
      );
    } catch (err: any) {
      appAlert('Check-In Failed', err?.message || 'Invalid or expired attendance code.');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleCreateDownlineMeeting = async () => {
    if (!hostTitle.trim() || !hostUrl.trim()) {
      appAlert('Validation', 'Title and valid manual Google Meet / Zoom link are required.');
      return;
    }
    if (!/^https:\/\/(meet\.google\.com|([a-z0-9-]+\.)?zoom\.us)\//i.test(hostUrl.trim())) {
      appAlert(
        'Manual Meeting Link Required',
        'Enter an authorized HTTPS Google Meet (meet.google.com) or Zoom (zoom.us) URL.'
      );
      return;
    }

    const parsedDate = new Date(`${hostDate.trim()}T${hostTime.trim()}:00`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now() - 60_000) {
      appAlert('Invalid Date/Time', 'Enter a valid upcoming date (YYYY-MM-DD) and time (HH:MM).');
      return;
    }

    const durationMinutes = Number.parseInt(hostDuration.trim(), 10);
    if (!Number.isFinite(durationMinutes) || durationMinutes < 10 || durationMinutes > 240) {
      appAlert('Invalid Duration', 'Duration must be between 10 and 240 minutes.');
      return;
    }

    const weeklyOccurrences = hostWeekly
      ? Math.min(12, Math.max(2, Number.parseInt(hostWeeklyCount.trim(), 10) || 4))
      : 1;

    setHosting(true);
    try {
      await hostDownlineMeetingApi({
        title: hostTitle.trim(),
        platform: hostPlatform,
        meetingUrl: hostUrl.trim(),
        agenda: hostAgenda.trim(),
        passcode: hostPasscode.trim(),
        scheduledAt: parsedDate.toISOString(),
        durationMinutes,
        recurrenceFrequency: hostWeekly ? 'WEEKLY' : 'NONE',
        weeklyOccurrences,
        ...(hostAttendanceCode.trim()
          ? { attendanceCode: hostAttendanceCode.trim().toUpperCase() }
          : {}),
      });
      setShowHostModal(false);
      setHostTitle('');
      setHostUrl('');
      setHostAgenda('');
      setHostPasscode('');
      setHostAttendanceCode('');
      await loadMeetings();
      appAlert('Scheduled', 'Team meeting scheduled for your downline team only.');
    } catch (err: any) {
      appAlert('Failed', err?.message || 'Could not schedule team meeting.');
    } finally {
      setHosting(false);
    }
  };

  const getStatusBadgeStyle = (status: CustomerMeetingItem['displayStatus']) => {
    switch (status) {
      case 'LIVE':
        return { bg: 'rgba(16, 185, 129, 0.14)', text: '#059669', label: 'LIVE NOW' };
      case 'UPCOMING':
        return { bg: 'rgba(99, 102, 241, 0.14)', text: '#4F46E5', label: 'UPCOMING' };
      case 'CANCELLED':
        return { bg: 'rgba(220, 38, 38, 0.12)', text: '#DC2626', label: 'CANCELLED' };
      case 'COMPLETED':
        return { bg: 'rgba(100, 116, 139, 0.14)', text: '#475569', label: 'COMPLETED' };
      default:
        return { bg: 'rgba(217, 119, 6, 0.14)', text: '#B45309', label: 'EXPIRED' };
    }
  };

  const visibleMeetings = meetings.filter((m) => {
    const matchesTimeTab =
      tab === 'UPCOMING'
        ? m.displayStatus === 'LIVE' || m.displayStatus === 'UPCOMING'
        : m.displayStatus !== 'LIVE' && m.displayStatus !== 'UPCOMING';
    if (!matchesTimeTab) return false;
    if (audienceFilter === 'OFFICIAL') return m.audienceType !== 'DOWNLINE';
    if (audienceFilter === 'TEAM') return m.audienceType === 'DOWNLINE';
    return true;
  });

  const ineligibilityReason = !downlineHostAdminEnabled
    ? 'Team meeting hosting is currently paused by Administrator settings.'
    : 'Eligibility Requirement: You need at least 1 active member in your referral downline team to host a downline team meeting (Admin-controlled).';

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.container}>
      <Header
        title="Live Meetings & Training"
        subtitle="Official sessions, team calls & attendance rewards"
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpacing }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadMeetings();
            }}
            tintColor={THEME.colors.primary}
          />
        }
      >
        {/* Summary + Top Attender & Attendance Progress */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryEyebrow}>MEETING ACTIVITY & BADGES</Text>
              <Text style={styles.summaryTitle}>
                {summary.attendedCount} Attended • {summary.hostedCount} Hosted •{' '}
                {summary.totalAttendancePoints} PTS
              </Text>
            </View>
            <View
              style={[
                styles.topAttenderChip,
                attendanceProgress.hasTopAttender && styles.topAttenderUnlocked,
              ]}
            >
              <Award
                size={13}
                color={attendanceProgress.hasTopAttender ? '#211A35' : '#FACC15'}
              />
              <Text
                style={[
                  styles.topAttenderTxt,
                  attendanceProgress.hasTopAttender && { color: '#211A35' },
                ]}
              >
                {attendanceProgress.hasTopAttender
                  ? 'Top Attender ✓'
                  : `Top Attender (${attendanceProgress.attended}/${TOP_ATTENDER_TARGET})`}
              </Text>
            </View>
          </View>

          <View style={styles.progressBox}>
            <View style={styles.progressHeader}>
              <Text style={styles.progressLabel}>
                {attendanceProgress.hasTopAttender
                  ? 'Attendance Progress (Next: Leadership Scholar)'
                  : 'Attendance Progress toward Top Attender Badge'}
              </Text>
              <Text style={styles.progressNum}>
                {attendanceProgress.attended}/{attendanceProgress.target}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.round(attendanceProgress.ratio * 100)}%` },
                ]}
              />
            </View>
          </View>

          {summary.badges.length > 0 ? (
            <View style={styles.badgesRow}>
              {summary.badges.map((b) => (
                <View key={b} style={styles.badgePill}>
                  <Award size={11} color="#211A35" />
                  <Text style={styles.badgePillText}>
                    {MEETING_BADGE_LABELS[b] || b.replace(/_/g, ' ')}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {/* Prominent Create Team Meeting Card (Always Visible) */}
        <View style={canHostDownline ? styles.createTeamCard : styles.createTeamLockedCard}>
          <View style={styles.createTeamHeader}>
            <View style={styles.createTeamIcon}>
              {canHostDownline ? (
                <Users size={20} color="#5B21B6" />
              ) : (
                <Lock size={19} color="#92400E" />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.createTeamTitle}>Create Team Meeting</Text>
              <Text style={styles.createTeamSub}>
                {canHostDownline
                  ? 'Schedule a Zoom or Google Meet session visible only to your own downline team.'
                  : ineligibilityReason}
              </Text>
            </View>
          </View>

          {canHostDownline ? (
            <TouchableOpacity style={styles.createTeamBtn} onPress={openCreateTeamModal}>
              <Plus size={16} color="#211A35" />
              <Text style={styles.createTeamBtnTxt}>Create Team Meeting</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.lockedFooterRow}>
              <View style={styles.lockedPill}>
                <Text style={styles.lockedPillTxt}>Ineligible — Downline Required</Text>
              </View>
              {downlineHostAdminEnabled ? (
                <TouchableOpacity
                  style={styles.growTeamBtn}
                  onPress={() => navigation.navigate('ReferralInvite')}
                >
                  <Text style={styles.growTeamBtnTxt}>Invite Downline</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>

        {/* Upcoming / History Tabs */}
        <View style={styles.tabsRow}>
          <TouchableOpacity
            style={[styles.tabBtn, tab === 'UPCOMING' && styles.tabBtnActive]}
            onPress={() => setTab('UPCOMING')}
          >
            <Text style={[styles.tabTxt, tab === 'UPCOMING' && styles.tabTxtActive]}>
              Upcoming &amp; Live ({summary.liveCount + summary.upcomingCount})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, tab === 'HISTORY' && styles.tabBtnActive]}
            onPress={() => setTab('HISTORY')}
          >
            <Text style={[styles.tabTxt, tab === 'HISTORY' && styles.tabTxtActive]}>
              History ({Math.max(0, meetings.length - summary.liveCount - summary.upcomingCount)})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Official vs Team Filter Chips */}
        <View style={styles.filterRow}>
          {(
            [
              { key: 'ALL', label: 'All Meetings' },
              { key: 'OFFICIAL', label: 'Official ADPAYON' },
              { key: 'TEAM', label: 'Team Meetings' },
            ] as const
          ).map((f) => {
            const active = audienceFilter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setAudienceFilter(f.key)}
              >
                <Text style={[styles.filterChipTxt, active && styles.filterChipTxtActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={THEME.colors.primary} />
            <Text style={styles.helperText}>Loading scheduled meetings...</Text>
          </View>
        ) : errorMsg ? (
          <Card variant="default" style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Could Not Load Meetings</Text>
            <Text style={styles.emptyDesc}>{errorMsg}</Text>
            <Button
              title="Retry"
              onPress={() => {
                setLoading(true);
                loadMeetings();
              }}
              variant="primary"
              size="sm"
              style={{ marginTop: 12 }}
            />
          </Card>
        ) : visibleMeetings.length === 0 ? (
          <Card variant="default" style={styles.emptyCard}>
            <Video size={32} color="#94A3B8" />
            <Text style={styles.emptyTitle}>
              {tab === 'UPCOMING' ? 'No Upcoming Meetings' : 'No Past Meeting History'}
            </Text>
            <Text style={styles.emptyDesc}>
              {tab === 'UPCOMING'
                ? 'Upcoming Official ADPAYON trainings or downline team meetings will appear here.'
                : 'Completed or past sessions appear here for tracking.'}
            </Text>
          </Card>
        ) : (
          <View style={styles.list}>
            {visibleMeetings.map((meeting) => {
              const badge = getStatusBadgeStyle(meeting.displayStatus);
              const platformLabel = meeting.platform === 'GOOGLE_MEET' ? 'Google Meet' : 'Zoom';
              const isTeam = meeting.audienceType === 'DOWNLINE';
              return (
                <Card key={meeting.id} variant="default" style={styles.meetingCard}>
                  <View style={styles.cardHeader}>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', flex: 1 }}>
                      <View style={styles.platformBadge}>
                        <Text style={styles.platformText}>{platformLabel}</Text>
                      </View>
                      {isTeam ? (
                        <View style={styles.downlineBadge}>
                          <Users size={11} color="#7C3AED" />
                          <Text style={styles.downlineText}>
                            {meeting.isHost
                              ? 'Your Team Meeting'
                              : `Team Meeting (${meeting.hostName || 'Leader'})`}
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.officialBadge}>
                          <ShieldCheck size={11} color="#92400E" />
                          <Text style={styles.officialBadgeText}>Official ADPAYON</Text>
                        </View>
                      )}
                      {meeting.recurrence?.frequency === 'WEEKLY' ? (
                        <View style={styles.downlineBadge}>
                          <Repeat size={11} color="#7C3AED" />
                          <Text style={styles.downlineText}>Weekly</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.statusText, { color: badge.text }]}>{badge.label}</Text>
                    </View>
                  </View>

                  <Text style={styles.meetingTitle}>{meeting.title}</Text>
                  {meeting.description ? (
                    <Text style={styles.meetingDesc}>{meeting.description}</Text>
                  ) : null}
                  {meeting.agenda ? (
                    <View style={styles.agendaBox}>
                      <Text style={styles.agendaTitle}>Agenda</Text>
                      <Text style={styles.agendaText}>{meeting.agenda}</Text>
                    </View>
                  ) : null}

                  <View style={styles.metaRow}>
                    <View style={styles.metaItem}>
                      <Calendar size={14} color={THEME.colors.textSecondary} />
                      <Text style={styles.metaText}>
                        {new Date(meeting.scheduledAt).toLocaleString()}
                      </Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Clock size={14} color={THEME.colors.textSecondary} />
                      <Text style={styles.metaText}>{meeting.durationMinutes} min</Text>
                    </View>
                    {meeting.passcode ? (
                      <View style={styles.metaItem}>
                        <KeyRound size={14} color="#7C3AED" />
                        <Text style={[styles.metaText, { color: '#5B21B6' }]}>
                          Passcode: {meeting.passcode}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {meeting.displayStatus === 'CANCELLED' && meeting.cancellationReason ? (
                    <Text style={styles.cancelNote}>Reason: {meeting.cancellationReason}</Text>
                  ) : null}

                  <View style={styles.cardActionsRow}>
                    {meeting.canJoin ? (
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => handleJoinMeeting(meeting)}
                        style={[styles.joinButton, { flex: 1 }]}
                      >
                        <Text style={styles.joinButtonText}>Join Meeting</Text>
                        <ExternalLink size={16} color="#FFFFFF" />
                      </TouchableOpacity>
                    ) : (
                      <View style={[styles.disabledButton, { flex: 1 }]}>
                        <Text style={styles.disabledButtonText}>
                          {meeting.displayStatus === 'CANCELLED'
                            ? 'Cancelled'
                            : meeting.displayStatus === 'COMPLETED'
                            ? 'Completed'
                            : 'Expired'}
                        </Text>
                      </View>
                    )}

                    {meeting.hasAttendanceCode &&
                      meeting.displayStatus !== 'CANCELLED' &&
                      (meeting.checkedIn ? (
                        <View style={styles.checkedInPill}>
                          <CheckCircle2 size={15} color="#059669" />
                          <Text style={styles.checkedInText}>Checked In</Text>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={styles.codeBtn}
                          onPress={() => {
                            setCheckInCode('');
                            setCheckInMeeting(meeting);
                          }}
                        >
                          <Text style={styles.codeBtnText}>
                            Verify Code
                            {meeting.attendanceRewardPoints
                              ? ` (+${meeting.attendanceRewardPoints})`
                              : ''}
                          </Text>
                        </TouchableOpacity>
                      ))}
                  </View>
                </Card>
              );
            })}
          </View>
        )}
        <AdaptiveBannerAd
          screenName="LiveMeetings"
          placement="liveMeetingsBanner"
          activeTimerBlocking={showHostModal || Boolean(checkInMeeting)}
        />
      </ScrollView>

      {/* Attendance Code Check-In Modal */}
      <Modal visible={Boolean(checkInMeeting)} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.modalBackdrop, { paddingBottom: Math.max(insets.bottom, 20) }]}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Verify Meeting Attendance</Text>
            <Text style={styles.modalSub}>{checkInMeeting?.title}</Text>
            <TextInput
              placeholder="Enter attendance code announced by host"
              placeholderTextColor="#94A3B8"
              autoCapitalize="characters"
              value={checkInCode}
              onChangeText={setCheckInCode}
              style={styles.input}
            />
            <View style={styles.modalBtns}>
              <Button
                title="Cancel"
                variant="outline"
                onPress={() => setCheckInMeeting(null)}
                style={{ flex: 1 }}
              />
              <Button
                title={checkingIn ? 'Verifying...' : 'Verify Code'}
                onPress={handleCheckIn}
                disabled={checkingIn}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Downline Team Meeting Modal (Manual Link Only) */}
      <Modal visible={showHostModal} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.modalBackdrop, { paddingBottom: Math.max(insets.bottom, 20) }]}
        >
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 11, paddingBottom: Platform.OS === 'android' ? 8 : 0 }}
            >
              <Text style={styles.modalTitle}>Create Team Meeting (Downline Only)</Text>
              <View style={styles.disclosureBox}>
                <Text style={styles.disclosureTxt}>
                  Paste your manual Zoom or Google Meet link. Automatic link generation is disabled until an authorized provider is integrated.
                </Text>
              </View>

              <Text style={styles.fieldLabel}>Meeting Title *</Text>
              <TextInput
                placeholder="Weekly Team Training & Onboarding"
                placeholderTextColor="#94A3B8"
                value={hostTitle}
                onChangeText={setHostTitle}
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Platform *</Text>
              <View style={styles.tabsRow}>
                {(['GOOGLE_MEET', 'ZOOM'] as const).map((p) => (
                  <TouchableOpacity
                    key={p}
                    style={[styles.tabBtn, hostPlatform === p && styles.tabBtnActive]}
                    onPress={() => setHostPlatform(p)}
                  >
                    <Text style={[styles.tabTxt, hostPlatform === p && styles.tabTxtActive]}>
                      {p === 'GOOGLE_MEET' ? 'Google Meet' : 'Zoom'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.fieldLabel}>Manual Meeting Link *</Text>
              <TextInput
                placeholder={
                  hostPlatform === 'GOOGLE_MEET'
                    ? 'https://meet.google.com/abc-defg-hij'
                    : 'https://zoom.us/j/1234567890'
                }
                placeholderTextColor="#94A3B8"
                value={hostUrl}
                onChangeText={setHostUrl}
                autoCapitalize="none"
                keyboardType="url"
                style={styles.input}
              />

              <Text style={styles.fieldLabel}>Agenda</Text>
              <TextInput
                placeholder="Topics & talking points for your team"
                placeholderTextColor="#94A3B8"
                value={hostAgenda}
                onChangeText={setHostAgenda}
                style={styles.input}
              />

              <View style={styles.twoColRow}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.fieldLabel}>Date (YYYY-MM-DD) *</Text>
                  <TextInput
                    placeholder="2026-12-27"
                    placeholderTextColor="#94A3B8"
                    value={hostDate}
                    onChangeText={setHostDate}
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.fieldLabel}>Time (HH:MM) *</Text>
                  <TextInput
                    placeholder="19:30"
                    placeholderTextColor="#94A3B8"
                    value={hostTime}
                    onChangeText={setHostTime}
                    style={styles.input}
                  />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Duration (minutes) *</Text>
              <View style={styles.durationRow}>
                {['30', '45', '60', '90'].map((d) => (
                  <TouchableOpacity
                    key={d}
                    style={[styles.durChip, hostDuration === d && styles.durChipActive]}
                    onPress={() => setHostDuration(d)}
                  >
                    <Text style={[styles.durChipTxt, hostDuration === d && styles.durChipTxtActive]}>
                      {d}m
                    </Text>
                  </TouchableOpacity>
                ))}
                <TextInput
                  placeholder="Min"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  value={hostDuration}
                  onChangeText={setHostDuration}
                  style={[styles.input, { width: 72, paddingVertical: 6, textAlign: 'center' }]}
                />
              </View>

              <View style={styles.twoColRow}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.fieldLabel}>Passcode (Optional)</Text>
                  <TextInput
                    placeholder="Meeting passcode"
                    placeholderTextColor="#94A3B8"
                    value={hostPasscode}
                    onChangeText={setHostPasscode}
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.fieldLabel}>Attendance Code (Optional)</Text>
                  <TextInput
                    placeholder="e.g. TEAM25"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="characters"
                    value={hostAttendanceCode}
                    onChangeText={setHostAttendanceCode}
                    style={styles.input}
                  />
                </View>
              </View>

              <TouchableOpacity style={styles.weeklyRow} onPress={() => setHostWeekly(!hostWeekly)}>
                <View style={[styles.checkbox, hostWeekly && styles.checkboxOn]}>
                  {hostWeekly ? <Text style={{ color: '#FFF', fontSize: 11 }}>✓</Text> : null}
                </View>
                <Text style={styles.weeklyTxt}>Repeat weekly</Text>
              </TouchableOpacity>

              {hostWeekly ? (
                <View style={styles.durationRow}>
                  <Text style={[styles.fieldLabel, { marginRight: 4 }]}>Occurrences:</Text>
                  {['2', '4', '6', '8'].map((w) => (
                    <TouchableOpacity
                      key={w}
                      style={[styles.durChip, hostWeeklyCount === w && styles.durChipActive]}
                      onPress={() => setHostWeeklyCount(w)}
                    >
                      <Text
                        style={[styles.durChipTxt, hostWeeklyCount === w && styles.durChipTxtActive]}
                      >
                        {w} wks
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              <View style={[styles.modalBtns, { marginTop: 6 }]}>
                <Button
                  title="Cancel"
                  variant="outline"
                  onPress={() => setShowHostModal(false)}
                  style={{ flex: 1 }}
                />
                <Button
                  title={hosting ? 'Scheduling...' : 'Create & Notify Team'}
                  onPress={handleCreateDownlineMeeting}
                  disabled={hosting}
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.background },
  scroll: { padding: THEME.spacing.lg, gap: 12 },
  summaryCard: { backgroundColor: '#5B21B6', borderRadius: 18, padding: 16, gap: 10 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryEyebrow: { fontSize: 10, color: '#FACC15', fontWeight: '800', letterSpacing: 1 },
  summaryTitle: { fontSize: 14.5, color: '#FFFFFF', fontWeight: '900', marginTop: 2 },
  topAttenderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 10, 40, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.5)',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
  },
  topAttenderUnlocked: {
    backgroundColor: '#FACC15',
    borderColor: '#FACC15',
  },
  topAttenderTxt: { color: '#FEF08A', fontSize: 11, fontWeight: '800' },
  progressBox: {
    backgroundColor: 'rgba(15, 10, 40, 0.25)',
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  progressLabel: { color: '#E2E8F0', fontSize: 11, fontWeight: '700', flex: 1 },
  progressNum: { color: '#FACC15', fontSize: 11.5, fontWeight: '900' },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 999, backgroundColor: '#FACC15' },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FACC15',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  badgePillText: { color: '#211A35', fontSize: 10, fontWeight: '800' },
  createTeamCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 15,
    gap: 12,
    borderWidth: 1.5,
    borderColor: '#7C3AED',
  },
  createTeamLockedCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 18,
    padding: 15,
    gap: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  createTeamHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  createTeamIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  createTeamTitle: { fontSize: 15.5, fontWeight: '900', color: '#211A35' },
  createTeamSub: { fontSize: 12, color: '#475569', marginTop: 2, lineHeight: 17 },
  createTeamBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FACC15',
    borderRadius: 12,
    paddingVertical: 11,
  },
  createTeamBtnTxt: { color: '#211A35', fontWeight: '900', fontSize: 13.5 },
  lockedFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  lockedPill: {
    backgroundColor: '#FEF3C7',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  lockedPillTxt: { color: '#92400E', fontSize: 11.5, fontWeight: '800' },
  growTeamBtn: {
    backgroundColor: '#7C3AED',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  growTeamBtnTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  tabsRow: { flexDirection: 'row', gap: 8 },
  tabBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingVertical: 9,
    alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
  tabTxt: { color: '#475569', fontSize: 12.5, fontWeight: '700' },
  tabTxtActive: { color: '#FFFFFF' },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  filterChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipActive: { backgroundColor: '#5B21B6', borderColor: '#5B21B6' },
  filterChipTxt: { color: '#5B21B6', fontSize: 11.5, fontWeight: '700' },
  filterChipTxtActive: { color: '#FFFFFF' },
  centerBox: { paddingVertical: 40, alignItems: 'center' },
  helperText: { marginTop: 10, fontSize: 13, color: THEME.colors.textSecondary },
  emptyCard: { padding: 24, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: THEME.colors.textPrimary },
  emptyDesc: { fontSize: 12, color: THEME.colors.textSecondary, textAlign: 'center', lineHeight: 17 },
  list: { gap: 12 },
  meetingCard: { padding: 14 },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
    gap: 8,
  },
  platformBadge: {
    backgroundColor: THEME.colors.surfaceElevated,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  platformText: { fontSize: 11, fontWeight: '700', color: THEME.colors.textPrimary },
  officialBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  officialBadgeText: { fontSize: 10.5, fontWeight: '800', color: '#92400E' },
  downlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3E8FF',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  downlineText: { fontSize: 10.5, fontWeight: '700', color: '#7C3AED' },
  statusBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  statusText: { fontSize: 10, fontWeight: '800' },
  meetingTitle: { fontSize: 15, fontWeight: '800', color: THEME.colors.textPrimary, marginBottom: 4 },
  meetingDesc: { fontSize: 12, color: THEME.colors.textSecondary, lineHeight: 17, marginBottom: 8 },
  agendaBox: {
    backgroundColor: '#FAF5FF',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  agendaTitle: { fontSize: 11, fontWeight: '800', color: '#5B21B6', marginBottom: 2 },
  agendaText: { fontSize: 12, color: '#475569' },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { fontSize: 12, color: THEME.colors.textSecondary, fontWeight: '600' },
  cancelNote: { fontSize: 12, color: '#DC2626', marginBottom: 10 },
  cardActionsRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  joinButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: THEME.colors.primary,
    borderRadius: 12,
    paddingVertical: 11,
  },
  joinButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  disabledButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.colors.surfaceElevated,
    borderRadius: 12,
    paddingVertical: 10,
  },
  disabledButtonText: { color: THEME.colors.textMuted, fontSize: 12, fontWeight: '700' },
  codeBtn: {
    borderWidth: 1,
    borderColor: '#7C3AED',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  codeBtnText: { color: '#7C3AED', fontSize: 12, fontWeight: '800' },
  checkedInPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 12,
  },
  checkedInText: { color: '#065F46', fontSize: 12, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, maxHeight: '88%' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
  modalSub: { fontSize: 12.5, color: '#64748B', marginTop: 4, marginBottom: 8 },
  disclosureBox: {
    backgroundColor: '#FAF5FF',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  disclosureTxt: { fontSize: 11.5, color: '#5B21B6', fontWeight: '600', lineHeight: 16 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#334155' },
  twoColRow: { flexDirection: 'row', gap: 10 },
  durationRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  durChip: {
    borderWidth: 1,
    borderColor: '#DDD6FE',
    backgroundColor: '#F5F3FF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  durChipActive: { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
  durChipTxt: { color: '#5B21B6', fontSize: 12, fontWeight: '800' },
  durChipTxtActive: { color: '#FFFFFF' },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#0F172A',
  },
  weeklyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: '#7C3AED' },
  weeklyTxt: { fontSize: 12.5, color: '#334155', fontWeight: '600' },
  modalBtns: { flexDirection: 'row', gap: 10 },
});
