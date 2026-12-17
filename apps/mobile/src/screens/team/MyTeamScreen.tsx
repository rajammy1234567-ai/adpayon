import React, { useEffect, useState, useCallback } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  Users,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Copy,
  Share2,
  ShieldCheck,
  Award,
  GitBranch,
  History,
  AlertCircle,
  RefreshCw,
} from 'lucide-react-native';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { useAuthStore } from '../../store/authStore';
import { useWalletStore } from '../../store/walletStore';
import { showAppToast } from '../../utils/feedback';
import {
  getReferralSummaryApi,
  getReferralLevelsApi,
  getReferralRewardsApi,
  getTreeChildrenApi,
  ReferralLevelBreakdown,
  ReferralRewardItem,
} from '../../services/api/referral.api';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';

type ActiveTab = 'LEVELS' | 'TREE' | 'REWARDS';

interface TreeNodeState {
  id: string;
  name: string;
  referralCode: string;
  mobileMasked: string;
  isActive: boolean;
  directReferralsCount: number;
  totalDownlineCount: number;
  rank?: string | null;
  rankLabel?: string;
  hasChildren: boolean;
  depth: number;
  expanded?: boolean;
  loading?: boolean;
  children?: TreeNodeState[];
}

export const MyTeamScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { user } = useAuthStore();
  const { availablePoints } = useWalletStore();
  const bottomSpacing = useBottomTabSpacing() + 30;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('LEVELS');
  const [expandedLevel, setExpandedLevel] = useState<number | null>(1);

  const [referralCode, setReferralCode] = useState(user?.referralCode || '');
  const [referralLink, setReferralLink] = useState('');
  const [directCount, setDirectCount] = useState(0);
  const [totalDownlineCount, setTotalDownlineCount] = useState(0);
  const [activeDownlineCount, setActiveDownlineCount] = useState(0);
  const [referralPointsTotal, setReferralPointsTotal] = useState(0);
  const [rewardsEnabled, setRewardsEnabled] = useState(false);
  const [eligibilityRules, setEligibilityRules] = useState<string[]>([]);
  const [levels, setLevels] = useState<ReferralLevelBreakdown[]>([]);
  const [rewards, setRewards] = useState<ReferralRewardItem[]>([]);
  const [treeRoots, setTreeRoots] = useState<TreeNodeState[]>([]);

  const loadData = useCallback(async (isRefresh = false) => {
    if (!isRefresh) setLoading(true);
    setError(null);
    try {
      const [summaryRes, levelsRes, rewardsRes, treeRes] = await Promise.all([
        getReferralSummaryApi(),
        getReferralLevelsApi(),
        getReferralRewardsApi(1, 25),
        getTreeChildrenApi(),
      ]);

      const s: any = summaryRes?.data || {};
      const code = s.referralCode || user?.referralCode || '';
      setReferralCode(code);
      setReferralLink(s.referralLink || (code ? `https://adpayon.com/join?ref=${code}` : ''));
      setDirectCount(s.directCount ?? s.directReferralsCount ?? 0);
      setTotalDownlineCount(s.totalDownlineCount ?? s.teamReferralsCount ?? 0);
      setActiveDownlineCount(s.activeDownlineCount ?? 0);
      setReferralPointsTotal(s.referralPointsTotal ?? 0);
      setRewardsEnabled(Boolean(s.rewardsEnabled || levelsRes?.data?.rewardsEnabled));
      setEligibilityRules(
        levelsRes?.data?.eligibilityRules || s.eligibilityRules || []
      );
      setLevels(levelsRes?.data?.levels || []);
      setRewards(rewardsRes?.data?.items || []);

      const children = (treeRes?.data?.children || []).map((c: any) => ({
        id: c.id,
        name: c.name,
        referralCode: c.referralCode,
        mobileMasked: c.mobileMasked,
        isActive: Boolean(c.isActive),
        directReferralsCount: c.directReferralsCount || 0,
        totalDownlineCount: c.totalDownlineCount || 0,
        rank: c.rank ?? null,
        rankLabel: c.rankLabel || 'Unranked',
        hasChildren: Boolean(c.hasChildren),
        depth: 1,
        expanded: false,
        children: [],
      }));
      setTreeRoots(children);
    } catch (err: any) {
      setError(err?.message || 'Failed to load referral network.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.referralCode]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const copyOrShareText = async (text: string, label: string) => {
    if (!text) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      showAppToast(`${label} copied!`, 'success');
      return;
    }
    try {
      await Share.share({ message: text });
      showAppToast(`${label} ready to share/copy`, 'success');
    } catch {
      showAppToast(`Code: ${text}`, 'info');
    }
  };

  const handleWhatsAppShare = async () => {
    if (!referralCode) return;
    const msg = `ADPAYON par join karein aur verified tasks se Points earn karein! Mera referral code: ${referralCode}\nLink: ${referralLink}`;
    const waUrl = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    try {
      const canOpen = await Linking.canOpenURL(waUrl);
      if (canOpen) {
        await Linking.openURL(waUrl);
        return;
      }
    } catch {
      // Fallback to native Share sheet
    }
    await Share.share({ message: msg }).catch(() => {});
  };

  const handleTelegramShare = async () => {
    if (!referralCode) return;
    const msg = `ADPAYON par join karein aur verified tasks se Points earn karein! Mera referral code: ${referralCode}`;
    const tgUrl = `https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent(msg)}`;
    try {
      const canOpen = await Linking.canOpenURL(tgUrl);
      if (canOpen) {
        await Linking.openURL(tgUrl);
        return;
      }
    } catch {
      // Fallback to native Share sheet
    }
    await Share.share({ message: `${msg}\nLink: ${referralLink}` }).catch(() => {});
  };

  const toggleTreeNode = async (targetId: string) => {
    const updateTree = async (nodes: TreeNodeState[]): Promise<TreeNodeState[]> => {
      const next: TreeNodeState[] = [];
      for (const n of nodes) {
        if (n.id === targetId) {
          if (n.expanded) {
            next.push({ ...n, expanded: false });
          } else if (n.children && n.children.length > 0) {
            next.push({ ...n, expanded: true });
          } else if (n.hasChildren && n.depth < 8) {
            try {
              const res = await getTreeChildrenApi(n.id);
              const loadedChildren = (res?.data?.children || []).map((c: any) => ({
                id: c.id,
                name: c.name,
                referralCode: c.referralCode,
                mobileMasked: c.mobileMasked,
                isActive: Boolean(c.isActive),
                directReferralsCount: c.directReferralsCount || 0,
                totalDownlineCount: c.totalDownlineCount || 0,
                rank: c.rank ?? null,
                rankLabel: c.rankLabel || 'Unranked',
                hasChildren: Boolean(c.hasChildren),
                depth: n.depth + 1,
                expanded: false,
                children: [],
              }));
              next.push({ ...n, expanded: true, children: loadedChildren });
            } catch {
              showAppToast('Could not load team branch', 'error');
              next.push(n);
            }
          } else {
            next.push({ ...n, expanded: !n.expanded });
          }
        } else if (n.children && n.children.length > 0) {
          next.push({ ...n, children: await updateTree(n.children) });
        } else {
          next.push(n);
        }
      }
      return next;
    };

    const updated = await updateTree(treeRoots);
    setTreeRoots(updated);
  };

  const renderTreeNodes = (nodes: TreeNodeState[]) =>
    nodes.map((node) => (
      <View key={node.id} style={[styles.treeNodeWrap, { marginLeft: (node.depth - 1) * 14 }]}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => toggleTreeNode(node.id)}
          style={styles.treeNodeCard}
        >
          <View style={styles.treeNodeLeft}>
            {node.hasChildren && node.depth < 8 ? (
              node.expanded ? (
                <ChevronDown size={16} color="#7C3AED" />
              ) : (
                <ChevronRight size={16} color="#7C3AED" />
              )
            ) : (
              <View style={styles.treeLeafDot} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.memberName}>{node.name}</Text>
              <Text style={styles.memberMeta}>
                L{node.depth} • {node.referralCode} • {node.mobileMasked}
              </Text>
              <Text style={styles.memberMeta}>
                {node.rankLabel || 'Unranked'} • Direct: {node.directReferralsCount} • Team: {node.totalDownlineCount}
              </Text>
            </View>
          </View>
          <View style={[styles.statusPill, node.isActive ? styles.statusActive : styles.statusPending]}>
            <Text style={[styles.statusPillText, node.isActive ? styles.statusActiveText : styles.statusPendingText]}>
              {node.isActive ? 'ACTIVE' : 'PENDING'}
            </Text>
          </View>
        </TouchableOpacity>
        {node.expanded && node.children && node.children.length > 0 && renderTreeNodes(node.children)}
      </View>
    ));

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Refer & Earn Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Refer &amp; Earn</Text>
          <Text style={styles.headerSubtitle}>8-Level Verified Referral Network</Text>
        </View>
        <View style={styles.coinChip}>
          <View style={styles.coinIconBadge}>
            <Text style={styles.coinIconText}>A</Text>
          </View>
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()} Pts</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#7C3AED" />
          <Text style={styles.centerText}>Loading your 8-level referral network...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <AlertCircle size={36} color="#E11D48" />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => loadData(false)}>
            <RefreshCw size={14} color="#FFFFFF" />
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadData(true);
              }}
              tintColor="#7C3AED"
            />
          }
        >
          {/* Quick Navigation: Income Plan, My Rank, Rank Rewards */}
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => navigation.navigate('IncomePlan')}
              style={{
                flex: 1,
                backgroundColor: '#EFF6FF',
                borderColor: '#BFDBFE',
                borderWidth: 1,
                borderRadius: 12,
                paddingVertical: 12,
                alignItems: 'center',
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#1D4ED8' }}>Income Plan</Text>
              <Text style={{ fontSize: 10, color: '#3B82F6', marginTop: 2 }}>8 Levels (60%)</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => navigation.navigate('MyRank')}
              style={{
                flex: 1,
                backgroundColor: '#F5F3FF',
                borderColor: '#DDD6FE',
                borderWidth: 1,
                borderRadius: 12,
                paddingVertical: 12,
                alignItems: 'center',
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#6D28D9' }}>My Rank</Text>
              <Text style={{ fontSize: 10, color: '#7C3AED', marginTop: 2 }}>Progress</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => navigation.navigate('RewardsAchievements')}
              style={{
                flex: 1,
                backgroundColor: '#FEF3C7',
                borderColor: '#FDE68A',
                borderWidth: 1,
                borderRadius: 12,
                paddingVertical: 12,
                alignItems: 'center',
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#B45309' }}>Rewards</Text>
              <Text style={{ fontSize: 10, color: '#D97706', marginTop: 2 }}>8 Tiers</Text>
            </TouchableOpacity>
          </View>

          {/* Purple & Gold Glass Hero Card */}
          <View style={styles.purpleCard}>
            <View style={styles.codeHeaderRow}>
              <View>
                <Text style={styles.codeLabel}>YOUR REFERRAL CODE</Text>
                <Text style={styles.codeValue}>{referralCode || '—'}</Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => copyOrShareText(referralCode, 'Referral Code')}
                style={styles.copyCodeBtn}
              >
                <Copy size={14} color="#211A35" />
                <Text style={styles.copyCodeBtnText}>Copy Code</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.statsGrid}>
              <View style={styles.statCell}>
                <Text style={styles.statNumber}>{directCount}</Text>
                <Text style={styles.statLabel}>Direct Team</Text>
              </View>
              <View style={styles.statCell}>
                <Text style={styles.statNumber}>{totalDownlineCount}</Text>
                <Text style={styles.statLabel}>Total Downline</Text>
              </View>
              <View style={styles.statCell}>
                <Text style={styles.statNumber}>{activeDownlineCount}</Text>
                <Text style={styles.statLabel}>Active</Text>
              </View>
              <View style={styles.statCell}>
                <Text style={[styles.statNumber, { color: '#FDE68A' }]}>{referralPointsTotal}</Text>
                <Text style={styles.statLabel}>Ref Points</Text>
              </View>
            </View>

            <View style={styles.actionRow}>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={handleWhatsAppShare}
                style={styles.whatsappBtn}
              >
                <Share2 size={15} color="#FFFFFF" />
                <Text style={styles.whatsappBtnText}>WhatsApp</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={handleTelegramShare}
                style={[styles.whatsappBtn, { backgroundColor: '#0284C7' }]}
              >
                <Share2 size={15} color="#FFFFFF" />
                <Text style={styles.whatsappBtnText}>Telegram</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => copyOrShareText(referralLink, 'Referral Link')}
                style={styles.copyLinkBtn}
              >
                <Copy size={15} color="#7C3AED" />
                <Text style={styles.copyLinkBtnText}>Copy Link</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Policy Status Banner */}
          {!rewardsEnabled && (
            <View style={styles.policyNotice}>
              <ShieldCheck size={16} color="#D97706" />
              <Text style={styles.policyNoticeText}>
                8-level team tracking is active. Promotional referral Points rewards are currently pending admin policy activation.
              </Text>
            </View>
          )}

          {/* Section Tabs */}
          <View style={styles.tabBar}>
            <TouchableOpacity
              onPress={() => setActiveTab('LEVELS')}
              style={[styles.tabBtn, activeTab === 'LEVELS' && styles.tabBtnActive]}
            >
              <Users size={14} color={activeTab === 'LEVELS' ? '#FFFFFF' : '#64748B'} />
              <Text style={[styles.tabText, activeTab === 'LEVELS' && styles.tabTextActive]}>
                Levels 1-8
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setActiveTab('TREE')}
              style={[styles.tabBtn, activeTab === 'TREE' && styles.tabBtnActive]}
            >
              <GitBranch size={14} color={activeTab === 'TREE' ? '#FFFFFF' : '#64748B'} />
              <Text style={[styles.tabText, activeTab === 'TREE' && styles.tabTextActive]}>
                Hierarchy
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setActiveTab('REWARDS')}
              style={[styles.tabBtn, activeTab === 'REWARDS' && styles.tabBtnActive]}
            >
              <History size={14} color={activeTab === 'REWARDS' ? '#FFFFFF' : '#64748B'} />
              <Text style={[styles.tabText, activeTab === 'REWARDS' && styles.tabTextActive]}>
                Rewards &amp; Rules
              </Text>
            </TouchableOpacity>
          </View>

          {activeTab === 'LEVELS' && (
            <View style={styles.sectionWrap}>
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
                          <Text style={styles.levelName}>
                            Level {lvl.level} {lvl.level === 1 ? '(Direct)' : '(Indirect)'}
                          </Text>
                          <Text style={styles.levelBonusRate}>
                            {lvl.rewardEnabled
                              ? lvl.fixedPoints > 0
                                ? `${lvl.fixedPoints} Pts`
                                : `${lvl.percentage}%`
                              : 'Inactive'}
                          </Text>
                        </View>
                        <Text style={styles.levelSubInfo}>
                          {lvl.membersCount} members ({lvl.activeCount} active) • +{lvl.pointsEarned} Pts
                        </Text>
                      </View>
                      {isExpanded ? (
                        <ChevronUp size={20} color="#716A80" />
                      ) : (
                        <ChevronDown size={20} color="#716A80" />
                      )}
                    </TouchableOpacity>

                    {isExpanded && (
                      <View style={styles.expandedContent}>
                        {lvl.members.length === 0 ? (
                          <View style={styles.emptyNoticeBox}>
                            <Text style={styles.emptyNoticeText}>
                              No members at Level {lvl.level} yet. Share your referral link to grow your verified team.
                            </Text>
                          </View>
                        ) : (
                          lvl.members.map((m) => (
                            <View key={m.id} style={styles.memberRow}>
                              <View>
                                <Text style={styles.memberName}>{m.name}</Text>
                                <Text style={styles.memberMeta}>
                                  {m.referralCode} • {m.mobileMasked}
                                </Text>
                              </View>
                              <View style={[styles.statusPill, m.isActive ? styles.statusActive : styles.statusPending]}>
                                <Text style={[styles.statusPillText, m.isActive ? styles.statusActiveText : styles.statusPendingText]}>
                                  {m.isActive ? 'ACTIVE' : 'PENDING'}
                                </Text>
                              </View>
                            </View>
                          ))
                        )}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {activeTab === 'TREE' && (
            <View style={styles.sectionWrap}>
              {treeRoots.length === 0 ? (
                <View style={styles.emptyCard}>
                  <GitBranch size={28} color="#94A3B8" />
                  <Text style={styles.emptyTitle}>No Direct Team Members Yet</Text>
                  <Text style={styles.emptyNoticeText}>
                    Tap WhatsApp Share or Copy Link above to invite your first Level 1 member.
                  </Text>
                </View>
              ) : (
                renderTreeNodes(treeRoots)
              )}
            </View>
          )}

          {activeTab === 'REWARDS' && (
            <View style={styles.sectionWrap}>
              <View style={styles.rulesCard}>
                <View style={styles.rulesHeader}>
                  <Award size={16} color="#7C3AED" />
                  <Text style={styles.rulesTitle}>Eligibility &amp; Program Rules</Text>
                </View>
                {eligibilityRules.map((rule, idx) => (
                  <Text key={idx} style={styles.ruleLine}>
                    • {rule}
                  </Text>
                ))}
              </View>

              <Text style={styles.subSectionTitle}>Referral Points History</Text>
              {rewards.length === 0 ? (
                <View style={styles.emptyCard}>
                  <History size={28} color="#94A3B8" />
                  <Text style={styles.emptyTitle}>No Referral Rewards Yet</Text>
                  <Text style={styles.emptyNoticeText}>
                    Verified referral Points credited to your ledger will appear here.
                  </Text>
                </View>
              ) : (
                rewards.map((item) => (
                  <View key={item.id} style={styles.rewardRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memberName}>Level {item.level} Reward</Text>
                      <Text style={styles.memberMeta} numberOfLines={2}>
                        {item.notes}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.rewardPts}>+{item.points} Pts</Text>
                      <Text style={styles.memberMeta}>{item.status}</Text>
                    </View>
                  </View>
                ))
              )}
            </View>
          )}

          {/* Optional Banner separated from invite, copy and share controls */}
          <AdaptiveBannerAd screenName="MyTeam" placement="referralBanner" />
        </ScrollView>
      )}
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
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderBottomWidth: 1,
    borderBottomColor: '#E9E5F5',
  },
  headerTitle: { fontSize: 18, fontWeight: '900', color: '#211A35' },
  headerSubtitle: { fontSize: 11.5, color: '#716A80', marginTop: 1 },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  coinIconBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinIconText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  coinAmount: { fontSize: 12.5, fontWeight: '800', color: '#92400E' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  centerText: { fontSize: 13, color: '#64748B', fontWeight: '600' },
  errorText: { fontSize: 13, color: '#E11D48', textAlign: 'center', fontWeight: '600' },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#7C3AED',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
  },
  retryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  scrollContent: { padding: 16, gap: 14 },
  purpleCard: {
    backgroundColor: '#5B21B6',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(253, 230, 138, 0.35)',
    shadowColor: '#4C1D95',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
    gap: 14,
  },
  codeHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  codeLabel: { fontSize: 10.5, fontWeight: '700', color: '#DDD6FE', letterSpacing: 0.8 },
  codeValue: { fontSize: 22, fontWeight: '900', color: '#FDE68A', marginTop: 2, letterSpacing: 1.5 },
  copyCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FDE68A',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  copyCodeBtnText: { fontSize: 12, fontWeight: '800', color: '#211A35' },
  statsGrid: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  statCell: { flex: 1, alignItems: 'center' },
  statNumber: { fontSize: 17, fontWeight: '900', color: '#FFFFFF' },
  statLabel: { fontSize: 10.5, color: '#E9D5FF', marginTop: 2, fontWeight: '600' },
  actionRow: { flexDirection: 'row', gap: 10 },
  whatsappBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#16A34A',
    paddingVertical: 11,
    borderRadius: 12,
  },
  whatsappBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  copyLinkBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingVertical: 11,
    borderRadius: 12,
  },
  copyLinkBtnText: { color: '#7C3AED', fontWeight: '800', fontSize: 13 },
  policyNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 10,
  },
  policyNoticeText: { flex: 1, fontSize: 11.5, color: '#92400E', fontWeight: '600' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#EDE9FE',
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 9,
  },
  tabBtnActive: { backgroundColor: '#7C3AED' },
  tabText: { fontSize: 12, fontWeight: '700', color: '#64748B' },
  tabTextActive: { color: '#FFFFFF' },
  sectionWrap: { gap: 10 },
  levelCard: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E9E5F5',
    overflow: 'hidden',
  },
  levelCardHeader: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  levelBadge: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelBadgeText: { fontSize: 13, fontWeight: '900', color: '#7C3AED' },
  levelMainInfo: { flex: 1 },
  levelTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  levelName: { fontSize: 14, fontWeight: '800', color: '#211A35' },
  levelBonusRate: { fontSize: 11.5, fontWeight: '700', color: '#7C3AED' },
  levelSubInfo: { fontSize: 11.5, color: '#716A80', marginTop: 2 },
  expandedContent: { borderTopWidth: 1, borderTopColor: '#F1EEF9', padding: 12, gap: 8 },
  emptyNoticeBox: { backgroundColor: '#F8F7FC', borderRadius: 10, padding: 12 },
  emptyNoticeText: { fontSize: 12, color: '#64748B', textAlign: 'center', lineHeight: 18 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8F7FC',
    padding: 10,
    borderRadius: 10,
  },
  memberName: { fontSize: 13, fontWeight: '700', color: '#1E293B' },
  memberMeta: { fontSize: 11, color: '#64748B', marginTop: 1 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  statusActive: { backgroundColor: '#DCFCE7' },
  statusPending: { backgroundColor: '#FEF3C7' },
  statusPillText: { fontSize: 10, fontWeight: '800' },
  statusActiveText: { color: '#15803D' },
  statusPendingText: { color: '#B45309' },
  treeNodeWrap: { marginTop: 6 },
  treeNodeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E9E5F5',
    borderRadius: 12,
    padding: 11,
  },
  treeNodeLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  treeLeafDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#CBD5E1', marginHorizontal: 4 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E9E5F5',
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: { fontSize: 14, fontWeight: '800', color: '#1E293B' },
  rulesCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E9E5F5',
    padding: 14,
    gap: 6,
  },
  rulesHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  rulesTitle: { fontSize: 14, fontWeight: '800', color: '#211A35' },
  ruleLine: { fontSize: 12, color: '#475569', lineHeight: 18 },
  subSectionTitle: { fontSize: 13.5, fontWeight: '800', color: '#211A35', marginTop: 4 },
  rewardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E9E5F5',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  rewardPts: { fontSize: 13.5, fontWeight: '900', color: '#16A34A' },
});
