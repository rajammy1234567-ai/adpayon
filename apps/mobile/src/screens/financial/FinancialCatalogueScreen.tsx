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
import { Landmark, Lock, ShieldAlert } from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { Button } from '../../components/ui/Button';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { useAuthStore } from '../../store/authStore';
import {
  listFinancialCataloguePreviewApi,
  submitFinancialLeadPreviewApi,
} from '../../services/api/newFeatures.api';
import { appAlert } from '../../utils/feedback';

export const FinancialCatalogueScreen: React.FC = () => {
  const bottomSpacing = useScreenBottomSpacing(56);
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState('');
  const [products, setProducts] = useState<any[]>([]);
  const [leads, setLeads] = useState<any[]>([]);

  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [applicantName, setApplicantName] = useState(user?.name || '');
  const [applicantMobile, setApplicantMobile] = useState(user?.mobile || '');
  const [applicantCity, setApplicantCity] = useState('');
  const [notes, setNotes] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadData = async () => {
    try {
      const data = await listFinancialCataloguePreviewApi();
      setBanner(data?.complianceBanner || '');
      setProducts(data?.products || []);
      setLeads(data?.leads || []);
    } catch (err: any) {
      appAlert('Financial Catalogue', err?.message || 'Unable to load preview catalogue.');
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

  const handleSubmitLead = async () => {
    if (!selectedProduct) return;
    if (!consentAccepted) {
      appAlert('Consent Required', 'Please accept the preview consent declaration first.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitFinancialLeadPreviewApi({
        productId: selectedProduct.id,
        applicantName: applicantName.trim(),
        applicantMobile: applicantMobile.trim(),
        applicantCity: applicantCity.trim(),
        notes: notes.trim(),
        consentAccepted: true,
      });
      setSelectedProduct(null);
      setConsentAccepted(false);
      setNotes('');
      await loadData();
      appAlert('Preview Lead Recorded', res.message || 'Lead preview recorded without live activation.');
    } catch (err: any) {
      appAlert('Submission Failed', err?.message || 'Verify name & 10-digit Indian mobile number.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header title="Financial Catalogue" subtitle="Preview & Lead Inquiry Management" />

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
        <View style={styles.complianceBox}>
          <ShieldAlert size={20} color="#B45309" />
          <Text style={styles.complianceText}>
            {banner ||
              'Preview Mode Only: Financial product activations, payouts, and partner commissions remain disabled pending partner agreements and compliance verification.'}
          </Text>
        </View>

        {loading ? (
          <ActivityIndicator size="large" color="#7C3AED" style={{ marginVertical: 24 }} />
        ) : products.length === 0 ? (
          <View style={styles.emptyCard}>
            <Landmark size={28} color="#94A3B8" />
            <Text style={styles.emptyTitle}>No preview products published</Text>
          </View>
        ) : (
          products.map((p) => (
            <View key={p.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={styles.catBadge}>
                  <Text style={styles.catBadgeText}>{p.category.replace(/_/g, ' ')}</Text>
                </View>
                <View style={styles.previewBadge}>
                  <Lock size={11} color="#B45309" />
                  <Text style={styles.previewBadgeText}>PREVIEW ONLY</Text>
                </View>
              </View>
              <Text style={styles.title}>{p.title}</Text>
              <Text style={styles.partner}>Partner: {p.partnerName} • {p.indicativeRewardLabel}</Text>
              <Text style={styles.desc}>{p.shortDescription}</Text>
              {p.eligibilitySummary ? (
                <Text style={styles.meta}>Eligibility: {p.eligibilitySummary}</Text>
              ) : null}
              <TouchableOpacity
                style={styles.leadBtn}
                onPress={() => {
                  setApplicantName(user?.name || '');
                  setApplicantMobile(user?.mobile || '');
                  setSelectedProduct(p);
                }}
              >
                <Text style={styles.leadBtnText}>Record Preview Lead Inquiry</Text>
              </TouchableOpacity>
            </View>
          ))
        )}

        <Text style={styles.sectionTitle}>My Preview Inquiries ({leads.length})</Text>
        {leads.map((l) => (
          <View key={l.id} style={styles.leadRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.leadTitle}>{l.productTitle}</Text>
              <Text style={styles.leadMeta}>
                {l.leadNumber} • {l.applicantName} ({l.applicantMobile})
              </Text>
              {l.adminNotes ? <Text style={styles.leadNotes}>{l.adminNotes}</Text> : null}
            </View>
            <View style={styles.statusChip}>
              <Text style={styles.statusText}>{l.status}</Text>
            </View>
          </View>
        ))}
      </ScrollView>

      <Modal visible={Boolean(selectedProduct)} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{selectedProduct?.title} — Lead Preview</Text>
            <TextInput
              placeholder="Applicant Full Name *"
              value={applicantName}
              onChangeText={setApplicantName}
              style={styles.input}
            />
            <TextInput
              placeholder="Applicant Mobile Number *"
              keyboardType="phone-pad"
              value={applicantMobile}
              onChangeText={setApplicantMobile}
              style={styles.input}
            />
            <TextInput
              placeholder="City (Optional)"
              value={applicantCity}
              onChangeText={setApplicantCity}
              style={styles.input}
            />
            <TextInput
              placeholder="Notes / Preferred Time"
              value={notes}
              onChangeText={setNotes}
              style={styles.input}
            />
            <TouchableOpacity
              style={styles.consentRow}
              onPress={() => setConsentAccepted(!consentAccepted)}
            >
              <View style={[styles.checkbox, consentAccepted && styles.checkboxChecked]}>
                {consentAccepted ? <Text style={{ color: '#FFF', fontSize: 11 }}>✓</Text> : null}
              </View>
              <Text style={styles.consentText}>
                I understand this is a preview inquiry only; financial processing and rewards remain disabled until partner launch.
              </Text>
            </TouchableOpacity>
            <View style={styles.modalBtns}>
              <Button title="Cancel" variant="outline" onPress={() => setSelectedProduct(null)} style={{ flex: 1 }} />
              <Button
                title={submitting ? 'Saving...' : 'Submit Preview'}
                onPress={handleSubmitLead}
                disabled={submitting}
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
  complianceBox: {
    backgroundColor: '#FEF3C7',
    borderRadius: 14,
    padding: 13,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  complianceText: { flex: 1, fontSize: 12, color: '#92400E', fontWeight: '600', lineHeight: 17 },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 24, alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 14.5, fontWeight: '700', color: '#211A35' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catBadge: { backgroundColor: '#F3E8FF', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  catBadgeText: { color: '#7C3AED', fontSize: 11, fontWeight: '800' },
  previewBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  previewBadgeText: { color: '#B45309', fontSize: 10.5, fontWeight: '800' },
  title: { fontSize: 16, fontWeight: '800', color: '#211A35' },
  partner: { fontSize: 12, color: '#7C3AED', fontWeight: '700' },
  desc: { fontSize: 12.5, color: '#475569' },
  meta: { fontSize: 11.5, color: '#64748B' },
  leadBtn: { backgroundColor: '#7C3AED', borderRadius: 10, paddingVertical: 10, alignItems: 'center', marginTop: 4 },
  leadBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  sectionTitle: { fontSize: 15.5, fontWeight: '800', color: '#211A35', marginTop: 4 },
  leadRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  leadTitle: { fontSize: 14, fontWeight: '700', color: '#211A35' },
  leadMeta: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  leadNotes: { fontSize: 11.5, color: '#059669', marginTop: 2 },
  statusChip: { backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  statusText: { fontSize: 10.5, fontWeight: '800', color: '#334155' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, gap: 12 },
  modalTitle: { fontSize: 16.5, fontWeight: '800', color: '#211A35' },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  consentRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: { backgroundColor: '#7C3AED' },
  consentText: { flex: 1, fontSize: 12, color: '#475569' },
  modalBtns: { flexDirection: 'row', gap: 10 },
});
