import React, { useEffect, useState } from 'react';
import { appAlert } from '../../utils/feedback';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Calendar, Check } from 'lucide-react-native';
import { AttendanceStatusResponse, DailyAttendanceDay } from '@adpayon/shared';
import { getAttendanceStatusApi, claimAttendanceApi } from '../../services/api/features.api';
import { useAuthStore } from '../../store/authStore';
import { useWalletStore } from '../../store/walletStore';

export const HomeDailyAttendanceCard: React.FC = () => {
  const { updateUser } = useAuthStore();
  const { fetchSummary, availablePoints } = useWalletStore();

  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [status, setStatus] = useState<AttendanceStatusResponse | null>(null);

  // Points per day matching the video: D1: 5, D2: 10, D3: 15, D4: 20, D5: 25, D6: 30, D7: 50
  const defaultDayCoins = [5, 10, 15, 20, 25, 30, 50];

  const loadStatus = async () => {
    try {
      const data = await getAttendanceStatusApi();
      if (data) {
        setStatus(data);
        if (data.currentStreak !== undefined) {
          updateUser({ streakCount: data.currentStreak });
        }
      }
    } catch {
      // Local fallback
      setStatus({
        currentStreak: 1,
        claimedToday: false,
        canClaim: true,
        dayOfCycle: 1,
        todayPoints: 5,
        todayUsd: 0.05,
        cycleDays: [
          { day: 1, points: 5, usdValue: 0.05, isClaimed: false, isToday: true, isLocked: false },
          { day: 2, points: 10, usdValue: 0.1, isClaimed: false, isToday: false, isLocked: true },
          { day: 3, points: 15, usdValue: 0.15, isClaimed: false, isToday: false, isLocked: true },
          { day: 4, points: 20, usdValue: 0.2, isClaimed: false, isToday: false, isLocked: true },
          { day: 5, points: 25, usdValue: 0.25, isClaimed: false, isToday: false, isLocked: true },
          { day: 6, points: 30, usdValue: 0.3, isClaimed: false, isToday: false, isLocked: true },
          { day: 7, points: 50, usdValue: 0.5, isClaimed: false, isToday: false, isLocked: true },
        ],
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const handleClaim = async () => {
    if (!status?.canClaim || status?.claimedToday || claiming) return;

    try {
      setClaiming(true);
      const res = await claimAttendanceApi();
      const pts = res.pointsAwarded || status.todayPoints || 5;
      appAlert(
        'बधाई हो! 🎉',
        `आपकी आज की Attendance दर्ज हो गई है!\n+${pts} Points आपके वॉलेट में जुड़ गए हैं।`
      );
      await Promise.all([loadStatus(), fetchSummary()]);
    } catch (err: any) {
      appAlert('Attendance Notice', err?.message || 'Unable to claim daily attendance right now.');
    } finally {
      setClaiming(false);
    }
  };

  const isClaimedToday = status?.claimedToday || false;
  const dayOfCycle = status?.dayOfCycle || 1;
  const todayCoins = status?.todayPoints ?? defaultDayCoins[dayOfCycle - 1] ?? 5;
  const nextDay = Math.min(dayOfCycle + 1, 7);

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

      {/* 7 Days Strip */}
      <View style={styles.daysStrip}>
        {defaultDayCoins.map((Points, index) => {
          const dNum = index + 1;
          const isDone = isClaimedToday ? dNum <= dayOfCycle : dNum < dayOfCycle;
          const isCurrent = dNum === dayOfCycle && !isClaimedToday;

          return (
            <View
              key={dNum}
              style={[
                styles.dayCol,
                isCurrent && styles.dayColCurrent,
                isDone && styles.dayColDone,
              ]}
            >
              <Text style={[styles.dayLabel, isCurrent && styles.dayLabelCurrent]}>
                D{dNum}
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
                {Points}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Action / Claimed State */}
      {isClaimedToday ? (
        <View style={styles.completedBadge}>
          <Check size={18} color="#059669" strokeWidth={2.6} />
          <Text style={styles.completedText}>Attendance लग गई • कल Day {nextDay}</Text>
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
              आज की Attendance लगाएं • +{todayCoins}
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
});
