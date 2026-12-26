import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
  Award,
  Briefcase,
  CheckCircle2,
  ExternalLink,
  Flame,
  Image as ImageIcon,
  Link as LinkIcon,
  Megaphone,
  Share2,
  Sparkles,
} from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { Button } from '../../components/ui/Button';
import { ProofImagePicker } from '../../components/ui/ProofImagePicker';
import { BusinessPromotionSection } from '../../components/business/BusinessPromotionSection';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { appAlert } from '../../utils/feedback';
import {
  getSocialMediaDashboardApi,
  resolveMobileMediaUrl,
  resubmitSocialMediaProofApi,
  submitSocialMediaProofApi,
} from '../../services/api/newFeatures.api';
import { useWalletStore } from '../../store/walletStore';

type MainTab = 'EARN' | 'PROMOTE' | 'CAMPAIGNS';
type TaskFilter =
  | 'ALL'
  | 'INSTAGRAM'
  | 'YOUTUBE'
  | 'FACEBOOK'
  | 'TWITTER_X'
  | 'TELEGRAM'
  | 'WHATSAPP'
  | 'VIDEO_REEL';

const TASK_FILTERS: Array<{ key: TaskFilter; label: string }> = [
  { key: 'ALL', label: 'All' },
  { key: 'INSTAGRAM', label: 'Instagram' },
  { key: 'YOUTUBE', label: 'YouTube' },
  { key: 'FACEBOOK', label: 'Facebook' },
  { key: 'TWITTER_X', label: 'X / Twitter' },
  { key: 'TELEGRAM', label: 'Telegram' },
  { key: 'WHATSAPP', label: 'WhatsApp' },
  { key: 'VIDEO_REEL', label: 'Reels / Video' },
];

const BADGE_TIERS = [
  { key: 'FIRST_SOCIAL_PROOF', label: 'First Proof', targetApproved: 1 },
  { key: 'SOCIAL_CREATOR_5', label: 'Creator (5)', targetApproved: 5 },
  { key: 'BRAND_AMBASSADOR_10', label: 'Ambassador (10)', targetApproved: 10 },
];

function getIstDateKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value || '0000';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

const formatSubmissionStatusLabel = (status?: string): string => {
  switch (String(status || '').toUpperCase()) {
    case 'PENDING':
    case 'RESUBMITTED':
      return 'Submitted / Under Review';
    case 'RESUBMISSION_REQUESTED':
      return 'Resubmission Requested';
    case 'APPROVED':
      return 'Approved';
    case 'REJECTED':
      return 'Rejected';
    default:
      return String(status || 'Submitted');
  }
};

export const SocialMediaScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const bottomSpacing = useScreenBottomSpacing(56);
  const { fetchSummary, fetchTransactions } = useWalletStore();

  const [mainTab, setMainTab] = useState<MainTab>('EARN');
  const [categoryFilter, setCategoryFilter] = useState<TaskFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [featureEnabled, setFeatureEnabled] = useState(true);
  const [profile, setProfile] = useState<any>({
    currentStreakDays: 0,
    longestStreakDays: 0,
    totalApproved: 0,
    totalSubmitted: 0,
    totalPointsEarned: 0,
    badges: [],
  });
  const [tasks, setTasks] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);

  // Direct screenshot & post-link proof submission / resubmission modal
  const [selectedTask, setSelectedTask] = useState<any | null>(null);
  const [resubmitTarget, setResubmitTarget] = useState<any | null>(null);
  const [proofUrl, setProofUrl] = useState('');
  const [proofImageUrl, setProofImageUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [data] = await Promise.all([
        getSocialMediaDashboardApi(),
        fetchSummary().catch(() => {}),
        fetchTransactions().catch(() => {}),
      ]);
      setFeatureEnabled(data?.featureEnabled !== false);
      setProfile(data?.profile || {});
      setTasks(data?.tasks || []);
      setSubmissions(data?.submissions || []);
    } catch (err: any) {
      appAlert('Social Media Hub', err?.message || 'Unable to load social media tasks.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchSummary, fetchTransactions]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const todayCompletedCount = useMemo(() => {
    const todayKey = getIstDateKey(new Date());
    return submissions.filter((s) => {
      if (!s?.createdAt) return false;
      const isToday = getIstDateKey(s.createdAt) === todayKey;
      const st = String(s.status || '').toUpperCase();
      return isToday && (st === 'APPROVED' || st === 'PENDING' || st === 'RESUBMITTED');
    }).length;
  }, [submissions]);

  const badgeProgress = useMemo(() => {
    const approved = Number(profile?.totalApproved || 0);
    const earnedSet = new Set<string>(Array.isArray(profile?.badges) ? profile.badges : []);
    const nextTier =
      BADGE_TIERS.find((t) => approved < t.targetApproved && !earnedSet.has(t.key)) ||
      BADGE_TIERS[BADGE_TIERS.length - 1];
    const unlockedAll = approved >= BADGE_TIERS[BADGE_TIERS.length - 1].targetApproved;
    const ratio = unlockedAll
      ? 1
      : Math.min(1, Math.max(0, approved / Math.max(1, nextTier.targetApproved)));
    return { approved, earnedSet, nextTier, unlockedAll, ratio };
  }, [profile]);

  const filteredTasks = useMemo(() => {
    if (categoryFilter === 'ALL') return tasks;
    if (categoryFilter === 'VIDEO_REEL') {
      return tasks.filter((t) => t.actionType === 'VIDEO_REEL' || t.platform === 'YOUTUBE');
    }
    return tasks.filter((t) => String(t.platform || '').toUpperCase() === categoryFilter);
  }, [tasks, categoryFilter]);

  const openSubmitModal = (task: any) => {
    setResubmitTarget(null);
    setSelectedTask(task);
    setProofUrl('');
    setProofImageUrl('');
    setNotes('');
  };

  const openResubmitModal = (submission: any) => {
    const matchingTask = tasks.find((t) => t.id === submission.taskId);
    setSelectedTask(
      matchingTask || {
        id: submission.taskId,
        title: submission.taskTitle,
        requiresProofScreenshot: true,
        requiresProofUrl: false,
        requiresHandle: false,
      }
    );
    setResubmitTarget(submission);
    setProofUrl(submission.proofUrl || '');
    setProofImageUrl(submission.proofImageUrl || '');
    setNotes('');
  };

  const handleSubmitProof = async () => {
    if (!selectedTask) return;
    const cleanUrl = proofUrl.trim();
    const cleanImg = proofImageUrl.trim();
    if (selectedTask.requiresProofScreenshot !== false && !cleanImg) {
      appAlert('Screenshot Required', 'Please upload a screenshot proof image before submitting.');
      return;
    }
    if (selectedTask.requiresProofUrl && !cleanUrl) {
      appAlert('Post Link Required', 'Please paste the post or activity URL for this task.');
      return;
    }
    if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
      appAlert('Invalid Link', 'Post link must start with http:// or https://.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        taskId: selectedTask.id,
        ...(selectedTask.requiresHandle ? { socialHandle: 'direct-proof' } : {}),
        proofUrl: cleanUrl,
        proofImageUrl: cleanImg,
        notes: notes.trim(),
      };
      if (resubmitTarget?.id) {
        await resubmitSocialMediaProofApi(resubmitTarget.id, payload);
      } else {
        await submitSocialMediaProofApi(payload);
      }
      setSelectedTask(null);
      setResubmitTarget(null);
      await loadData();
      appAlert('Submitted / Under Review', 'Your proof has been queued for Admin verification.');
    } catch (err: any) {
      appAlert('Submission Failed', err?.message || 'Please check your proof screenshot or URL.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.container}>
      <Header
        title="Social Media Dept"
        subtitle="Earn points, promote your business & track campaigns"
      />

      {/* Three Primary Department Tabs */}
      <View style={styles.mainTabsWrap}>
        <TouchableOpacity
          style={[styles.mainTabBtn, mainTab === 'EARN' && styles.mainTabBtnActive]}
          onPress={() => setMainTab('EARN')}
        >
          <Sparkles size={14} color={mainTab === 'EARN' ? '#FFFFFF' : '#5B21B6'} />
          <Text style={[styles.mainTabTxt, mainTab === 'EARN' && styles.mainTabTxtActive]}>
            Earn Points
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.mainTabBtn, mainTab === 'PROMOTE' && styles.mainTabBtnActive]}
          onPress={() => setMainTab('PROMOTE')}
        >
          <Briefcase size={14} color={mainTab === 'PROMOTE' ? '#FFFFFF' : '#5B21B6'} />
          <Text style={[styles.mainTabTxt, mainTab === 'PROMOTE' && styles.mainTabTxtActive]}>
            Promote Business
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.mainTabBtn, mainTab === 'CAMPAIGNS' && styles.mainTabBtnActive]}
          onPress={() => setMainTab('CAMPAIGNS')}
        >
          <Megaphone size={14} color={mainTab === 'CAMPAIGNS' ? '#FFFFFF' : '#5B21B6'} />
          <Text style={[styles.mainTabTxt, mainTab === 'CAMPAIGNS' && styles.mainTabTxtActive]}>
            My Campaigns
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpacing }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
            tintColor="#7C3AED"
          />
        }
      >
        {mainTab === 'EARN' ? (
          <>
            {/* Purple-and-Gold Creator Summary & Badge Progression */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View>
                  <Text style={styles.heroEyebrow}>SOCIAL CREATOR PROGRESS</Text>
                  <Text style={styles.heroTitle}>{profile.totalPointsEarned || 0} PTS Earned</Text>
                </View>
                <View style={styles.verifiedPill}>
                  <CheckCircle2 size={13} color="#FACC15" />
                  <Text style={styles.verifiedPillTxt}>{profile.totalApproved || 0} Approved</Text>
                </View>
              </View>

              <View style={styles.statsStrip}>
                <View style={styles.statBox}>
                  <Flame size={16} color="#FACC15" />
                  <Text style={styles.statNum}>{profile.currentStreakDays || 0}d</Text>
                  <Text style={styles.statLbl}>Daily Streak</Text>
                </View>
                <View style={styles.statBox}>
                  <CheckCircle2 size={16} color="#34D399" />
                  <Text style={styles.statNum}>{todayCompletedCount}</Text>
                  <Text style={styles.statLbl}>Today&apos;s Tasks</Text>
                </View>
                <View style={styles.statBox}>
                  <Award size={16} color="#FACC15" />
                  <Text style={styles.statNum}>{(profile.badges || []).length}</Text>
                  <Text style={styles.statLbl}>Badges</Text>
                </View>
              </View>

              {/* Badge Progression Meter */}
              <View style={styles.progressBox}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressTitle}>
                    {badgeProgress.unlockedAll
                      ? 'Brand Ambassador Badge Unlocked ✓'
                      : `Next Badge: ${badgeProgress.nextTier.label}`}
                  </Text>
                  <Text style={styles.progressCount}>
                    {badgeProgress.approved}/{badgeProgress.nextTier.targetApproved} verified
                  </Text>
                </View>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${Math.round(badgeProgress.ratio * 100)}%` },
                    ]}
                  />
                </View>
              </View>

              {Array.isArray(profile.badges) && profile.badges.length > 0 ? (
                <View style={styles.badgeRow}>
                  {profile.badges.map((b: string) => (
                    <View key={b} style={styles.badgeChip}>
                      <Text style={styles.badgeChipText}>{b.replace(/_/g, ' ')}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>

            {!featureEnabled ? (
              <View style={styles.noticeCard}>
                <Text style={styles.noticeText}>
                  Social Media Department is currently paused by Administrator settings.
                </Text>
              </View>
            ) : null}

            {/* Category Filters */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {TASK_FILTERS.map((f) => {
                const active = categoryFilter === f.key;
                return (
                  <TouchableOpacity
                    key={f.key}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                    onPress={() => setCategoryFilter(f.key)}
                  >
                    <Text style={[styles.filterChipTxt, active && styles.filterChipTxtActive]}>
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.sectionHeading}>
              Social Media Tasks ({filteredTasks.length})
            </Text>

            {loading ? (
              <ActivityIndicator size="large" color="#7C3AED" style={{ marginVertical: 24 }} />
            ) : filteredTasks.length === 0 ? (
              <View style={styles.emptyCard}>
                <Share2 size={28} color="#94A3B8" />
                <Text style={styles.emptyTitle}>No matching social tasks</Text>
                <Text style={styles.emptySub}>
                  {categoryFilter === 'ALL'
                    ? 'Check back soon for Admin-published social media tasks.'
                    : 'No active tasks in this category right now. Try selecting All.'}
                </Text>
              </View>
            ) : (
              filteredTasks.map((t) => {
                const st = String(t.latestSubmissionStatus || '').toUpperCase();
                const isResubmit = st === 'RESUBMISSION_REQUESTED' || st === 'REJECTED';
                const matchingSub = submissions.find((s) => s.taskId === t.id);

                return (
                  <View key={t.id} style={styles.taskCard}>
                    <View style={styles.taskTop}>
                      <View style={styles.platformTag}>
                        <Text style={styles.platformTagText}>
                          {t.platform} • {t.actionType}
                        </Text>
                      </View>
                      <View style={styles.ptsBadge}>
                        <Text style={styles.ptsBadgeText}>
                          {t.isFundedReward === false || Number(t.rewardPoints || 0) <= 0
                            ? 'Demo Practice • 0 PTS'
                            : `+${t.rewardPoints} PTS`}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.taskTitle}>{t.title}</Text>
                    {t.instructions ? <Text style={styles.taskDesc}>{t.instructions}</Text> : null}
                    {t.hashtags?.length > 0 ? (
                      <Text style={styles.hashtagText}>{t.hashtags.join('  ')}</Text>
                    ) : null}

                    <View style={styles.taskActions}>
                      <TouchableOpacity
                        style={styles.openLinkBtn}
                        onPress={() => Linking.openURL(t.targetUrl).catch(() => {})}
                      >
                        <ExternalLink size={14} color="#7C3AED" />
                        <Text style={styles.openLinkText}>Open Link</Text>
                      </TouchableOpacity>
                      {isResubmit && matchingSub ? (
                        <TouchableOpacity
                          style={styles.submitTaskBtn}
                          onPress={() => openResubmitModal(matchingSub)}
                        >
                          <Text style={styles.submitTaskBtnText}>Resubmit Proof</Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          disabled={!t.canSubmit}
                          style={[styles.submitTaskBtn, !t.canSubmit && styles.disabledBtn]}
                          onPress={() => openSubmitModal(t)}
                        >
                          <Text style={styles.submitTaskBtnText}>
                            {st === 'PENDING' || st === 'RESUBMITTED'
                              ? 'Submitted / Under Review'
                              : st === 'APPROVED'
                              ? 'Approved ✓'
                              : t.canSubmit
                              ? 'Submit Proof'
                              : formatSubmissionStatusLabel(st)}
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })
            )}

            <Text style={styles.sectionHeading}>My Submissions ({submissions.length})</Text>
            {submissions.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptySub}>
                  Upload a screenshot or post link on a task above to track Admin review status here.
                </Text>
              </View>
            ) : (
              submissions.map((s) => {
                const canResubmit =
                  s.status === 'RESUBMISSION_REQUESTED' || s.status === 'REJECTED';
                return (
                  <View key={s.id} style={styles.subCard}>
                    <View style={styles.subTopRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.subTitle}>{s.taskTitle}</Text>
                        <Text style={styles.subMeta}>
                          {s.platform || 'SOCIAL'} • Submitted{' '}
                          {new Date(s.createdAt).toLocaleString()}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.statusPill,
                          s.status === 'APPROVED' && styles.statusApproved,
                          (s.status === 'PENDING' || s.status === 'RESUBMITTED') &&
                            styles.statusPending,
                          (s.status === 'REJECTED' || s.status === 'RESUBMISSION_REQUESTED') &&
                            styles.statusRejected,
                        ]}
                      >
                        <Text style={styles.statusPillText}>
                          {formatSubmissionStatusLabel(s.status)}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.subProofMetaRow}>
                      {s.proofImageUrl ? (
                        <View style={styles.metaChip}>
                          <ImageIcon size={12} color="#5B21B6" />
                          <Text style={styles.metaChipTxt}>Screenshot Attached</Text>
                        </View>
                      ) : null}
                      {s.proofUrl ? (
                        <TouchableOpacity
                          style={styles.metaChip}
                          onPress={() => Linking.openURL(s.proofUrl).catch(() => {})}
                        >
                          <LinkIcon size={12} color="#5B21B6" />
                          <Text style={styles.metaChipTxt}>View Post Link</Text>
                        </TouchableOpacity>
                      ) : null}
                      {s.status === 'APPROVED' && Number(s.rewardPointsGranted || 0) > 0 ? (
                        <View style={styles.creditedChip}>
                          <Text style={styles.creditedChipTxt}>
                            +{s.rewardPointsGranted} PTS Credited
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {s.resubmissionRequestedReason ? (
                      <Text style={styles.resubmitText}>
                        Resubmission Note: {s.resubmissionRequestedReason}
                      </Text>
                    ) : null}
                    {s.rejectionReason ? (
                      <Text style={styles.rejectText}>Rejection Reason: {s.rejectionReason}</Text>
                    ) : null}
                    {canResubmit ? (
                      <TouchableOpacity
                        style={styles.resubmitBtn}
                        onPress={() => openResubmitModal(s)}
                      >
                        <Text style={styles.resubmitBtnText}>Resubmit Proof</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })
            )}
            <NativeFeedAd screenName="SocialMedia" placement="socialMediaNative" />
          </>
        ) : mainTab === 'PROMOTE' ? (
          <BusinessPromotionSection
            mode="PROMOTE"
            onNavigateCampaigns={() => setMainTab('CAMPAIGNS')}
          />
        ) : (
          <BusinessPromotionSection
            mode="CAMPAIGNS"
            onNavigatePromote={() => setMainTab('PROMOTE')}
          />
        )}
      </ScrollView>

      {/* Direct Screenshot & Post-Link Proof Submission Modal (No Handle / Account Linking) */}
      <Modal visible={Boolean(selectedTask)} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.modalBackdrop, { paddingBottom: Math.max(insets.bottom, 20) }]}
        >
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingBottom: Platform.OS === 'android' ? 8 : 0 }}
            >
              <Text style={styles.modalTitle}>
                {resubmitTarget ? `Resubmit: ${selectedTask?.title}` : selectedTask?.title}
              </Text>
              <Text style={styles.modalSub}>
                Upload your completion screenshot directly. No social account linking or password is ever required.
              </Text>

              <ProofImagePicker
                key={`${selectedTask?.id || 'none'}-${resubmitTarget?.id || 'new'}`}
                label={
                  selectedTask?.requiresProofScreenshot === false
                    ? 'Proof Screenshot (Optional)'
                    : 'Proof Screenshot *'
                }
                initialProofUrl={
                  proofImageUrl ? resolveMobileMediaUrl(proofImageUrl) : undefined
                }
                onProofUploaded={(proof) => setProofImageUrl(proof?.url || '')}
              />

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>
                  {selectedTask?.requiresProofUrl
                    ? 'Post / Activity Link *'
                    : 'Post / Activity Link (Optional)'}
                </Text>
                <TextInput
                  placeholder="https://instagram.com/p/... or share URL"
                  placeholderTextColor="#94A3B8"
                  value={proofUrl}
                  onChangeText={setProofUrl}
                  autoCapitalize="none"
                  keyboardType="url"
                  style={styles.input}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Notes for Reviewer (Optional)</Text>
                <TextInput
                  placeholder="Any helpful context for Admin review"
                  placeholderTextColor="#94A3B8"
                  value={notes}
                  onChangeText={setNotes}
                  style={styles.input}
                />
              </View>

              <View style={styles.modalBtns}>
                <Button
                  title="Cancel"
                  variant="outline"
                  onPress={() => {
                    setSelectedTask(null);
                    setResubmitTarget(null);
                  }}
                  style={{ flex: 1 }}
                />
                <Button
                  title={submitting ? 'Submitting...' : 'Submit Proof'}
                  onPress={handleSubmitProof}
                  disabled={submitting}
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  mainTabsWrap: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 6,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EDE9FE',
  },
  mainTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  mainTabBtnActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  mainTabTxt: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#5B21B6',
  },
  mainTabTxtActive: {
    color: '#FFFFFF',
  },
  scroll: { padding: 16, gap: 14 },
  heroCard: {
    backgroundColor: '#5B21B6',
    borderRadius: 20,
    padding: 18,
    gap: 12,
  },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heroEyebrow: { fontSize: 10, fontWeight: '800', color: '#FACC15', letterSpacing: 1 },
  heroTitle: { fontSize: 22, fontWeight: '900', color: '#FFFFFF', marginTop: 2 },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(15, 10, 40, 0.35)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(250, 204, 21, 0.45)',
  },
  verifiedPillTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  statsStrip: { flexDirection: 'row', gap: 10 },
  statBox: {
    flex: 1,
    backgroundColor: 'rgba(15, 10, 40, 0.28)',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    gap: 2,
  },
  statNum: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
  statLbl: { color: '#E2E8F0', fontSize: 11 },
  progressBox: {
    backgroundColor: 'rgba(15, 10, 40, 0.26)',
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  progressHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressTitle: { color: '#FEF08A', fontSize: 11.5, fontWeight: '800' },
  progressCount: { color: '#E2E8F0', fontSize: 11, fontWeight: '700' },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: '#FACC15',
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badgeChip: { backgroundColor: '#FACC15', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  badgeChipText: { color: '#211A35', fontSize: 10, fontWeight: '800' },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  filterChipActive: { backgroundColor: '#5B21B6', borderColor: '#5B21B6' },
  filterChipTxt: { color: '#5B21B6', fontSize: 12, fontWeight: '700' },
  filterChipTxtActive: { color: '#FFFFFF' },
  sectionHeading: { fontSize: 16, fontWeight: '800', color: '#211A35', marginTop: 2 },
  noticeCard: { backgroundColor: '#FEF3C7', padding: 12, borderRadius: 12 },
  noticeText: { color: '#92400E', fontSize: 12, fontWeight: '600' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#211A35' },
  emptySub: { fontSize: 12.5, color: '#64748B', textAlign: 'center' },
  taskCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  taskTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  platformTag: { backgroundColor: '#F3E8FF', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  platformTagText: { color: '#7C3AED', fontSize: 11, fontWeight: '800' },
  ptsBadge: { backgroundColor: '#FEF9C3', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  ptsBadgeText: { color: '#A16207', fontSize: 11.5, fontWeight: '800' },
  taskTitle: { fontSize: 15, fontWeight: '800', color: '#211A35' },
  taskDesc: { fontSize: 12.5, color: '#475569' },
  hashtagText: { fontSize: 11.5, color: '#7C3AED', fontWeight: '600' },
  taskActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  openLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  openLinkText: { color: '#7C3AED', fontWeight: '700', fontSize: 12.5 },
  submitTaskBtn: {
    flex: 1,
    backgroundColor: '#7C3AED',
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: { backgroundColor: '#94A3B8' },
  submitTaskBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
  subCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 13,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  subTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  subTitle: { fontSize: 13.5, fontWeight: '800', color: '#211A35' },
  subMeta: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  subProofMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5F3FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  metaChipTxt: { fontSize: 11, fontWeight: '700', color: '#5B21B6' },
  creditedChip: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  creditedChipTxt: { fontSize: 11, fontWeight: '800', color: '#166534' },
  resubmitText: { fontSize: 11.5, color: '#B45309', fontWeight: '600' },
  rejectText: { fontSize: 11.5, color: '#DC2626', fontWeight: '600' },
  resubmitBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#7C3AED',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  resubmitBtnText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  statusPill: { backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  statusApproved: { backgroundColor: '#DCFCE7' },
  statusPending: { backgroundColor: '#FEF3C7' },
  statusRejected: { backgroundColor: '#FEE2E2' },
  statusPillText: { fontSize: 10.5, fontWeight: '800', color: '#1E293B' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, maxHeight: '88%' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
  modalSub: { fontSize: 12.5, color: '#64748B', lineHeight: 18 },
  fieldGroup: { gap: 4 },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#334155' },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#0F172A',
  },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
