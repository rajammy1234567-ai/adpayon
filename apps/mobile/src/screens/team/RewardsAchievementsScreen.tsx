import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Award, Lock } from 'lucide-react-native';
import { RANK_TIERS, RankTierDefinition } from '@adpayon/shared';
import { apiClient } from '../../services/api/client';

const REWARD_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  SILVER: 'phone-portrait-outline',
  GOLD: 'laptop-outline',
  PLATINUM: 'car-outline',
  DIAMOND: 'car-sport-outline',
  CROWN_DIAMOND: 'diamond-outline',
  AMBASSADOR: 'car-sport-outline',
  ROYAL_AMBASSADOR: 'trophy-outline',
  CHAMPION: 'home-outline',
};

export const RewardsAchievementsScreen: React.FC = () => {
  const [refreshing, setRefreshing] = useState(false);
  const [tiers, setTiers] = useState<readonly RankTierDefinition[]>(RANK_TIERS);
  const [policyStatus, setPolicyStatus] = useState<string>('PENDING_POLICY_APPROVAL');

  const loadData = useCallback(async () => {
    try {
      const res = await apiClient.get('/ranks/catalogue');
      if (res.data?.data?.tiers) {
        setTiers(res.data.data.tiers);
        setPolicyStatus(res.data.data.policyStatus ?? 'PENDING_POLICY_APPROVAL');
      }
    } catch {
      // Fallback to shared constants
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
      >
        <View style={styles.headerCard}>
          <Text style={styles.title}>Rank Rewards & Achievements</Text>
          <Text style={styles.subtitle}>
            All 8 proposed rank tiers, illustrative reward icons, and proposed monthly USD amounts. Automatic reward claims remain disabled until policy approval.
          </Text>
          <View style={styles.policyPill}>
            <Text style={styles.policyPillText}>
              Status: {policyStatus === 'APPROVED' ? 'Approved' : 'Pending Policy Approval'}
            </Text>
          </View>
        </View>

        {tiers.map((tier) => {
          const teamRankEntries = Object.entries(tier.teamRankRequirements || {});
          return (
            <View key={tier.key} style={styles.tierCard}>
              <View style={styles.tierHeader}>
                <View style={[styles.iconCircle, { backgroundColor: `${tier.badgeColor}22` }]}>
                  <Award size={24} color={tier.badgeColor} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.tierName}>{tier.name}</Text>
                  <Text style={styles.tierReward}>
                    Proposed Reward: {tier.proposedReward} (Illustrative)
                  </Text>
                </View>
                <View style={styles.lockBadge}>
                  <Lock size={12} color="#64748B" />
                  <Text style={styles.lockText}>Locked</Text>
                </View>
              </View>

              <View style={styles.metricsRow}>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Directs</Text>
                  <Text style={styles.metricValue}>{tier.directJoiningRequired.toLocaleString()}</Text>
                </View>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Total Team</Text>
                  <Text style={styles.metricValue}>{tier.totalTeamRequired.toLocaleString()}</Text>
                </View>
                <View style={styles.metricItem}>
                  <Text style={styles.metricLabel}>Income Threshold</Text>
                  <Text style={styles.metricValue}>{tier.totalIncomeThreshold.toLocaleString()}</Text>
                </View>
              </View>

              <View style={styles.monthlyRow}>
                <Text style={styles.monthlyLabel}>Proposed Monthly Amount:</Text>
                <Text style={styles.monthlyValue}>USD {tier.proposedMonthlyUsd.toLocaleString()}</Text>
              </View>

              {teamRankEntries.length > 0 && (
                <Text style={styles.teamReqText}>
                  Team Rank Req:{' '}
                  {teamRankEntries.map(([k, v]) => `${v} ${k.replace('_', ' ')}`).join(', ')}
                </Text>
              )}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { padding: 16, paddingBottom: 32 },
  headerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  title: { fontSize: 20, fontWeight: '800', color: '#0F172A', marginBottom: 4 },
  subtitle: { fontSize: 13, color: '#475569', lineHeight: 18, marginBottom: 10 },
  policyPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  policyPillText: { fontSize: 11, fontWeight: '700', color: '#B45309' },
  tierCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tierHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierName: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  tierReward: { fontSize: 12, color: '#475569', marginTop: 2 },
  lockBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  lockText: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  metricItem: { flex: 1, alignItems: 'center' },
  metricLabel: { fontSize: 11, color: '#64748B' },
  metricValue: { fontSize: 13, fontWeight: '800', color: '#0F172A', marginTop: 2 },
  monthlyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  monthlyLabel: { fontSize: 12, color: '#475569' },
  monthlyValue: { fontSize: 13, fontWeight: '800', color: '#059669' },
  teamReqText: { fontSize: 11, color: '#64748B', marginTop: 6 },
});
