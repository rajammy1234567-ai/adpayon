import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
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
import { Briefcase, Megaphone, Plus, ShieldCheck } from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { Button } from '../../components/ui/Button';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { appAlert } from '../../utils/feedback';
import {
  createBusinessCampaignApi,
  createBusinessTaskApi,
  enrollBusinessPromotionApi,
  getMyBusinessPromotionApi,
  manageBusinessCampaignBudgetApi,
} from '../../services/api/newFeatures.api';

export const BusinessPromotionScreen: React.FC = () => {
  const bottomSpacing = useScreenBottomSpacing(56);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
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

  // Task modal
  const [taskCampaignId, setTaskCampaignId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskPoints, setTaskPoints] = useState('15');
  const [taskUrl, setTaskUrl] = useState('');

  const loadData = async () => {
    try {
      const res = await getMyBusinessPromotionApi();
      setData(res);
    } catch (err: any) {
      appAlert('Business Promotion', err?.message || 'Unable to load business promotion profile.');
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
    const budgetPaise = Math.max(1000, Math.round((Number(campBudgetRupees) || 0) * 100));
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
    } catch (err: any) {
      appAlert('Error', err?.message || 'Failed to create campaign.');
    }
  };

  const handleCreateTask = async () => {
    if (!taskCampaignId) return;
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

  const adv = data?.advertiser;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header title="Business Promotion" subtitle="Promote your brand via ADPAYON Advertiser Network" />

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
        {loading ? (
          <ActivityIndicator size="large" color="#7C3AED" style={{ marginVertical: 24 }} />
        ) : !data?.enrolled ? (
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <Briefcase size={24} color="#7C3AED" />
            </View>
            <Text style={styles.cardTitle}>Register Your Business for Promotion</Text>
            <Text style={styles.cardSub}>
              Uses ADPAYON’s verified Advertiser account workflow. Admin verifies your profile and issues an official Sponsor ID before campaigns go live.
            </Text>
            <TextInput
              placeholder="Business / Brand Name *"
              value={businessName}
              onChangeText={setBusinessName}
              style={styles.input}
            />
            <TextInput
              placeholder="Contact Person Name *"
              value={contactPerson}
              onChangeText={setContactPerson}
              style={styles.input}
            />
            <TextInput
              placeholder="Business Website (https://...)"
              value={website}
              onChangeText={setWebsite}
              style={styles.input}
            />
            <Button
              title={enrolling ? 'Submitting...' : 'Submit for Admin Approval'}
              onPress={handleEnroll}
              disabled={enrolling}
            />
          </View>
        ) : (
          <>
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

            {adv.status !== 'ACTIVE' ? (
              <View style={styles.pendingBanner}>
                <ShieldCheck size={18} color="#B45309" />
                <Text style={styles.pendingText}>
                  Your business account status is {adv.status}. Admin must approve and fund your advertiser budget before campaigns can be launched.
                </Text>
              </View>
            ) : (
              <View style={styles.rowBetween}>
                <Text style={styles.sectionTitle}>My Campaigns ({(data.campaigns || []).length})</Text>
                <TouchableOpacity style={styles.newBtn} onPress={() => setShowCampaignModal(true)}>
                  <Plus size={15} color="#FFFFFF" />
                  <Text style={styles.newBtnText}>New Campaign</Text>
                </TouchableOpacity>
              </View>
            )}

            {(data.campaigns || []).map((c: any) => (
              <View key={c.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.campName}>{c.name}</Text>
                  <Text style={styles.campStatus}>{c.status}</Text>
                </View>
                <Text style={styles.cardSub}>
                  Target Budget: ₹{(c.advertiserBudgetPaise / 100).toFixed(0)} • Spent: ₹
                  {(c.spentBudgetPaise / 100).toFixed(0)}
                </Text>
                <View style={styles.actionRow}>
                  <TouchableOpacity style={styles.secBtn} onPress={() => handleReserve100(c.id)}>
                    <Text style={styles.secBtnText}>Reserve ₹100</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.primBtn} onPress={() => setTaskCampaignId(c.id)}>
                    <Megaphone size={14} color="#FFFFFF" />
                    <Text style={styles.primBtnText}>Add Promo Task</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}

            {(data.tasks || []).length > 0 && (
              <>
                <Text style={styles.sectionTitle}>Submitted Promotion Tasks</Text>
                {data.tasks.map((t: any) => (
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
      </ScrollView>

      <Modal visible={showCampaignModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Create Promotion Campaign</Text>
            <TextInput placeholder="Campaign Name *" value={campName} onChangeText={setCampName} style={styles.input} />
            <TextInput placeholder="Description" value={campDesc} onChangeText={setCampDesc} style={styles.input} />
            <TextInput
              placeholder="Planned Budget (INR ₹)"
              keyboardType="number-pad"
              value={campBudgetRupees}
              onChangeText={setCampBudgetRupees}
              style={styles.input}
            />
            <View style={styles.actionRow}>
              <Button title="Cancel" variant="outline" onPress={() => setShowCampaignModal(false)} style={{ flex: 1 }} />
              <Button title="Create" onPress={handleCreateCampaign} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={Boolean(taskCampaignId)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Draft Promotion Task</Text>
            <TextInput placeholder="Task Title *" value={taskTitle} onChangeText={setTaskTitle} style={styles.input} />
            <TextInput placeholder="Description *" value={taskDesc} onChangeText={setTaskDesc} style={styles.input} />
            <TextInput
              placeholder="Points per completion"
              keyboardType="number-pad"
              value={taskPoints}
              onChangeText={setTaskPoints}
              style={styles.input}
            />
            <TextInput placeholder="Action URL (https://...)" value={taskUrl} onChangeText={setTaskUrl} style={styles.input} />
            <View style={styles.actionRow}>
              <Button title="Cancel" variant="outline" onPress={() => setTaskCampaignId(null)} style={{ flex: 1 }} />
              <Button title="Submit Draft" onPress={handleCreateTask} style={{ flex: 1 }} />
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
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
  cardSub: { fontSize: 12.5, color: '#64748B', lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  heroCard: { backgroundColor: '#5B21B6', borderRadius: 20, padding: 18, gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '900' },
  statusChip: { backgroundColor: '#FACC15', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusChipText: { color: '#211A35', fontSize: 11, fontWeight: '800' },
  heroMeta: { color: '#E9D5FF', fontSize: 12.5, fontWeight: '600' },
  budgetRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  budgetCol: { flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: 10 },
  budgetLbl: { color: '#DDD6FE', fontSize: 11 },
  budgetVal: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', marginTop: 2 },
  pendingBanner: {
    backgroundColor: '#FEF3C7',
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  pendingText: { flex: 1, fontSize: 12.5, color: '#92400E', fontWeight: '600' },
  sectionTitle: { fontSize: 15.5, fontWeight: '800', color: '#211A35' },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#7C3AED',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  newBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12.5 },
  campName: { fontSize: 15, fontWeight: '800', color: '#211A35' },
  campStatus: { fontSize: 11, fontWeight: '800', color: '#7C3AED', backgroundColor: '#F3E8FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  actionRow: { flexDirection: 'row', gap: 10 },
  secBtn: { flex: 1, borderWidth: 1, borderColor: '#7C3AED', borderRadius: 10, paddingVertical: 9, alignItems: 'center' },
  secBtnText: { color: '#7C3AED', fontWeight: '700', fontSize: 12.5 },
  primBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: '#7C3AED',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12.5 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, gap: 12 },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
});
