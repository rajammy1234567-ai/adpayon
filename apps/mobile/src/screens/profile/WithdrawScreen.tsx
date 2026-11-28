import React, { useEffect } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft, Clock, Sparkles } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';

export const WithdrawScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { availablePoints, transactions, fetchSummary, fetchTransactions } = useWalletStore();
  const bottomSpacing = useBottomTabSpacing() + 30;

  useEffect(() => {
    fetchSummary();
    fetchTransactions();
  }, [fetchSummary, fetchTransactions]);

  const withdrawalHistory = transactions.filter((t) => t.sourceCategory === 'WITHDRAWAL');

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Redeem Points</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}>
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>AVAILABLE POINTS</Text>
          <View style={styles.balanceRow}>
            <View style={styles.coinBadge}><Text style={styles.coinBadgeText}>A</Text></View>
            <Text style={styles.balanceValue}>{availablePoints.toLocaleString()} Points</Text>
          </View>
          <Text style={styles.rupeeValue}>Points redemption coming soon.</Text>
        </View>

        <View style={styles.comingSoonBox}>
          <Sparkles size={28} color="#7C3AED" />
          <Text style={styles.comingSoonTitle}>Points redemption coming soon.</Text>
          <Text style={styles.comingSoonDesc}>
            आप अभी सभी tasks, offers और activities से Points कमा सकते हैं। Cash/reward redemption विकल्प जल्द ही उपलब्ध होगा।
          </Text>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.cardTitle}>Historical Withdrawals</Text>
          {withdrawalHistory.length === 0 ? (
            <View style={styles.emptyHistoryBox}>
              <Clock size={20} color="#94A3B8" />
              <Text style={styles.emptyHistoryText}>No historical withdrawal records</Text>
            </View>
          ) : (
            withdrawalHistory.map((w) => (
              <View key={w.id} style={styles.historyRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.historyDesc} numberOfLines={1}>{w.description}</Text>
                  <Text style={styles.historyDate}>{new Date(w.createdAt).toLocaleDateString('en-IN')}</Text>
                </View>
                <View style={styles.historyRight}>
                  <Text style={styles.historyStatus}>{w.status}</Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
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
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '900', color: '#211A35' },
  scrollContent: { padding: 16, gap: 14 },
  balanceCard: { backgroundColor: '#7C3AED', borderRadius: 20, padding: 18, gap: 4 },
  balanceLabel: { fontSize: 10.5, fontWeight: '800', color: '#DDD6FE', letterSpacing: 0.5 },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  coinBadge: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FACC15', alignItems: 'center', justifyContent: 'center' },
  coinBadgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  balanceValue: { fontSize: 24, fontWeight: '900', color: '#FFFFFF' },
  rupeeValue: { fontSize: 12, color: '#E9D5FF', fontWeight: '600', marginTop: 2 },
  comingSoonBox: {
    backgroundColor: '#F3E8FF',
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    gap: 8,
  },
  comingSoonTitle: { fontSize: 16, fontWeight: '900', color: '#4C1D95', textAlign: 'center' },
  comingSoonDesc: { fontSize: 12.5, color: '#6B21A8', textAlign: 'center', lineHeight: 18 },
  sectionCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#ECE8F3', gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#211A35', marginBottom: 2 },
  emptyHistoryBox: { backgroundColor: '#F8F7FC', borderRadius: 12, padding: 18, alignItems: 'center', gap: 6 },
  emptyHistoryText: { fontSize: 12, color: '#94A3B8' },
  historyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  historyDesc: { fontSize: 12.5, fontWeight: '700', color: '#211A35' },
  historyDate: { fontSize: 11, color: '#94A3B8' },
  historyRight: { alignItems: 'flex-end' },
  historyStatus: { fontSize: 10.5, fontWeight: '700', color: '#716A80' },
});
