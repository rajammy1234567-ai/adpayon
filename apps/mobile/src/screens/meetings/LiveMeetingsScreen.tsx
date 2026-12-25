import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Award, Calendar, CheckCircle2, Clock, ExternalLink, KeyRound, Plus, Repeat, Users, Video } from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { THEME } from '../../constants/theme';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { appAlert } from '../../utils/feedback';
import {
  CustomerMeetingItem,
  getCustomerMeetingsDashboardApi,
  hostDownlineMeetingApi,
  MeetingsSummary,
  submitMeetingAttendanceApi,
} from '../../services/api/meetings.api';
import { useWalletStore } from '../../store/walletStore';

export const LiveMeetingsScreen: React.FC = () => {
  const bottomSpacing = useScreenBottomSpacing(56);
  const { fetchSummary } = useWalletStore();
  const [meetings, setMeetings] = useState<CustomerMeetingItem[]>([]);
  const [canHostDownline, setCanHostDownline] = useState(false);
  const [summary, setSummary] = useState<MeetingsSummary>({
    liveCount: 0,
    upcomingCount: 0,
    attendedCount: 0,
    hostedCount: 0,
    totalAttendancePoints: 0,
    badges: [],
  });
  const [tab, setTab] = useState<'UPCOMING' | 'HISTORY'>('UPCOMING');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Check-in attendance code modal
  const [checkInMeeting, setCheckInMeeting] = useState<CustomerMeetingItem | null>(null);
  const [checkInCode, setCheckInCode] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);

  // Host downline meeting modal
  const [showHostModal, setShowHostModal] = useState(false);
  const [hostTitle, setHostTitle] = useState('');
  const [hostPlatform, setHostPlatform] = useState<'GOOGLE_MEET' | 'ZOOM'>('GOOGLE_MEET');
  const [hostUrl, setHostUrl] = useState('');
  const [hostAgenda, setHostAgenda] = useState('');
  const [hostPasscode, setHostPasscode] = useState('');
  const [hostWeekly, setHostWeekly] = useState(false);
  const [hosting, setHosting] = useState(false);

  const loadMeetings = async () => {
    try {
      setErrorMsg(null);
      const data = await getCustomerMeetingsDashboardApi();
      setMeetings(data.meetings || []);
      setCanHostDownline(Boolean(data.canHostDownline));
      setSummary(data.summary);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error?.message || err?.message || 'Unable to load live meetings.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadMeetings();
    }, [])
  );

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
      appAlert('Validation', 'Title and valid Google Meet / Zoom link are required.');
      return;
    }
    setHosting(true);
    try {
      const oneHourFromNow = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      await hostDownlineMeetingApi({
        title: hostTitle.trim(),
        platform: hostPlatform,
        meetingUrl: hostUrl.trim(),
        agenda: hostAgenda.trim(),
        passcode: hostPasscode.trim(),
        scheduledAt: oneHourFromNow,
        durationMinutes: 45,
        recurrenceFrequency: hostWeekly ? 'WEEKLY' : 'NONE',
        weeklyOccurrences: hostWeekly ? 4 : 1,
      });
      setShowHostModal(false);
      setHostTitle('');
      setHostUrl('');
      setHostAgenda('');
      setHostPasscode('');
      await loadMeetings();
      appAlert('Scheduled', 'Downline team meeting scheduled and announced to your team.');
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

  const visibleMeetings = meetings.filter((m) =>
    tab === 'UPCOMING'
      ? m.displayStatus === 'LIVE' || m.displayStatus === 'UPCOMING'
      : m.displayStatus !== 'LIVE' && m.displayStatus !== 'UPCOMING'
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header
        title="Live Meetings & Training"
        subtitle="Zoom, Google Meet, downline sessions & attendance"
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
        <View style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryEyebrow}>MEETING ACTIVITY</Text>
              <Text style={styles.summaryTitle}>
                {summary.attendedCount} Attended • {summary.totalAttendancePoints} PTS
              </Text>
            </View>
            {canHostDownline && (
              <TouchableOpacity style={styles.hostBtn} onPress={() => setShowHostModal(true)}>
                <Plus size={14} color="#211A35" />
                <Text style={styles.hostBtnText}>Host Team Call</Text>
              </TouchableOpacity>
            )}
          </View>
          {summary.badges.length > 0 && (
            <View style={styles.badgesRow}>
              {summary.badges.map((b) => (
                <View key={b} style={styles.badgePill}>
                  <Award size={11} color="#211A35" />
                  <Text style={styles.badgePillText}>{b.replace(/_/g, ' ')}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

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
                ? 'Upcoming official training or downline team meetings will appear here.'
                : 'Completed or past sessions appear here for tracking.'}
            </Text>
          </Card>
        ) : (
          <View style={styles.list}>
            {visibleMeetings.map((meeting) => {
              const badge = getStatusBadgeStyle(meeting.displayStatus);
              const platformLabel = meeting.platform === 'GOOGLE_MEET' ? 'Google Meet' : 'Zoom';
              return (
                <Card key={meeting.id} variant="default" style={styles.meetingCard}>
                  <View style={styles.cardHeader}>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      <View style={styles.platformBadge}>
                        <Text style={styles.platformText}>{platformLabel}</Text>
                      </View>
                      {meeting.audienceType === 'DOWNLINE' && (
                        <View style={styles.downlineBadge}>
                          <Users size={11} color="#7C3AED" />
                          <Text style={styles.downlineText}>
                            {meeting.isHost ? 'Hosted by You' : `Team (${meeting.hostName})`}
                          </Text>
                        </View>
                      )}
                      {meeting.recurrence?.frequency === 'WEEKLY' && (
                        <View style={styles.downlineBadge}>
                          <Repeat size={11} color="#7C3AED" />
                          <Text style={styles.downlineText}>Weekly</Text>
                        </View>
                      )}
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
                            Check-In{meeting.attendanceRewardPoints ? ` (+${meeting.attendanceRewardPoints})` : ''}
                          </Text>
                        </TouchableOpacity>
                      ))}
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Attendance Code Check-In Modal */}
      <Modal visible={Boolean(checkInMeeting)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Verify Meeting Attendance</Text>
            <Text style={styles.modalSub}>{checkInMeeting?.title}</Text>
            <TextInput
              placeholder="Enter attendance code announced by host"
              autoCapitalize="characters"
              value={checkInCode}
              onChangeText={setCheckInCode}
              style={styles.input}
            />
            <View style={styles.modalBtns}>
              <Button title="Cancel" variant="outline" onPress={() => setCheckInMeeting(null)} style={{ flex: 1 }} />
              <Button
                title={checkingIn ? 'Verifying...' : 'Verify Code'}
                onPress={handleCheckIn}
                disabled={checkingIn}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Downline Host Modal */}
      <Modal visible={showHostModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Schedule Downline Team Meeting</Text>
            <TextInput placeholder="Session Title *" value={hostTitle} onChangeText={setHostTitle} style={styles.input} />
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
            <TextInput
              placeholder={hostPlatform === 'GOOGLE_MEET' ? 'https://meet.google.com/abc-defg-hij' : 'https://zoom.us/j/...'}
              value={hostUrl}
              onChangeText={setHostUrl}
              autoCapitalize="none"
              style={styles.input}
            />
            <TextInput placeholder="Agenda / Talking Points" value={hostAgenda} onChangeText={setHostAgenda} style={styles.input} />
            <TextInput placeholder="Meeting Passcode (optional)" value={hostPasscode} onChangeText={setHostPasscode} style={styles.input} />
            <TouchableOpacity style={styles.weeklyRow} onPress={() => setHostWeekly(!hostWeekly)}>
              <View style={[styles.checkbox, hostWeekly && styles.checkboxOn]}>
                {hostWeekly ? <Text style={{ color: '#FFF', fontSize: 11 }}>✓</Text> : null}
              </View>
              <Text style={styles.weeklyTxt}>Repeat weekly for next 4 weeks</Text>
            </TouchableOpacity>
            <View style={styles.modalBtns}>
              <Button title="Cancel" variant="outline" onPress={() => setShowHostModal(false)} style={{ flex: 1 }} />
              <Button
                title={hosting ? 'Scheduling...' : 'Schedule & Notify'}
                onPress={handleCreateDownlineMeeting}
                disabled={hosting}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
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
  summaryTitle: { fontSize: 16.5, color: '#FFFFFF', fontWeight: '900', marginTop: 2 },
  hostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FACC15',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  hostBtnText: { color: '#211A35', fontWeight: '800', fontSize: 12 },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badgePill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FACC15', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  badgePillText: { color: '#211A35', fontSize: 10, fontWeight: '800' },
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
  centerBox: { paddingVertical: 40, alignItems: 'center' },
  helperText: { marginTop: 10, fontSize: 13, color: THEME.colors.textSecondary },
  emptyCard: { padding: 24, alignItems: 'center', gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '800', color: THEME.colors.textPrimary },
  emptyDesc: { fontSize: 12, color: THEME.colors.textSecondary, textAlign: 'center', lineHeight: 17 },
  list: { gap: 12 },
  meetingCard: { padding: 14 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8, gap: 8 },
  platformBadge: { backgroundColor: THEME.colors.surfaceElevated, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  platformText: { fontSize: 11, fontWeight: '700', color: THEME.colors.textPrimary },
  downlineBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F3E8FF', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  downlineText: { fontSize: 10.5, fontWeight: '700', color: '#7C3AED' },
  statusBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  statusText: { fontSize: 10, fontWeight: '800' },
  meetingTitle: { fontSize: 15, fontWeight: '800', color: THEME.colors.textPrimary, marginBottom: 4 },
  meetingDesc: { fontSize: 12, color: THEME.colors.textSecondary, lineHeight: 17, marginBottom: 8 },
  agendaBox: { backgroundColor: '#FAF5FF', borderRadius: 10, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: '#EDE9FE' },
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
  disabledButton: { alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.surfaceElevated, borderRadius: 12, paddingVertical: 10 },
  disabledButtonText: { color: THEME.colors.textMuted, fontSize: 12, fontWeight: '700' },
  codeBtn: { borderWidth: 1, borderColor: '#7C3AED', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  codeBtnText: { color: '#7C3AED', fontSize: 12, fontWeight: '800' },
  checkedInPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#D1FAE5', paddingHorizontal: 10, paddingVertical: 9, borderRadius: 12 },
  checkedInText: { color: '#065F46', fontSize: 12, fontWeight: '800' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
  modalSub: { fontSize: 12.5, color: '#64748B' },
  input: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13.5 },
  weeklyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkbox: { width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: '#7C3AED', alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: '#7C3AED' },
  weeklyTxt: { fontSize: 12.5, color: '#334155', fontWeight: '600' },
  modalBtns: { flexDirection: 'row', gap: 10 },
});
