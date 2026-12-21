import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Calendar, Clock, ExternalLink, Video } from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { THEME } from '../../constants/theme';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { appAlert } from '../../utils/feedback';
import { CustomerMeetingItem, getCustomerMeetingsApi } from '../../services/api/meetings.api';

export const LiveMeetingsScreen: React.FC = () => {
  const bottomSpacing = useScreenBottomSpacing(56);
  const [meetings, setMeetings] = useState<CustomerMeetingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMeetings = async () => {
    try {
      setErrorMsg(null);
      const data = await getCustomerMeetingsApi();
      setMeetings(data);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error?.message || 'Unable to load live meetings.');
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

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header
        title="Live Meetings & Training"
        subtitle="Join scheduled Google Meet & Zoom sessions"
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
        <Card variant="gold" style={styles.bannerCard}>
          <View style={styles.bannerRow}>
            <View style={styles.bannerIconBox}>
              <Video size={22} color={THEME.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.bannerTitle}>Official ADPAYON Training</Text>
              <Text style={styles.bannerDesc}>
                Attend live orientation, partner walkthroughs, and Q&A sessions directly from Admin.
              </Text>
            </View>
          </View>
        </Card>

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
        ) : meetings.length === 0 ? (
          <Card variant="default" style={styles.emptyCard}>
            <Text style={styles.emptyEmoji}>🎥</Text>
            <Text style={styles.emptyTitle}>No Meetings Scheduled</Text>
            <Text style={styles.emptyDesc}>
              Upcoming training sessions and live events will appear here when published by Admin.
            </Text>
          </Card>
        ) : (
          <View style={styles.list}>
            {meetings.map((meeting) => {
              const badge = getStatusBadgeStyle(meeting.displayStatus);
              const platformLabel = meeting.platform === 'GOOGLE_MEET' ? 'Google Meet' : 'Zoom';
              return (
                <Card key={meeting.id} variant="default" style={styles.meetingCard}>
                  <View style={styles.cardHeader}>
                    <View style={styles.platformBadge}>
                      <Text style={styles.platformText}>{platformLabel}</Text>
                    </View>
                    <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.statusText, { color: badge.text }]}>{badge.label}</Text>
                    </View>
                  </View>

                  <Text style={styles.meetingTitle}>{meeting.title}</Text>
                  {meeting.description ? (
                    <Text style={styles.meetingDesc}>{meeting.description}</Text>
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
                  </View>

                  {meeting.displayStatus === 'CANCELLED' && meeting.cancellationReason ? (
                    <Text style={styles.cancelNote}>Reason: {meeting.cancellationReason}</Text>
                  ) : null}

                  {meeting.canJoin ? (
                    <TouchableOpacity
                      activeOpacity={0.85}
                      onPress={() => handleJoinMeeting(meeting)}
                      style={styles.joinButton}
                    >
                      <Text style={styles.joinButtonText}>Join Meeting</Text>
                      <ExternalLink size={16} color="#FFFFFF" />
                    </TouchableOpacity>
                  ) : (
                    <View style={styles.disabledButton}>
                      <Text style={styles.disabledButtonText}>
                        {meeting.displayStatus === 'CANCELLED'
                          ? 'Meeting Cancelled'
                          : meeting.displayStatus === 'COMPLETED'
                          ? 'Session Completed'
                          : 'Session Expired'}
                      </Text>
                    </View>
                  )}
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  scroll: {
    padding: THEME.spacing.lg,
  },
  bannerCard: {
    padding: 14,
    marginBottom: 16,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bannerIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(124, 58, 237, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
  },
  bannerDesc: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 2,
    lineHeight: 16,
  },
  centerBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  helperText: {
    marginTop: 10,
    fontSize: 13,
    color: THEME.colors.textSecondary,
  },
  emptyCard: {
    padding: 24,
    alignItems: 'center',
  },
  emptyEmoji: {
    fontSize: 34,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
  },
  emptyDesc: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 17,
  },
  list: {
    gap: 12,
  },
  meetingCard: {
    padding: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  platformBadge: {
    backgroundColor: THEME.colors.surfaceElevated,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  platformText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
  },
  statusBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
  },
  meetingTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
    marginBottom: 4,
  },
  meetingDesc: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    lineHeight: 17,
    marginBottom: 10,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginBottom: 12,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metaText: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    fontWeight: '600',
  },
  cancelNote: {
    fontSize: 12,
    color: '#DC2626',
    marginBottom: 10,
  },
  joinButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: THEME.colors.primary,
    borderRadius: 12,
    paddingVertical: 11,
  },
  joinButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  disabledButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.colors.surfaceElevated,
    borderRadius: 12,
    paddingVertical: 10,
  },
  disabledButtonText: {
    color: THEME.colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
  },
});
