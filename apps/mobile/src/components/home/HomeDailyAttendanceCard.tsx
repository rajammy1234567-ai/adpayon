import React, { useCallback, useEffect, useState } from 'react';
import { appAlert } from '../../utils/feedback';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Calendar, Check, RefreshCw } from 'lucide-react-native';
import { AttendanceStatusResponse, DailyAttendanceDay } from '@adpayon/shared';
import { getAttendanceStatusApi, claimAttendanceApi } from '../../services/api/features.api';
import { useAuthStore } from '../../store/authStore';
import { useWalletStore } from '../../store/walletStore';

interface HomeDailyAttendanceCardProps {
  refreshSignal?: number;
}

export const HomeDailyAttendanceCard: React.FC<HomeDailyAttendanceCardProps> = ({
  refreshSignal = 0,
}) => {
  const { updateUser } = useAuthStore();
  const { fetchSummary, fetchTransactions } = useWalletStore();

  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<AttendanceStatusResponse | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await getAttendanceStatusApi();
      if (data) {
        setStatus(data);
        if (data.currentStreak !== undefined) {
          updateUser({ streakCount: data.currentStreak });
        }
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load attendance schedule.');
    } finally {
      setLoading(false);
    }
  }, [updateUser]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus, refreshSignal]);

  useFocusEffect(
    useCallback(() => {
      loadStatus();
    }, [loadStatus])
  );

  const handleClaim = async () => {
    if (!status?.canClaim || status?.claimedToday || claiming) return;

    try {
      setClaiming(true);
      const res = await claimAttendanceApi();
      const pts = res.pointsAwarded ?? status.todayPoints ?? 0;

      // Refresh attendance status, home/header balance, and wallet history immediately
      await Promise.all([loadStatus(), fetchSummary(), fetchTransactions()]);

      appAlert(
        'बधाई हो! 🎉',
        pts > 0
          ? `आपकी आज की Attendance (Day ${res.dayOfCycle}/7) दर्ज हो गई है!\n+${pts} Points आपके वॉलेट में जुड़ गए हैं।`
          : `आपकी आज की Attendance (Day ${res.dayOfCycle}/7) दर्ज हो गई है!`
      );
    } catch (err: any) {
      await Promise.all([loadStatus(), fetchSummary(), fetchTransactions()]).catch(() => {});
      appAlert('Attendance Notice', err?.message || 'Unable to claim daily attendance right now.');
    } finally {
      setClaiming(false);
    }
  };

  if (loading && !status) {
    return (
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.calIconBox}>
              <Calendar size={18} color="#D97706" />
            </View>
            <View>
              <Text style={styles.title}>Daily Attendance</Text>
              <Text style={styles.subtitle}>रोज़ आओ, streak बढ़ाओ</Text>
            </View>
          </View>
        </View>
        <View style={styles.stateBox}>
          <ActivityIndicator size="small" color="#7C3AED" />
          <Text style={styles.stateText}>Syncing attendance schedule...</Text>
        </View>
      </View>
    );
  }

  if (!status || loadError) {
    return (
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <View style={styles.calIconBox}>
              <Calendar size={18} color="#D97706" />
            </View>
            <View>
              <Text style={styles.title}>Daily Attendance</Text>
              <Text style={styles.subtitle}>रोज़ आओ, streak बढ़ाओ</Text>
            </View>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => {
              setLoading(true);
              loadStatus();
            }}
            style={styles.retryBtn}
          >
            <RefreshCw size={13} color="#7C3AED" />
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.errorText}>
          {loadError || 'Attendance schedule unavailable. Tap Retry.'}
        </Text>
      </View>
    );
  }

  const isEnabled = status.enabled !== false;
  const isClaimedToday = status.claimedToday;
  const dayOfCycle = status.dayOfCycle || 1;
  const todayPoints = status.todayPoints ?? 0;
  const cycleDays: DailyAttendanceDay[] = status.cycleDays || [];
  const nextLabel = dayOfCycle >= 7 ? 'कल नया Cycle (Day 1)' : `कल Day ${dayOfCycle + 1}`;

  return (
    <View style={styles.card}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={styles.calIconBox}>
            <Calendar size={18} color="#D97706" />
          </View>
          <View>
            <Text style={styles.title}>Daily Attendance</Text>
            <Text style={styles.subtitle}>रोज़ आओ, streak बढ़ाओ</Text>
          </View>
        </View>

        <View style={styles.dayBadge}>
          <Text style={styles.dayBadgeText}>Day {dayOfCycle}/7</Text>
        </View>
      </View>

      {/* 7 Days Strip loaded dynamically from backend */}
      <View style={styles.daysStrip}>
        {cycleDays.map((dayItem) => {
          const isDone = dayItem.isClaimed;
          const isCurrent = dayItem.isToday && !isClaimedToday;

          return (
            <View
              key={dayItem.day}
              style={[
                styles.dayCol,
                isCurrent && styles.dayColCurrent,
                isDone && styles.dayColDone,
              ]}
            >
              <Text style={[styles.dayLabel, isCurrent && styles.dayLabelCurrent]}>
                D{dayItem.day}
              </Text>
              <View
                style={[
                  styles.dayCircle,
                  isDone && styles.dayCircleDone,
                  isCurrent && styles.dayCircleCurrent,
                ]}
              >
                {isDone ? (
                  <Check size={14} color="#FFFFFF" strokeWidth={3} />
                ) : (
                  <View style={styles.coinMini}>
                    <Text style={styles.coinMiniText}>A</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.coinsText, isDone && styles.coinsTextDone]}>
                {dayItem.points}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Action / Claimed / Disabled State */}
      {!isEnabled ? (
        <View style={styles.disabledBadge}>
          <Text style={styles.disabledText}>
            Daily attendance rewards are currently paused by admin.
          </Text>
        </View>
      ) : isClaimedToday ? (
        <View style={styles.completedBadge}>
          <Check size={18} color="#059669" strokeWidth={2.6} />
          <Text style={styles.completedText}>Attendance लग गई • {nextLabel}</Text>
        </View>
      ) : (
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={handleClaim}
          disabled={claiming}
          style={styles.claimButton}
        >
          {claiming ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.claimButtonText}>
              आज की Attendance लगाएं • +{todayPoints} Points
            </Text>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginVertical: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  calIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEFCE8',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: '#211A35',
  },
  subtitle: {
    fontSize: 11,
    color: '#716A80',
    marginTop: 1,
    fontWeight: '500',
  },
  dayBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  dayBadgeText: {
    color: '#D97706',
    fontSize: 11,
    fontWeight: '800',
  },
  stateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 18,
  },
  stateText: {
    fontSize: 12,
    color: '#716A80',
    fontWeight: '600',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3EFFD',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  retryBtnText: {
    color: '#7C3AED',
    fontSize: 12,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 12,
    color: '#716A80',
    textAlign: 'center',
    paddingVertical: 8,
  },
  daysStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 8,
  },
  dayCol: {
    alignItems: 'center',
    flex: 1,
  },
  dayColCurrent: {
    transform: [{ scale: 1.05 }],
  },
  dayColDone: {
    opacity: 0.9,
  },
  dayLabel: {
    fontSize: 10,
    color: '#716A80',
    fontWeight: '600',
    marginBottom: 4,
  },
  dayLabelCurrent: {
    color: '#7C3AED',
    fontWeight: '800',
  },
  dayCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  dayCircleCurrent: {
    backgroundColor: '#F5F3FF',
    borderColor: '#7C3AED',
    borderWidth: 1.5,
  },
  dayCircleDone: {
    backgroundColor: '#10B981',
    borderColor: '#059669',
  },
  coinMini: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinMiniText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
  },
  coinsText: {
    fontSize: 11,
    color: '#716A80',
    fontWeight: '700',
    marginTop: 4,
  },
  coinsTextDone: {
    color: '#10B981',
  },
  claimButton: {
    marginTop: 12,
    height: 44,
    backgroundColor: '#7C3AED',
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  claimButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  completedBadge: {
    marginTop: 12,
    height: 44,
    backgroundColor: '#ECFDF5',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  completedText: {
    color: '#059669',
    fontSize: 13.5,
    fontWeight: '800',
  },
  disabledBadge: {
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  disabledText: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
});
