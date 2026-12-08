import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Clock, Info } from 'lucide-react-native';
import {
  PROPOSED_INCOME_LEVELS,
  PROPOSED_INCOME_TOTAL_PERCENTAGE,
} from '@adpayon/shared';
import { apiClient } from '../../services/api/client';

interface IncomeLevelItem {
  level: number;
  percentage: number;
  status: string;
}

export const IncomePlanScreen: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [levels, setLevels] = useState<IncomeLevelItem[]>([...PROPOSED_INCOME_LEVELS]);
  const [totalPct, setTotalPct] = useState<number>(PROPOSED_INCOME_TOTAL_PERCENTAGE);
  const [monetaryEnabled, setMonetaryEnabled] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await apiClient.get('/ranks/catalogue');
      const plan = res.data?.data?.proposedIncomePlan;
      if (plan?.levels) {
        setLevels(plan.levels);
        setTotalPct(plan.totalPercentage ?? PROPOSED_INCOME_TOTAL_PERCENTAGE);
        setMonetaryEnabled(Boolean(plan.monetaryPayoutsEnabled));
      }
    } catch {
      // Fallback to shared constants if offline
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.banner}>
          <View style={styles.badgeRow}>
            <Clock size={16} color="#B45309" />
            <Text style={styles.badgeText}>
              {monetaryEnabled ? 'ACTIVE POLICY' : 'PROPOSED PLAN — PENDING POLICY APPROVAL'}
            </Text>
          </View>
          <Text style={styles.title}>8-Level Referral Income Plan</Text>
          <Text style={styles.subtitle}>
            Proposed level allocation schedule totaling {totalPct}% across 8 verified referral levels.
          </Text>
        </View>

        <View style={styles.noticeCard}>
          <Info size={20} color="#1D4ED8" />
          <Text style={styles.noticeText}>
            Monetary referral payouts are currently disabled until the commission base, legitimate revenue source, eligibility, funding, and legal compliance are explicitly approved. No recruitment-only or pay-to-join payouts are active.
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 24 }} />
        ) : (
          <View style={styles.card}>
            <View style={styles.tableHeader}>
              <Text style={styles.headerCol}>Level</Text>
              <Text style={styles.headerCol}>Proposed Share</Text>
              <Text style={styles.headerCol}>Status</Text>
            </View>
            {levels.map((item) => (
              <View key={item.level} style={styles.tableRow}>
                <Text style={styles.levelText}>Level {item.level}</Text>
                <Text style={styles.pctText}>{item.percentage}%</Text>
                <View style={styles.statusPill}>
                  <Text style={styles.statusPillText}>
                    {monetaryEnabled ? 'Active' : 'Pending'}
                  </Text>
                </View>
              </View>
            ))}
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total Allocation</Text>
              <Text style={styles.totalValue}>{totalPct}%</Text>
              <Text style={styles.totalNote}>8 Levels</Text>
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { padding: 16, paddingBottom: 32 },
  banner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 10,
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#B45309' },
  title: { fontSize: 20, fontWeight: '800', color: '#0F172A', marginBottom: 4 },
  subtitle: { fontSize: 13, color: '#475569', lineHeight: 18 },
  noticeCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  noticeText: { flex: 1, fontSize: 12, color: '#1E3A8A', lineHeight: 17 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tableHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerCol: { fontSize: 12, fontWeight: '700', color: '#64748B', flex: 1 },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  levelText: { fontSize: 14, fontWeight: '600', color: '#0F172A', flex: 1 },
  pctText: { fontSize: 15, fontWeight: '800', color: '#2563EB', flex: 1 },
  statusPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  statusPillText: { fontSize: 11, fontWeight: '600', color: '#475569' },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 14,
  },
  totalLabel: { fontSize: 14, fontWeight: '800', color: '#0F172A', flex: 1 },
  totalValue: { fontSize: 16, fontWeight: '800', color: '#059669', flex: 1 },
  totalNote: { fontSize: 12, fontWeight: '600', color: '#64748B' },
});
