import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowUpRight,
  Calendar,
  Clock,
  Sparkles,
  PlaySquare,
  BookOpen,
  Brain,
  Disc3,
  Ticket,
  Gamepad2,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';

const FILTER_TABS = [
  { id: 'ALL', label: 'All' },
  { id: 'DAILY_ATTENDANCE', label: 'Attendance' },
  { id: 'VIDEO', label: 'Video' },
  { id: 'NEWS', label: 'News' },
  { id: 'QUIZ', label: 'Quiz' },
  { id: 'SPIN', label: 'Spin' },
  { id: 'SCRATCH', label: 'Scratch' },
  { id: 'GAMES', label: 'Games' },
];

export const WalletScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;
  const { availablePoints, totalEarnedPoints, transactions, fetchSummary, fetchTransactions } = useWalletStore();

  const [activeTab, setActiveTab] = useState('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const scrollRef = useRef<any>(null);

  useEffect(() => {
    fetchSummary();
    fetchTransactions();
  }, [fetchSummary, fetchTransactions]);

  useFocusEffect(
    useCallback(() => {
      fetchSummary().catch(() => {});
      fetchTransactions().catch(() => {});
    }, [fetchSummary, fetchTransactions])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([fetchSummary(), fetchTransactions()]);
    } finally {
      setRefreshing(false);
    }
  };

  const displayTransactions = transactions;

  const filteredTx = displayTransactions.filter((tx: any) => {
    if (activeTab === 'ALL') return true;
    const desc = (tx.description || '').toUpperCase();
    const cat = (tx.sourceCategory || '').toUpperCase();
    const txType = (tx.type || '').toUpperCase();
    if (activeTab === 'DAILY_ATTENDANCE') {
      return txType === 'DAILY_ATTENDANCE' || cat === 'DAILY_ATTENDANCE' || desc.includes('ATTENDANCE');
    }
    return desc.includes(activeTab) || cat.includes(activeTab) || txType.includes(activeTab);
  });

  const getTxIcon = (tx: any) => {
    if (tx.type === 'DAILY_ATTENDANCE' || tx.sourceCategory === 'DAILY_ATTENDANCE') {
      return Calendar;
    }
    const d = (tx.description || '').toLowerCase();
    if (d.includes('video')) return PlaySquare;
    if (d.includes('news')) return BookOpen;
    if (d.includes('quiz')) return Brain;
    if (d.includes('spin')) return Disc3;
    if (d.includes('scratch')) return Ticket;
    if (d.includes('puzzle') || d.includes('game') || d.includes('bubble')) return Gamepad2;
    return Sparkles;
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Wallet • Points</Text>
          <Text style={styles.headerSubtitle}>Points और transaction history</Text>
        </View>

        <View style={styles.coinChip}>
          <View style={styles.coinIconBadge}>
            <Text style={styles.coinIconText}>A</Text>
          </View>
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()}</Text>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#7C3AED"
          />
        }
      >
        {/* Purple Balance Card matching owner's video */}
        <View style={styles.purpleBalanceCard}>
          <View style={styles.balanceHeaderRow}>
            <View>
              <Text style={styles.totalBalanceLabel}>TOTAL BALANCE</Text>
              <View style={styles.balanceRow}>
                <View style={styles.aBadge}>
                  <Text style={styles.aBadgeText}>A</Text>
                </View>
                <Text style={styles.balanceNumber}>{availablePoints.toLocaleString()} Points</Text>
              </View>
              <Text style={styles.moneyEquivalent}>
                Points redemption coming soon.
              </Text>
            </View>

            <View style={styles.lifetimeBox}>
              <Text style={styles.lifetimeLabel}>Lifetime Earned</Text>
              <Text style={styles.lifetimeValue}>
                {(totalEarnedPoints || availablePoints).toLocaleString()} Points
              </Text>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.cardActionsRow}>
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => navigation.navigate('Withdraw')}
              style={styles.withdrawBtn}
            >
              <ArrowUpRight size={16} color="#7C3AED" />
              <Text style={styles.withdrawBtnText}>Withdraw</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                setActiveTab('ALL');
                fetchTransactions().catch(() => {});
                scrollRef.current?.scrollTo({ y: 260, animated: true });
              }}
              style={styles.historyBtn}
            >
              <Clock size={16} color="#FFFFFF" />
              <Text style={styles.historyBtnText}>History</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Filter Category Tabs */}
        <View style={styles.filtersSection}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterTabsRow}>
            {FILTER_TABS.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  activeOpacity={0.8}
                  onPress={() => setActiveTab(tab.id)}
                  style={[styles.tabPill, isSelected && styles.tabPillActive]}
                >
                  <Text style={[styles.tabPillText, isSelected && styles.tabPillTextActive]}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Transaction History Section */}
        <View style={styles.txListContainer}>
          <Text style={styles.txListHeader}>Recent Activity</Text>

          {filteredTx.length === 0 ? (
            <View style={styles.emptyTxBox}>
              <Text style={styles.emptyTxText}>इस category में अभी कोई transaction नहीं है</Text>
            </View>
          ) : (
            filteredTx.map((tx: any, idx: number) => {
              const Icon = getTxIcon(tx);
              const isAttendance =
                tx.type === 'DAILY_ATTENDANCE' || tx.sourceCategory === 'DAILY_ATTENDANCE';
              const isDebit =
                tx.type === 'WITHDRAWAL_REQUEST' || tx.type === 'WITHDRAWAL_PAYOUT';
              const formattedTime = (() => {
                if (!tx.createdAt) return 'Recently';
                const d = new Date(tx.createdAt);
                return isNaN(d.getTime())
                  ? tx.createdAt
                  : d.toLocaleDateString('en-IN', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    });
              })();

              return (
                <View key={tx.id || `tx-${idx}`} style={styles.txCard}>
                  <View style={[styles.txIconBox, isAttendance && styles.txIconBoxGold]}>
                    <Icon size={20} color={isAttendance ? '#D97706' : '#7C3AED'} />
                  </View>

                  <View style={styles.txInfo}>
                    <Text style={styles.txTitle} numberOfLines={1}>
                      {isAttendance
                        ? `Daily Attendance${tx.dayOfCycle ? ` • Day ${tx.dayOfCycle}/7` : ''}`
                        : tx.description}
                    </Text>
                    <Text style={styles.txTime} numberOfLines={1}>
                      {isAttendance && tx.attendanceDate
                        ? `Date: ${tx.attendanceDate} • ${formattedTime}`
                        : formattedTime}
                    </Text>
                  </View>

                  <View style={[styles.txAmountBadge, isDebit && styles.txDebitBadge]}>
                    <Text style={[styles.txAmountText, isDebit && styles.txDebitText]}>
                      {isDebit ? '-' : '+'}
                      {(tx.displayPoints || 0).toLocaleString()} Points
                    </Text>
                  </View>
                </View>
              );
            })
          )}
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
  purpleBalanceCard: {
    backgroundColor: '#7C3AED',
    borderRadius: 22,
    padding: 18,
    gap: 16,
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 4,
  },
  balanceHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  totalBalanceLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#DDD6FE',
    letterSpacing: 0.5,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  aBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aBadgeText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
  },
  balanceNumber: {
    fontSize: 30,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  moneyEquivalent: {
    fontSize: 12,
    color: '#E9D5FF',
    fontWeight: '600',
    marginTop: 4,
  },
  lifetimeBox: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: 'flex-end',
  },
  lifetimeLabel: {
    fontSize: 10,
    color: '#DDD6FE',
    fontWeight: '600',
  },
  lifetimeValue: {
    fontSize: 12,
    color: '#FFFFFF',
    fontWeight: '800',
    marginTop: 2,
  },
  cardActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  withdrawBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingVertical: 11,
    borderRadius: 14,
  },
  withdrawBtnText: {
    color: '#7C3AED',
    fontSize: 13.5,
    fontWeight: '800',
  },
  historyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    paddingVertical: 11,
    borderRadius: 14,
  },
  historyBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  filtersSection: {
    paddingVertical: 2,
  },
  filterTabsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tabPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#ECE8F3',
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  tabPillActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  tabPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#716A80',
  },
  tabPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  txListContainer: {
    gap: 10,
  },
  txListHeader: {
    fontSize: 15,
    fontWeight: '800',
    color: '#211A35',
  },
  emptyTxBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  emptyTxText: {
    fontSize: 12.5,
    color: '#94A3B8',
  },
  txCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    gap: 12,
  },
  txIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  txIconBoxGold: {
    backgroundColor: '#FEF3C7',
  },
  txInfo: {
    flex: 1,
  },
  txTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#211A35',
  },
  txTime: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 2,
  },
  txAmountBadge: {
    backgroundColor: '#ECFDF5',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  txDebitBadge: {
    backgroundColor: '#FEF2F2',
  },
  txAmountText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#059669',
  },
  txDebitText: {
    color: '#DC2626',
  },
});
