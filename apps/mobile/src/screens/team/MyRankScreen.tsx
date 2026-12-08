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
import { ShieldAlert } from 'lucide-react-native';
import { RANK_TIERS, RankTierEvaluation } from '@adpayon/shared';
import { apiClient } from '../../services/api/client';

interface RankProgressResponse {
  displayRankLabel: string;
  nextRank: string | null;
  policyStatus: string;
  metrics: {
    directCount: number;
    totalTeamCount: number;
    totalIncome: number | null;
    incomeBasisApproved: boolean;
  };
  ambiguityNotes: string[];
  evaluations: RankTierEvaluation[];
}

export const MyRankScreen: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<RankProgressResponse | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await apiClient.get('/ranks/my-progress');
      if (res.data?.data) {
        setData(res.data.data);
      }
    } catch {
      // Keep null state on error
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

  const nextTier = data?.nextRank
    ? RANK_TIERS.find((t) => t.key === data.nextRank) ?? RANK_TIERS[0]
    : RANK_TIERS[0];

  const nextEval = data?.evaluations?.find((e) => e.key === nextTier.key);

  const directCount = data?.metrics?.directCount ?? 0;
  const totalTeamCount = data?.metrics?.totalTeamCount ?? 0;
  const directPct = Math.min(100, Math.round((directCount / nextTier.directJoiningRequired) * 100));
  const teamPct = Math.min(100, Math.round((totalTeamCount / nextTier.totalTeamRequired) * 100));

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {loading ? (
          <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 32 }} />
        ) : (
          <>
            <View style={styles.rankCard}>
              <View style={styles.statusBadge}>
                <ShieldAlert size={14} color="#B45309" />
                <Text style={styles.statusBadgeText}>
                  {data?.policyStatus === 'APPROVED' ? 'POLICY APPROVED' : 'PENDING POLICY APPROVAL'}
                </Text>
              </View>
              <Text style={styles.rankLabel}>Current Verified Rank</Text>
              <Text style={styles.rankValue}>{data?.displayRankLabel ?? 'Unranked (Policy Pending Approval)'}</Text>
              <Text style={styles.nextRankText}>
                Next Target Tier: <Text style={{ fontWeight: '700', color: '#0F172A' }}>{nextTier.name}</Text>
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Progress Toward {nextTier.name}</Text>

              <View style={styles.progressBlock}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressLabel}>Direct Joinings</Text>
                  <Text style={styles.progressNumbers}>
                    {directCount.toLocaleString()} / {nextTier.directJoiningRequired.toLocaleString()}
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${directPct}%` }]} />
                </View>
                <Text style={styles.remainingText}>
                  Remaining: {(nextEval?.directRemaining ?? Math.max(0, nextTier.directJoiningRequired - directCount)).toLocaleString()}
                </Text>
              </View>

              <View style={styles.progressBlock}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressLabel}>Total Team Size</Text>
                  <Text style={styles.progressNumbers}>
                    {totalTeamCount.toLocaleString()} / {nextTier.totalTeamRequired.toLocaleString()}
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${teamPct}%`, backgroundColor: '#10B981' }]} />
                </View>
                <Text style={styles.remainingText}>
                  Remaining: {(nextEval?.teamRemaining ?? Math.max(0, nextTier.totalTeamRequired - totalTeamCount)).toLocaleString()}
                </Text>
              </View>

              <View style={styles.incomeBox}>
                <Text style={styles.progressLabel}>Total Income Threshold: {nextTier.totalIncomeThreshold.toLocaleString()}</Text>
                <Text style={styles.incomeNote}>
                  {data?.metrics?.incomeBasisApproved
                    ? `Current Income: ${(data.metrics.totalIncome ?? 0).toLocaleString()}`
                    : 'Pending Policy Approval: Currency and calculation basis of Total Income are not yet finalized.'}
                </Text>
              </View>

              {nextEval && nextEval.teamRankDetails.length > 0 && (
                <View style={styles.teamRankBox}>
                  <Text style={styles.progressLabel}>Team-Rank Requirements</Text>
                  {nextEval.teamRankDetails.map((req) => (
                    <Text key={req.rankKey} style={styles.teamRankItem}>
                      • {req.required} {req.rankKey.replace('_', ' ')} in team (Actual: {req.actual})
                    </Text>
                  ))}
                </View>
              )}
            </View>

            {data?.ambiguityNotes && data.ambiguityNotes.length > 0 && (
              <View style={styles.noticeCard}>
                <Text style={styles.noticeTitle}>Policy & Verification Notes</Text>
                {data.ambiguityNotes.map((note, idx) => (
                  <Text key={idx} style={styles.noticeItem}>• {note}</Text>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  scrollContent: { padding: 16, paddingBottom: 32 },
  rankCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statusBadge: {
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
  statusBadgeText: { fontSize: 11, fontWeight: '700', color: '#B45309' },
  rankLabel: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  rankValue: { fontSize: 20, fontWeight: '800', color: '#0F172A', marginTop: 2, marginBottom: 6 },
  nextRankText: { fontSize: 13, color: '#475569' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginBottom: 14 },
  progressBlock: { marginBottom: 16 },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  progressLabel: { fontSize: 13, fontWeight: '700', color: '#1E293B' },
  progressNumbers: { fontSize: 13, fontWeight: '700', color: '#2563EB' },
  progressTrack: { height: 8, backgroundColor: '#E2E8F0', borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#2563EB', borderRadius: 999 },
  remainingText: { fontSize: 12, color: '#64748B', marginTop: 4 },
  incomeBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  incomeNote: { fontSize: 12, color: '#475569', marginTop: 4, lineHeight: 17 },
  teamRankBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  teamRankItem: { fontSize: 12, color: '#334155', marginTop: 4 },
  noticeCard: {
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  noticeTitle: { fontSize: 13, fontWeight: '700', color: '#1E3A8A', marginBottom: 6 },
  noticeItem: { fontSize: 12, color: '#1E40AF', lineHeight: 17, marginBottom: 4 },
});
