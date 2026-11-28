import React, { useEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Users,
  ChevronDown,
  ChevronUp,
  Share2,
  Sparkles,
  Award,
  TrendingUp,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { useAuthStore } from '../../store/authStore';
import { useWalletStore } from '../../store/walletStore';
import { getReferralSummaryApi } from '../../services/api/referral.api';

interface LevelInfo {
  level: number;
  bonus: number;
  percent: number;
  members: number;
  coinsEarned: number;
}

export const MyTeamScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuthStore();
  const { availablePoints } = useWalletStore();
  const bottomSpacing = useBottomTabSpacing() + 30;

  const [expandedLevel, setExpandedLevel] = useState<number | null>(1);
  const [totalTeam, setTotalTeam] = useState(0);
  const [teamKamaiRs, setTeamKamaiRs] = useState('0.00');

  const levels: LevelInfo[] = [
    { level: 1, bonus: 50, percent: 10, members: 0, coinsEarned: 0 },
    { level: 2, bonus: 25, percent: 5, members: 0, coinsEarned: 0 },
    { level: 3, bonus: 15, percent: 3, members: 0, coinsEarned: 0 },
    { level: 4, bonus: 10, percent: 2, members: 0, coinsEarned: 0 },
    { level: 5, bonus: 5, percent: 1, members: 0, coinsEarned: 0 },
  ];

  useEffect(() => {
    (async () => {
      try {
        const res = await getReferralSummaryApi();
        if (res.data) {
          setTotalTeam(res.data.totalDownlineCount || res.data.directCount || 0);
          const earned = ((res.data as any).totalEarningsPaise || 0) / 100;
          setTeamKamaiRs(earned.toFixed(2));
        }
      } catch {
        // Fallback
      }
    })();
  }, []);

  const handleShareInvite = async () => {
    const code = user?.referralCode || 'ADPDLW1G';
    const inviteUrl = `https://adpayon.com/join?ref=${code}`;
    try {
      await Share.share({
        message: `Adpayon पर जुड़ें और मेरे साथ earn करें! Use code: ${code}\nLink: ${inviteUrl}`,
      });
    } catch {
      // User cancelled
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>My Team</Text>
          <Text style={styles.headerSubtitle}>5 Level referral network</Text>
        </View>

        <View style={styles.coinChip}>
          <View style={styles.coinIconBadge}>
            <Text style={styles.coinIconText}>A</Text>
          </View>
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Purple Summary Card */}
        <View style={styles.purpleCard}>
          <View style={styles.statsRow}>
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>TOTAL TEAM</Text>
              <Text style={styles.statNumber}>{totalTeam}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.statCol}>
              <Text style={styles.statLabel}>TEAM POINTS</Text>
              <Text style={styles.statNumber}>0 Points</Text>
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.88}
            onPress={handleShareInvite}
            style={styles.inviteButton}
          >
            <Users size={16} color="#7C3AED" />
            <Text style={styles.inviteButtonText}>👥 और दोस्तों को Invite करें</Text>
          </TouchableOpacity>
        </View>

        {/* Level List */}
        <View style={styles.levelsSection}>
          <Text style={styles.levelsHeaderTitle}>5 Level Income Distribution</Text>

          {levels.map((lvl) => {
            const isExpanded = expandedLevel === lvl.level;
            return (
              <View key={lvl.level} style={styles.levelCard}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => setExpandedLevel(isExpanded ? null : lvl.level)}
                  style={styles.levelCardHeader}
                >
                  <View style={styles.levelBadge}>
                    <Text style={styles.levelBadgeText}>L{lvl.level}</Text>
                  </View>

                  <View style={styles.levelMainInfo}>
                    <View style={styles.levelTitleRow}>
                      <Text style={styles.levelName}>Level {lvl.level}</Text>
                      <Text style={styles.levelBonusRate}>
                        {lvl.bonus} bonus • {lvl.percent}%
                      </Text>
                    </View>
                    <Text style={styles.levelSubInfo}>
                      {lvl.members} members • +{lvl.coinsEarned} coins
                    </Text>
                  </View>

                  {isExpanded ? (
                    <ChevronUp size={20} color="#716A80" />
                  ) : (
                    <ChevronDown size={20} color="#716A80" />
                  )}
                </TouchableOpacity>

                {/* Expanded Details */}
                {isExpanded && (
                  <View style={styles.expandedContent}>
                    <View style={styles.statBreakdown}>
                      <View style={styles.breakdownItem}>
                        <Text style={styles.breakdownLabel}>Join Bonus</Text>
                        <Text style={styles.breakdownValue}>{lvl.bonus} coins</Text>
                      </View>
                      <View style={styles.breakdownItem}>
                        <Text style={styles.breakdownLabel}>Commission</Text>
                        <Text style={styles.breakdownValue}>{lvl.percent}%</Text>
                      </View>
                      <View style={styles.breakdownItem}>
                        <Text style={styles.breakdownLabel}>Earned</Text>
                        <Text style={styles.breakdownValue}>{lvl.coinsEarned} coins</Text>
                      </View>
                    </View>

                    <View style={styles.emptyMembersNotice}>
                      <Text style={styles.emptyNoticeText}>
                        इस level में अभी कोई member नहीं है। अपने link से दोस्तों को जोड़ें!
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F7FC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#211A35',
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: '#716A80',
    fontWeight: '500',
    marginTop: 1,
  },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEFCE8',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 8,
    gap: 6,
  },
  coinIconBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinIconText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  coinAmount: {
    fontSize: 14,
    fontWeight: '800',
    color: '#211A35',
  },
  scrollContent: {
    padding: 16,
    gap: 16,
  },
  purpleCard: {
    backgroundColor: '#7C3AED',
    borderRadius: 22,
    padding: 18,
    gap: 16,
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  statCol: {
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#DDD6FE',
    letterSpacing: 0.5,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 4,
  },
  divider: {
    width: 1,
    height: 36,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  inviteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 12,
  },
  inviteButtonText: {
    color: '#7C3AED',
    fontSize: 13.5,
    fontWeight: '800',
  },
  levelsSection: {
    gap: 12,
  },
  levelsHeaderTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#211A35',
  },
  levelCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    overflow: 'hidden',
  },
  levelCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  levelBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelBadgeText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#7C3AED',
  },
  levelMainInfo: {
    flex: 1,
  },
  levelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  levelName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#211A35',
  },
  levelBonusRate: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#716A80',
  },
  levelSubInfo: {
    fontSize: 11.5,
    color: '#94A3B8',
    marginTop: 2,
  },
  expandedContent: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#FAFAFA',
    padding: 14,
    gap: 12,
  },
  statBreakdown: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  breakdownItem: {
    alignItems: 'center',
  },
  breakdownLabel: {
    fontSize: 10.5,
    color: '#716A80',
    fontWeight: '600',
  },
  breakdownValue: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#211A35',
    marginTop: 2,
  },
  emptyMembersNotice: {
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
  },
  emptyNoticeText: {
    fontSize: 11.5,
    color: '#716A80',
    textAlign: 'center',
  },
});
