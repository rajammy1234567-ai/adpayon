import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import { Award, CheckCircle2, ExternalLink, Flame, Share2, Upload } from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { Button } from '../../components/ui/Button';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { appAlert } from '../../utils/feedback';
import {
  getSocialMediaDashboardApi,
  resubmitSocialMediaProofApi,
  submitSocialMediaProofApi,
  updateSocialHandlesApi,
  uploadProofImageApi,
} from '../../services/api/newFeatures.api';
import { useWalletStore } from '../../store/walletStore';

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
  const bottomSpacing = useScreenBottomSpacing(56);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [featureEnabled, setFeatureEnabled] = useState(true);
  const [profile, setProfile] = useState<any>({
    handles: {},
    currentStreakDays: 0,
    longestStreakDays: 0,
    totalApproved: 0,
    totalPointsEarned: 0,
    badges: [],
  });
  const [tasks, setTasks] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);

  // Handle modal
  const [showHandlesModal, setShowHandlesModal] = useState(false);
  const [instagram, setInstagram] = useState('');
  const [youtube, setYoutube] = useState('');
  const [facebook, setFacebook] = useState('');

  // Proof submission / resubmission modal
  const { fetchSummary, fetchTransactions } = useWalletStore();
  const [selectedTask, setSelectedTask] = useState<any | null>(null);
  const [resubmitTarget, setResubmitTarget] = useState<any | null>(null);
  const [socialHandle, setSocialHandle] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [proofImageUrl, setProofImageUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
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
      setInstagram(data?.profile?.handles?.instagram || '');
      setYoutube(data?.profile?.handles?.youtube || '');
      setFacebook(data?.profile?.handles?.facebook || '');
    } catch (err: any) {
      appAlert('Social Media Hub', err?.message || 'Unable to load social media tasks.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [])
  );

  const handleSaveHandles = async () => {
    try {
      await updateSocialHandlesApi({ instagram, youtube, facebook });
      setShowHandlesModal(false);
      await loadData();
      appAlert('Saved', 'Social profile handles updated.');
    } catch (err: any) {
      appAlert('Error', err?.message || 'Failed to update handles.');
    }
  };

  const openSubmitModal = (task: any) => {
    setResubmitTarget(null);
    setSelectedTask(task);
    const key = String(task.platform || '').toLowerCase();
    setSocialHandle(profile?.handles?.[key] || instagram || youtube || '');
    setProofUrl('');
    setProofImageUrl('');
    setNotes('');
  };

  const openResubmitModal = (submission: any) => {
    setSelectedTask({ id: submission.taskId, title: submission.taskTitle });
    setResubmitTarget(submission);
    setSocialHandle(submission.socialHandle || '');
    setProofUrl(submission.proofUrl || '');
    setProofImageUrl(submission.proofImageUrl || '');
    setNotes('');
  };

  const handlePickAndUploadProof = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      appAlert('Permission Required', 'Allow gallery access to upload proof screenshots.');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setUploading(true);
    try {
      const uploaded = await uploadProofImageApi({
        uri: asset.uri,
        name: asset.fileName || 'social-proof.jpg',
        type: asset.mimeType || 'image/jpeg',
      });
      setProofImageUrl(uploaded.url);
    } catch (err: any) {
      appAlert('Upload Failed', err?.message || 'Unable to upload proof image.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitProof = async () => {
    if (!selectedTask) return;
    setSubmitting(true);
    try {
      if (resubmitTarget?.id) {
        await resubmitSocialMediaProofApi(resubmitTarget.id, {
          socialHandle: socialHandle.trim(),
          proofUrl: proofUrl.trim(),
          proofImageUrl: proofImageUrl.trim(),
          notes: notes.trim(),
        });
      } else {
        await submitSocialMediaProofApi({
          taskId: selectedTask.id,
          socialHandle: socialHandle.trim(),
          proofUrl: proofUrl.trim(),
          proofImageUrl: proofImageUrl.trim(),
          notes: notes.trim(),
        });
      }
      setSelectedTask(null);
      setResubmitTarget(null);
      await loadData();
      appAlert('Submitted / Under Review', 'Your proof is submitted for admin verification.');
    } catch (err: any) {
      appAlert('Submission Failed', err?.message || 'Please check required proof fields.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header title="Social Media Dept" subtitle="Verified social growth rewards & streaks" />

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
        {/* Purple Summary Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View>
              <Text style={styles.heroEyebrow}>SOCIAL CREATOR PROGRESS</Text>
              <Text style={styles.heroTitle}>{profile.totalPointsEarned || 0} PTS Earned</Text>
            </View>
            <TouchableOpacity style={styles.handleBtn} onPress={() => setShowHandlesModal(true)}>
              <Text style={styles.handleBtnText}>My Handles</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.statsStrip}>
            <View style={styles.statBox}>
              <Flame size={16} color="#FACC15" />
              <Text style={styles.statNum}>{profile.currentStreakDays || 0}d</Text>
              <Text style={styles.statLbl}>Streak</Text>
            </View>
            <View style={styles.statBox}>
              <CheckCircle2 size={16} color="#34D399" />
              <Text style={styles.statNum}>{profile.totalApproved || 0}</Text>
              <Text style={styles.statLbl}>Verified</Text>
            </View>
            <View style={styles.statBox}>
              <Award size={16} color="#FACC15" />
              <Text style={styles.statNum}>{(profile.badges || []).length}</Text>
              <Text style={styles.statLbl}>Badges</Text>
            </View>
          </View>

          {Array.isArray(profile.badges) && profile.badges.length > 0 && (
            <View style={styles.badgeRow}>
              {profile.badges.map((b: string) => (
                <View key={b} style={styles.badgeChip}>
                  <Text style={styles.badgeChipText}>{b.replace(/_/g, ' ')}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {!featureEnabled && (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeText}>Social Media Department is currently paused by Admin.</Text>
          </View>
        )}

        <Text style={styles.sectionHeading}>Active Campaigns & Tasks</Text>
        {loading ? (
          <ActivityIndicator size="large" color="#7C3AED" style={{ marginVertical: 24 }} />
        ) : tasks.length === 0 ? (
          <View style={styles.emptyCard}>
            <Share2 size={28} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No active social tasks yet</Text>
            <Text style={styles.emptySub}>Check back soon for verified ADPAYON campaigns.</Text>
          </View>
        ) : (
          tasks.map((t) => (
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
                      ? 'Demo Practice'
                      : `+${t.rewardPoints} PTS`}
                  </Text>
                </View>
              </View>
              <Text style={styles.taskTitle}>{t.title}</Text>
              {t.instructions ? <Text style={styles.taskDesc}>{t.instructions}</Text> : null}
              {t.hashtags?.length > 0 && (
                <Text style={styles.hashtagText}>{t.hashtags.join('  ')}</Text>
              )}
              <View style={styles.taskActions}>
                <TouchableOpacity
                  style={styles.openLinkBtn}
                  onPress={() => Linking.openURL(t.targetUrl).catch(() => {})}
                >
                  <ExternalLink size={14} color="#7C3AED" />
                  <Text style={styles.openLinkText}>Open Page</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={!t.canSubmit}
                  style={[styles.submitTaskBtn, !t.canSubmit && styles.disabledBtn]}
                  onPress={() => openSubmitModal(t)}
                >
                  <Text style={styles.submitTaskBtnText}>
                    {t.latestSubmissionStatus === 'PENDING' || t.latestSubmissionStatus === 'RESUBMITTED'
                      ? 'Submitted / Under Review'
                      : t.latestSubmissionStatus === 'APPROVED'
                      ? 'Approved'
                      : t.canSubmit
                      ? 'Submit Proof'
                      : formatSubmissionStatusLabel(t.latestSubmissionStatus)}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}

        <Text style={styles.sectionHeading}>My Submissions</Text>
        {submissions.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptySub}>Submit proof for a task above to track verification status.</Text>
          </View>
        ) : (
          submissions.map((s) => {
            const canResubmit =
              s.status === 'RESUBMISSION_REQUESTED' || s.status === 'REJECTED';
            return (
              <View key={s.id} style={styles.subRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.subTitle}>{s.taskTitle}</Text>
                  <Text style={styles.subMeta}>
                    Handle: {s.socialHandle || 'N/A'} • Submitted{' '}
                    {new Date(s.createdAt).toLocaleDateString()}
                  </Text>
                  {s.resubmissionRequestedReason ? (
                    <Text style={styles.resubmitText}>
                      Resubmission Note: {s.resubmissionRequestedReason}
                    </Text>
                  ) : null}
                  {s.rejectionReason ? (
                    <Text style={styles.rejectText}>{s.rejectionReason}</Text>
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
                <View
                  style={[
                    styles.statusPill,
                    s.status === 'APPROVED' && styles.statusApproved,
                    (s.status === 'PENDING' || s.status === 'RESUBMITTED') && styles.statusPending,
                    (s.status === 'REJECTED' || s.status === 'RESUBMISSION_REQUESTED') &&
                      styles.statusRejected,
                  ]}
                >
                  <Text style={styles.statusPillText}>{formatSubmissionStatusLabel(s.status)}</Text>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Handles Modal */}
      <Modal visible={showHandlesModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Saved Social Handles</Text>
            <TextInput
              placeholder="Instagram handle (@username)"
              value={instagram}
              onChangeText={setInstagram}
              style={styles.input}
            />
            <TextInput
              placeholder="YouTube channel name / handle"
              value={youtube}
              onChangeText={setYoutube}
              style={styles.input}
            />
            <TextInput
              placeholder="Facebook profile name"
              value={facebook}
              onChangeText={setFacebook}
              style={styles.input}
            />
            <View style={styles.modalBtns}>
              <Button title="Cancel" variant="outline" onPress={() => setShowHandlesModal(false)} style={{ flex: 1 }} />
              <Button title="Save Handles" onPress={handleSaveHandles} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Submit Proof Modal */}
      <Modal visible={Boolean(selectedTask)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{selectedTask?.title}</Text>
            <TextInput
              placeholder="Your Social Handle / Username *"
              value={socialHandle}
              onChangeText={setSocialHandle}
              style={styles.input}
            />
            <TextInput
              placeholder="Post / Profile Link (optional)"
              value={proofUrl}
              onChangeText={setProofUrl}
              style={styles.input}
            />
            <TouchableOpacity style={styles.uploadBox} onPress={handlePickAndUploadProof} disabled={uploading}>
              <Upload size={18} color="#7C3AED" />
              <Text style={styles.uploadText}>
                {uploading
                  ? 'Uploading Screenshot...'
                  : proofImageUrl
                  ? 'Screenshot Uploaded ✓ (Tap to replace)'
                  : 'Upload Proof Screenshot *'}
              </Text>
            </TouchableOpacity>
            <TextInput
              placeholder="Optional notes for verifier"
              value={notes}
              onChangeText={setNotes}
              style={styles.input}
            />
            <View style={styles.modalBtns}>
              <Button title="Cancel" variant="outline" onPress={() => setSelectedTask(null)} style={{ flex: 1 }} />
              <Button
                title={submitting ? 'Submitting...' : 'Submit Proof'}
                onPress={handleSubmitProof}
                disabled={submitting || uploading}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  scroll: { padding: 16, gap: 14 },
  heroCard: {
    backgroundColor: '#7C3AED',
    borderRadius: 20,
    padding: 18,
    gap: 14,
  },
  heroTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroEyebrow: { fontSize: 10, fontWeight: '800', color: '#FACC15', letterSpacing: 1 },
  heroTitle: { fontSize: 22, fontWeight: '900', color: '#FFFFFF', marginTop: 2 },
  handleBtn: { backgroundColor: 'rgba(255,255,255,0.18)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12 },
  handleBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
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
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badgeChip: { backgroundColor: '#FACC15', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  badgeChipText: { color: '#211A35', fontSize: 10, fontWeight: '800' },
  sectionHeading: { fontSize: 16, fontWeight: '800', color: '#211A35', marginTop: 4 },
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
  taskTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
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
  },
  disabledBtn: { backgroundColor: '#94A3B8' },
  submitTaskBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
  subRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  subTitle: { fontSize: 13.5, fontWeight: '700', color: '#211A35' },
  subMeta: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  resubmitText: { fontSize: 11.5, color: '#B45309', marginTop: 3, fontWeight: '600' },
  rejectText: { fontSize: 11.5, color: '#DC2626', marginTop: 2 },
  resubmitBtn: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: '#7C3AED',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  resubmitBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  statusPill: { backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  statusApproved: { backgroundColor: '#DCFCE7' },
  statusPending: { backgroundColor: '#FEF3C7' },
  statusRejected: { backgroundColor: '#FEE2E2' },
  statusPillText: { fontSize: 10.5, fontWeight: '800', color: '#1E293B' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#0F172A',
  },
  uploadBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#7C3AED',
    borderRadius: 12,
    padding: 14,
    backgroundColor: '#FAF5FF',
  },
  uploadText: { color: '#7C3AED', fontWeight: '700', fontSize: 13 },
  modalBtns: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
