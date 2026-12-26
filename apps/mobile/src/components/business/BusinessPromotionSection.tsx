import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Briefcase, Megaphone, Plus, ShieldCheck } from 'lucide-react-native';
import { Button } from '../ui/Button';
import { appAlert } from '../../utils/feedback';
import { getPublicAppConfigApi } from '../../services/api/features.api';
import {
  createBusinessCampaignApi,
  createBusinessTaskApi,
  enrollBusinessPromotionApi,
  getMyBusinessPromotionApi,
  manageBusinessCampaignBudgetApi,
} from '../../services/api/newFeatures.api';

export type BusinessPromotionMode = 'ALL' | 'PROMOTE' | 'CAMPAIGNS';

interface BusinessPromotionSectionProps {
  mode?: BusinessPromotionMode;
  onNavigateCampaigns?: () => void;
  onNavigatePromote?: () => void;
  onLoaded?: (data: any) => void;
}

export const BusinessPromotionSection: React.FC<BusinessPromotionSectionProps> = ({
  mode = 'ALL',
  onNavigateCampaigns,
  onNavigatePromote,
  onLoaded,
}) => {
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [featureEnabled, setFeatureEnabled] = useState(true);
  const [data, setData] = useState<any>(null);

  // Enroll form
  const [businessName, setBusinessName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [website, setWebsite] = useState('');
  const [enrolling, setEnrolling] = useState(false);

  // Campaign modal
  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [campName, setCampName] = useState('');
  const [campDesc, setCampDesc] = useState('');
  const [campBudgetRupees, setCampBudgetRupees] = useState('500');
  const [creatingCampaign, setCreatingCampaign] = useState(false);

  // Task modal
  const [taskCampaignId, setTaskCampaignId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPoints, setTaskPoints] = useState('15');
  const [taskUrl, setTaskUrl] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [res, cfg] = await Promise.all([
        getMyBusinessPromotionApi(),
        getPublicAppConfigApi().catch(() => null),
      ]);
      setData(res);
      if (cfg?.featureFlags?.businessPromotionEnabled === false) {
        setFeatureEnabled(false);
      } else {
        setFeatureEnabled(true);
      }
      onLoaded?.(res);
    } catch (err: any) {
      appAlert('Business Promotion', err?.message || 'Unable to load business promotion profile.');
    } finally {
      setLoading(false);
    }
  }, [onLoaded]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleEnroll = async () => {
    if (!businessName.trim() || !contactPerson.trim()) {
      appAlert('Validation', 'Business name and contact person are required.');
      return;
    }
    setEnrolling(true);
    try {
      const res = await enrollBusinessPromotionApi({
        businessName: businessName.trim(),
        contactPerson: contactPerson.trim(),
        website: website.trim(),
      });
      appAlert('Submitted', res.message || 'Business promotion account submitted for admin approval.');
      await loadData();
    } catch (err: any) {
      appAlert('Enrollment Failed', err?.message || 'Unable to enroll business.');
    } finally {
      setEnrolling(false);
    }
  };

  const handleCreateCampaign = async () => {
    if (!campName.trim()) {
      appAlert('Validation', 'Campaign name is required.');
      return;
    }
    const budgetPaise = Math.max(1000, Math.round((Number(campBudgetRupees) || 0) * 100));
    setCreatingCampaign(true);
    try {
      await createBusinessCampaignApi({
        name: campName.trim(),
        description: campDesc.trim(),
        advertiserBudgetPaise: budgetPaise,
      });
      setShowCampaignModal(false);
      setCampName('');
      setCampDesc('');
      await loadData();
      appAlert('Campaign Created', 'Draft campaign created. Reserve budget and add promotion tasks.');
      onNavigateCampaigns?.();
    } catch (err: any) {
      appAlert('Error', err?.message || 'Failed to create campaign.');
    } finally {
      setCreatingCampaign(false);
    }
  };

  const handleCreateTask = async () => {
    if (!taskCampaignId || !taskTitle.trim() || !taskDesc.trim()) {
      appAlert('Validation', 'Task title and description are required.');
      return;
    }
    setCreatingTask(true);
    try {
      const res = await createBusinessTaskApi({
        campaignId: taskCampaignId,
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        rewardPoints: Math.max(1, Math.round(Number(taskPoints) || 15)),
        externalActionUrl: taskUrl.trim(),
      });
      setTaskCampaignId(null);
      setTaskTitle('');
      setTaskDesc('');
      setTaskUrl('');
      await loadData();
      appAlert('Draft Submitted', res.message || 'Promotion task awaiting Admin approval & publish.');
    } catch (err: any) {
      appAlert('Error', err?.message || 'Failed to create promotion task.');
    } finally {
      setCreatingTask(false);
    }
  };

  const handleReserve100 = async (campId: string) => {
    try {
      await manageBusinessCampaignBudgetApi(campId, { action: 'RESERVE', amountPaise: 10000 });
      await loadData();
      appAlert('Budget Reserved', '₹100 reserved from your advertiser balance.');
    } catch (err: any) {
      appAlert('Insufficient Balance', err?.message || 'Ask Admin to credit advertiser budget first.');
    }
  };

  if (loading) {
    return <ActivityIndicator size="large" color="#7C3AED" style={{ marginVertical: 24 }} />;
  }

  if (!featureEnabled) {
    return (
      <View style={styles.noticeCard}>
        <Text style={styles.noticeText}>
          Business Promotion is currently disabled by Administrator settings.
        </Text>
      </View>
    );
  }

  const adv = data?.advertiser;
  const campaigns: any[] = data?.campaigns || [];
  const promoTasks: any[] = data?.tasks || [];

  const renderEnrolledHeader = () => (
    <View style={styles.heroCard}>
      <View style={styles.rowBetween}>
        <Text style={styles.heroTitle}>{adv.businessName}</Text>
        <View style={styles.statusChip}>
          <Text style={styles.statusChipText}>{adv.status}</Text>
        </View>
      </View>
      <Text style={styles.heroMeta}>
        Sponsor ID: {adv.sponsorId || 'Pending Admin Approval'}
      </Text>
      <View style={styles.budgetRow}>
        <View style={styles.budgetCol}>
          <Text style={styles.budgetLbl}>Available</Text>
          <Text style={styles.budgetVal}>₹{((adv.budgetBalancePaise || 0) / 100).toFixed(0)}</Text>
        </View>
        <View style={styles.budgetCol}>
          <Text style={styles.budgetLbl}>Reserved</Text>
          <Text style={styles.budgetVal}>₹{((adv.reservedBudgetPaise || 0) / 100).toFixed(0)}</Text>
        </View>
        <View style={styles.budgetCol}>
          <Text style={styles.budgetLbl}>Spent</Text>
          <Text style={styles.budgetVal}>₹{((adv.spentBudgetPaise || 0) / 100).toFixed(0)}</Text>
        </View>
      </View>
    </View>
  );

  if (!data?.enrolled) {
    if (mode === 'CAMPAIGNS') {
      return (
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <Megaphone size={24} color="#7C3AED" />
          </View>
          <Text style={styles.cardTitle}>No Business Campaigns Yet</Text>
          <Text style={styles.cardSub}>
            Register your business in Promote Business first. Once Admin approves your advertiser account and budget, your campaigns and tasks will appear here.
          </Text>
          {onNavigatePromote ? (
            <Button title="Go to Promote Business" onPress={onNavigatePromote} />
          ) : null}
        </View>
      );
    }

    return (
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Briefcase size={24} color="#7C3AED" />
        </View>
        <Text style={styles.cardTitle}>Promote Your Business on ADPAYON</Text>
        <Text style={styles.cardSub}>
          Uses ADPAYON’s verified Advertiser account workflow. Admin verifies your profile, issues an official Sponsor ID, and approves campaign budgets before tasks go live.
        </Text>
        <TextInput
          placeholder="Business / Brand Name *"
          placeholderTextColor="#94A3B8"
          value={businessName}
          onChangeText={setBusinessName}
          style={styles.input}
        />
        <TextInput
          placeholder="Contact Person Name *"
          placeholderTextColor="#94A3B8"
          value={contactPerson}
          onChangeText={setContactPerson}
          style={styles.input}
        />
        <TextInput
          placeholder="Business Website (https://...)"
          placeholderTextColor="#94A3B8"
          value={website}
          onChangeText={setWebsite}
          autoCapitalize="none"
          style={styles.input}
        />
        <Button
          title={enrolling ? 'Submitting...' : 'Submit for Admin Approval'}
          onPress={handleEnroll}
          disabled={enrolling}
        />
      </View>
    );
  }

  return (
    <View style={styles.sectionWrap}>
      {renderEnrolledHeader()}

      {adv.status !== 'ACTIVE' ? (
        <View style={styles.pendingBanner}>
          <ShieldCheck size={18} color="#B45309" />
          <Text style={styles.pendingText}>
            Your business account status is {adv.status}. Admin must approve your account and fund your advertiser budget before campaigns can be launched.
          </Text>
        </View>
      ) : null}

      {mode === 'PROMOTE' ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Launch a Promotion Campaign</Text>
          <Text style={styles.cardSub}>
            Create a campaign under your verified Sponsor ID, reserve funded budget, and submit promotion tasks for Admin review.
          </Text>
          {adv.status === 'ACTIVE' ? (
            <View style={styles.actionRow}>
              <Button
                title="Create New Campaign"
                onPress={() => setShowCampaignModal(true)}
                style={{ flex: 1 }}
              />
              {onNavigateCampaigns ? (
                <Button
                  title={`My Campaigns (${campaigns.length})`}
                  variant="outline"
                  onPress={onNavigateCampaigns}
                  style={{ flex: 1 }}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {(mode === 'ALL' || mode === 'CAMPAIGNS') && (
        <>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>My Campaigns ({campaigns.length})</Text>
            {adv.status === 'ACTIVE' ? (
              <TouchableOpacity style={styles.newBtn} onPress={() => setShowCampaignModal(true)}>
                <Plus size={15} color="#FFFFFF" />
                <Text style={styles.newBtnText}>New Campaign</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {campaigns.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>No campaigns created yet</Text>
              <Text style={styles.cardSub}>
                {adv.status === 'ACTIVE'
                  ? 'Tap New Campaign to draft your first business promotion.'
                  : 'Campaign creation unlocks automatically once Admin activates your advertiser account.'}
              </Text>
            </View>
          ) : (
            campaigns.map((c: any) => (
              <View key={c.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.campName}>{c.name}</Text>
                  <Text style={styles.campStatus}>{c.status}</Text>
                </View>
                <Text style={styles.cardSub}>
                  Target Budget: ₹{(c.advertiserBudgetPaise / 100).toFixed(0)} • Reserved: ₹
                  {((c.reservedBudgetPaise || 0) / 100).toFixed(0)} • Spent: ₹
                  {(c.spentBudgetPaise / 100).toFixed(0)}
                </Text>
                {adv.status === 'ACTIVE' ? (
                  <View style={styles.actionRow}>
                    <TouchableOpacity style={styles.secBtn} onPress={() => handleReserve100(c.id)}>
                      <Text style={styles.secBtnText}>Reserve ₹100</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.primBtn} onPress={() => setTaskCampaignId(c.id)}>
                      <Megaphone size={14} color="#FFFFFF" />
                      <Text style={styles.primBtnText}>Add Promo Task</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            ))
          )}

          {promoTasks.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Submitted Promotion Tasks ({promoTasks.length})</Text>
              {promoTasks.map((t: any) => (
                <View key={t.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.campName}>{t.title}</Text>
                    <Text style={styles.campStatus}>{t.status}</Text>
                  </View>
                  <Text style={styles.cardSub}>
                    Code: {t.taskCode} • {t.rewardPoints} PTS • Completions: {t.completionsCount}/{t.totalCap}
                  </Text>
                </View>
              ))}
            </>
          )}
        </>
      )}

      <Modal visible={showCampaignModal} transparent animationType="slide">
        <View style={[styles.modalBackdrop, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingBottom: Platform.OS === 'android' ? 8 : 0 }}
            >
              <Text style={styles.modalTitle}>Create Promotion Campaign</Text>
              <TextInput
                placeholder="Campaign Name *"
                placeholderTextColor="#94A3B8"
                value={campName}
                onChangeText={setCampName}
                style={styles.input}
              />
              <TextInput
                placeholder="Description"
                placeholderTextColor="#94A3B8"
                value={campDesc}
                onChangeText={setCampDesc}
                style={styles.input}
              />
              <TextInput
                placeholder="Planned Budget (INR ₹)"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                value={campBudgetRupees}
                onChangeText={setCampBudgetRupees}
                style={styles.input}
              />
              <View style={styles.actionRow}>
                <Button title="Cancel" variant="outline" onPress={() => setShowCampaignModal(false)} style={{ flex: 1 }} />
                <Button
                  title={creatingCampaign ? 'Creating...' : 'Create'}
                  onPress={handleCreateCampaign}
                  disabled={creatingCampaign}
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(taskCampaignId)} transparent animationType="slide">
        <View style={[styles.modalBackdrop, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 12, paddingBottom: Platform.OS === 'android' ? 8 : 0 }}
            >
              <Text style={styles.modalTitle}>Draft Promotion Task</Text>
              <TextInput
                placeholder="Task Title *"
                placeholderTextColor="#94A3B8"
                value={taskTitle}
                onChangeText={setTaskTitle}
                style={styles.input}
              />
              <TextInput
                placeholder="Description *"
                placeholderTextColor="#94A3B8"
                value={taskDesc}
                onChangeText={setTaskDesc}
                style={styles.input}
              />
              <TextInput
                placeholder="Points per completion"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                value={taskPoints}
                onChangeText={setTaskPoints}
                style={styles.input}
              />
              <TextInput
                placeholder="Action URL (https://...)"
                placeholderTextColor="#94A3B8"
                value={taskUrl}
                onChangeText={setTaskUrl}
                autoCapitalize="none"
                style={styles.input}
              />
              <View style={styles.actionRow}>
                <Button title="Cancel" variant="outline" onPress={() => setTaskCampaignId(null)} style={{ flex: 1 }} />
                <Button
                  title={creatingTask ? 'Submitting...' : 'Submit Draft'}
                  onPress={handleCreateTask}
                  disabled={creatingTask}
                  style={{ flex: 1 }}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  sectionWrap: { gap: 14 },
  noticeCard: { backgroundColor: '#FEF3C7', padding: 14, borderRadius: 14 },
  noticeText: { color: '#92400E', fontSize: 12.5, fontWeight: '600' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 16.5, fontWeight: '800', color: '#211A35' },
  cardSub: { fontSize: 12.5, color: '#64748B', lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#0F172A',
  },
  heroCard: { backgroundColor: '#5B21B6', borderRadius: 20, padding: 18, gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heroTitle: { fontSize: 18, fontWeight: '900', color: '#FFFFFF', flex: 1 },
  heroMeta: { fontSize: 12.5, color: '#FACC15', fontWeight: '700' },
  statusChip: { backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  statusChipText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  budgetRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  budgetCol: { flex: 1, backgroundColor: 'rgba(15,10,40,0.28)', borderRadius: 12, padding: 10, alignItems: 'center' },
  budgetLbl: { color: '#CBD5E1', fontSize: 11 },
  budgetVal: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', marginTop: 2 },
  pendingBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FEF3C7', borderRadius: 14, padding: 12 },
  pendingText: { flex: 1, color: '#92400E', fontSize: 12, fontWeight: '600' },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#211A35' },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#7C3AED', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  newBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  campName: { fontSize: 15, fontWeight: '800', color: '#211A35', flex: 1 },
  campStatus: { fontSize: 11, fontWeight: '800', color: '#7C3AED', backgroundColor: '#F3E8FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  secBtn: { borderWidth: 1, borderColor: '#7C3AED', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  secBtnText: { color: '#7C3AED', fontWeight: '700', fontSize: 12 },
  primBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#7C3AED', borderRadius: 10, paddingVertical: 8 },
  primBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, maxHeight: '85%' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
});
