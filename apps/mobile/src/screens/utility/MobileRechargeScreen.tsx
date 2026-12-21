import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal as RNModal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Car,
  CheckCircle2,
  Droplets,
  Flame,
  PhoneCall,
  Play,
  Smartphone,
  Tv,
  Wifi,
  Zap,
} from 'lucide-react-native';
import { formatPaiseToRupees } from '@adpayon/shared';
import { appAlert } from '../../utils/feedback';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Header } from '../../components/ui/Header';
import { Input } from '../../components/ui/Input';
import { THEME } from '../../constants/theme';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import {
  fetchMyRechargesApi,
  fetchRechargeConfigApi,
  fetchRechargePlansApi,
  initiateRechargeApi,
  RechargeOperatorItem,
  RechargePlanApiItem,
  RechargeTxApiItem,
} from '../../services/api/recharge.api';

type UtilityId =
  | 'PREPAID'
  | 'POSTPAID'
  | 'DTH'
  | 'FASTAG'
  | 'GOOGLE_PLAY'
  | 'ELECTRICITY'
  | 'GAS'
  | 'WATER'
  | 'BROADBAND';

interface UtilityServiceDef {
  id: UtilityId;
  label: string;
  subtitle: string;
  color: string;
  bg: string;
  Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  inputLabel: string;
  inputPlaceholder: string;
  sampleBillers: string[];
  liveSupported: boolean;
}

const UTILITY_SERVICES: UtilityServiceDef[] = [
  {
    id: 'PREPAID',
    label: 'Mobile Prepaid',
    subtitle: 'Instant plans',
    color: '#7C3AED',
    bg: '#F3E8FF',
    Icon: Smartphone,
    inputLabel: '10-Digit Mobile Number',
    inputPlaceholder: '9876543210',
    sampleBillers: ['JIO', 'AIRTEL', 'VI', 'BSNL'],
    liveSupported: true,
  },
  {
    id: 'POSTPAID',
    label: 'Mobile Postpaid',
    subtitle: 'Monthly bill',
    color: '#4F46E5',
    bg: '#E0E7FF',
    Icon: PhoneCall,
    inputLabel: 'Postpaid Mobile Number',
    inputPlaceholder: '9876543210',
    sampleBillers: ['Airtel Postpaid', 'Jio Postpaid', 'Vi Postpaid', 'BSNL Postpaid'],
    liveSupported: false,
  },
  {
    id: 'DTH',
    label: 'DTH',
    subtitle: 'TV recharge',
    color: '#D97706',
    bg: '#FEF3C7',
    Icon: Tv,
    inputLabel: 'Subscriber / VC Number',
    inputPlaceholder: '1029384756',
    sampleBillers: ['Tata Play', 'Airtel Digital TV', 'Dish TV', 'Sun Direct'],
    liveSupported: false,
  },
  {
    id: 'FASTAG',
    label: 'FASTag',
    subtitle: 'Toll wallet',
    color: '#059669',
    bg: '#D1FAE5',
    Icon: Car,
    inputLabel: 'Vehicle Registration Number',
    inputPlaceholder: 'MH12AB1234',
    sampleBillers: ['ICICI FASTag', 'HDFC FASTag', 'SBI FASTag', 'IDFC First'],
    liveSupported: false,
  },
  {
    id: 'GOOGLE_PLAY',
    label: 'Google Play',
    subtitle: 'Gift codes',
    color: '#DB2777',
    bg: '#FCE7F3',
    Icon: Play,
    inputLabel: 'Recipient Email / Mobile',
    inputPlaceholder: 'user@example.com',
    sampleBillers: ['₹100 Code', '₹300 Code', '₹500 Code', '₹1,000 Code'],
    liveSupported: false,
  },
  {
    id: 'ELECTRICITY',
    label: 'Electricity',
    subtitle: 'Power board',
    color: '#CA8A04',
    bg: '#FEF9C3',
    Icon: Zap,
    inputLabel: 'Consumer / CA Number',
    inputPlaceholder: '100234567890',
    sampleBillers: ['MSEDCL', 'Tata Power', 'BSES Rajdhani', 'UPPCL'],
    liveSupported: false,
  },
  {
    id: 'GAS',
    label: 'Gas',
    subtitle: 'Piped gas',
    color: '#EA580C',
    bg: '#FFEDD5',
    Icon: Flame,
    inputLabel: 'Customer / BP Number',
    inputPlaceholder: '2000456789',
    sampleBillers: ['IGL', 'Mahanagar Gas', 'Adani Total Gas', 'Gujarat Gas'],
    liveSupported: false,
  },
  {
    id: 'WATER',
    label: 'Water',
    subtitle: 'Municipal',
    color: '#0284C7',
    bg: '#E0F2FE',
    Icon: Droplets,
    inputLabel: 'Connection / K Number',
    inputPlaceholder: 'WTR-998877',
    sampleBillers: ['Delhi Jal Board', 'BMC Water', 'BWSSB', 'HMWSSB'],
    liveSupported: false,
  },
  {
    id: 'BROADBAND',
    label: 'Broadband',
    subtitle: 'Fiber & Wi-Fi',
    color: '#7C3AED',
    bg: '#EDE9FE',
    Icon: Wifi,
    inputLabel: 'Account / Landline Number',
    inputPlaceholder: '011-44556677',
    sampleBillers: ['Airtel Xstream', 'JioFiber', 'ACT Fibernet', 'BSNL Bharat Fiber'],
    liveSupported: false,
  },
];

const PLAN_CATEGORIES = ['ALL', 'Popular', 'Data', 'Validity'] as const;

export const MobileRechargeScreen: React.FC = () => {
  const bottomSpacing = useScreenBottomSpacing(56);
  const [activeService, setActiveService] = useState<UtilityId | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEnabled, setIsEnabled] = useState(false);
  const [isSynthetic, setIsSynthetic] = useState(false);
  const [availablePoints, setAvailablePoints] = useState(0);
  const [operators, setOperators] = useState<RechargeOperatorItem[]>([]);
  const [selectedOperator, setSelectedOperator] = useState('');
  const [plans, setPlans] = useState<RechargePlanApiItem[]>([]);
  const [planFilter, setPlanFilter] = useState<(typeof PLAN_CATEGORIES)[number]>('ALL');
  const [selectedPlan, setSelectedPlan] = useState<RechargePlanApiItem | null>(null);
  const [mobileNumber, setMobileNumber] = useState('');
  const [utilityAccount, setUtilityAccount] = useState('');
  const [utilityBiller, setUtilityBiller] = useState('');
  const [history, setHistory] = useState<RechargeTxApiItem[]>([]);
  const [selectedTx, setSelectedTx] = useState<RechargeTxApiItem | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfg, hist] = await Promise.all([
        fetchRechargeConfigApi(),
        fetchMyRechargesApi().catch(() => []),
      ]);
      setIsEnabled(cfg.provider.isEnabled);
      setIsSynthetic(cfg.provider.isSynthetic);
      setAvailablePoints(cfg.availablePoints);
      setOperators(cfg.operators);
      setHistory(hist);
      if (cfg.operators.length > 0 && !selectedOperator) {
        setSelectedOperator(cfg.operators[0].code);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load recharge service');
    } finally {
      setLoading(false);
    }
  }, [selectedOperator]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (!selectedOperator) return;
    fetchRechargePlansApi(selectedOperator)
      .then((res) => {
        setPlans(res.items);
        setSelectedPlan(res.items[0] || null);
      })
      .catch(() => setPlans([]));
  }, [selectedOperator]);

  const filteredPlans = useMemo(() => {
    if (planFilter === 'ALL') return plans;
    if (planFilter === 'Data') return plans.filter((p) => /gb/i.test(p.title) || /data/i.test(p.benefits));
    if (planFilter === 'Validity') return plans.filter((p) => /28|30|56|84/i.test(p.validity));
    return plans;
  }, [plans, planFilter]);

  const activeDef = UTILITY_SERVICES.find((s) => s.id === activeService) || null;

  const handleOpenService = (svc: UtilityServiceDef) => {
    setUtilityAccount('');
    setUtilityBiller(svc.sampleBillers[0] || '');
    setActiveService(svc.id);
  };

  const handleRecharge = async () => {
    if (!isEnabled) {
      appAlert('Unavailable', 'Mobile recharge is disabled until a live provider is activated.');
      return;
    }
    if (!selectedPlan) {
      appAlert('Select Plan', 'Please choose a recharge plan first.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(mobileNumber)) {
      appAlert('Invalid Number', 'Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (availablePoints < selectedPlan.pointsRequired) {
      appAlert(
        'Insufficient Points',
        `Required: ${selectedPlan.pointsRequired.toLocaleString()} PTS, Available: ${availablePoints.toLocaleString()} PTS.`
      );
      return;
    }

    setIsProcessing(true);
    try {
      const idempotencyKey = `mob-rch-${selectedPlan.planId}-${mobileNumber}-${Date.now()}`;
      const res = await initiateRechargeApi({
        mobile: mobileNumber,
        operatorCode: selectedOperator,
        planId: selectedPlan.planId,
        idempotencyKey,
      });
      appAlert(
        res.transaction.status === 'SUCCESS' ? 'Recharge Successful' : `Status: ${res.transaction.status}`,
        `Ref: ${res.transaction.rechargeCode} (${formatPaiseToRupees(res.transaction.amountPaise)})`
      );
      await loadConfig();
    } catch (err: any) {
      appAlert('Recharge Error', err?.message || 'Unable to process recharge.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header
        title={activeDef ? activeDef.label : 'Recharge & Utilities'}
        subtitle={activeDef ? activeDef.subtitle : 'Pay bills or recharge using eligible PTS'}
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpacing }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Points Summary Strip */}
        <View style={styles.pointsStrip}>
          <View>
            <Text style={styles.pointsLabel}>ELIGIBLE REDEEMABLE BALANCE</Text>
            <Text style={styles.pointsValue}>{availablePoints.toLocaleString()} PTS</Text>
          </View>
          <View style={[styles.modePill, isSynthetic ? styles.modeMock : styles.modePreview]}>
            <Text style={styles.modeText}>
              {isSynthetic ? 'SANDBOX MOCK' : isEnabled ? 'LIVE' : 'PREVIEW MODE'}
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={THEME.colors.primary} />
          </View>
        ) : error ? (
          <Card style={styles.card}>
            <Text style={styles.errorText}>{error}</Text>
            <Button title="Retry" onPress={loadConfig} />
          </Card>
        ) : !activeDef ? (
          <>
            {/* 3-Column Icon-Based Utility Grid */}
            <Card style={styles.card}>
              <Text style={styles.sectionTitle}>Select a Service</Text>
              <View style={styles.iconGrid}>
                {UTILITY_SERVICES.map((svc) => {
                  const Icon = svc.Icon;
                  return (
                    <TouchableOpacity
                      key={svc.id}
                      activeOpacity={0.85}
                      onPress={() => handleOpenService(svc)}
                      style={styles.iconTile}
                    >
                      <View style={[styles.iconCircle, { backgroundColor: svc.bg }]}>
                        <Icon size={22} color={svc.color} strokeWidth={2.2} />
                      </View>
                      <Text numberOfLines={1} style={styles.iconTitle}>{svc.label}</Text>
                      <Text numberOfLines={1} style={styles.iconSub}>
                        {svc.liveSupported ? svc.subtitle : 'Preview'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </Card>

            {/* Recent Recharges & History */}
            <Card style={styles.card}>
              <Text style={styles.sectionTitle}>Recent Transactions</Text>
              {history.length === 0 ? (
                <Text style={styles.mutedText}>No recharge transactions yet.</Text>
              ) : (
                history.slice(0, 10).map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    activeOpacity={0.8}
                    onPress={() => setSelectedTx(item)}
                    style={styles.historyRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.historyTitle}>
                        {item.operatorCode} • {item.mobileMasked}
                      </Text>
                      <Text style={styles.mutedText}>
                        {item.planTitle} • {item.rechargeCode}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.planAmount}>{formatPaiseToRupees(item.amountPaise)}</Text>
                      <Text
                        style={[
                          styles.statusTag,
                          item.status === 'SUCCESS'
                            ? { color: '#059669' }
                            : item.status === 'REFUNDED' || item.status === 'FAILED'
                            ? { color: '#DC2626' }
                            : { color: '#D97706' },
                        ]}
                      >
                        {item.status}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </Card>
          </>
        ) : (
          <>
            <TouchableOpacity onPress={() => setActiveService(null)} style={styles.backToGridBtn}>
              <ArrowLeft size={16} color={THEME.colors.primary} />
              <Text style={styles.backToGridText}>All Recharge & Utility Services</Text>
            </TouchableOpacity>

            {activeDef.id === 'PREPAID' ? (
              <Card style={styles.card}>
                {!isEnabled && (
                  <View style={styles.previewNotice}>
                    <Text style={styles.previewNoticeText}>
                      Preview Mode: Live recharge provider is pending configuration. Confirmations are disabled.
                    </Text>
                  </View>
                )}

                <Input
                  label={activeDef.inputLabel}
                  placeholder={activeDef.inputPlaceholder}
                  keyboardType="phone-pad"
                  maxLength={10}
                  value={mobileNumber}
                  onChangeText={setMobileNumber}
                />

                <Text style={styles.label}>Operator</Text>
                <View style={styles.rowWrap}>
                  {operators.map((op) => (
                    <TouchableOpacity
                      key={op.code}
                      onPress={() => setSelectedOperator(op.code)}
                      style={[styles.chip, selectedOperator === op.code && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, selectedOperator === op.code && styles.chipTextActive]}>
                        {op.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Plan Category</Text>
                <View style={styles.rowWrap}>
                  {PLAN_CATEGORIES.map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setPlanFilter(cat)}
                      style={[styles.filterPill, planFilter === cat && styles.filterPillActive]}
                    >
                      <Text style={[styles.filterText, planFilter === cat && styles.filterTextActive]}>
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.label}>Available Plans</Text>
                {filteredPlans.map((p) => {
                  const isSel = selectedPlan?.planId === p.planId;
                  return (
                    <TouchableOpacity
                      key={p.planId}
                      onPress={() => setSelectedPlan(p)}
                      style={[styles.planRow, isSel && styles.planRowActive]}
                    >
                      <View style={{ flex: 1, paddingRight: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.planTitle}>{p.title}</Text>
                          {isSel && <CheckCircle2 size={15} color={THEME.colors.primary} />}
                        </View>
                        <Text style={styles.planSub}>{p.benefits}</Text>
                        <Text style={styles.planValidity}>Validity: {p.validity}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.planAmount}>{formatPaiseToRupees(p.amountPaise)}</Text>
                        <Text style={styles.planPts}>{p.pointsRequired.toLocaleString()} PTS</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}

                <Button
                  title={
                    !isEnabled
                      ? 'Recharge Disabled (Provider Pending)'
                      : isProcessing
                      ? 'Processing…'
                      : `Confirm Recharge${selectedPlan ? ` (${selectedPlan.pointsRequired.toLocaleString()} PTS)` : ''}`
                  }
                  isLoading={isProcessing}
                  disabled={!isEnabled || isProcessing || !selectedPlan}
                  onPress={handleRecharge}
                  style={{ marginTop: 12 }}
                />
              </Card>
            ) : (
              <Card style={styles.card}>
                <View style={styles.previewNotice}>
                  <Text style={styles.previewNoticeText}>
                    Preview Mode — {activeDef.label} biller integration is pending Bharat Connect / authorized provider onboarding. No points will be deducted.
                  </Text>
                </View>

                <Text style={styles.label}>Select Biller / Provider</Text>
                <View style={styles.rowWrap}>
                  {activeDef.sampleBillers.map((b) => (
                    <TouchableOpacity
                      key={b}
                      onPress={() => setUtilityBiller(b)}
                      style={[styles.chip, utilityBiller === b && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, utilityBiller === b && styles.chipTextActive]}>{b}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Input
                  label={activeDef.inputLabel}
                  placeholder={activeDef.inputPlaceholder}
                  value={utilityAccount}
                  onChangeText={setUtilityAccount}
                />

                <Button
                  title="Proceed (Provider Pending)"
                  disabled
                  onPress={() => {}}
                  style={{ marginTop: 8 }}
                />
              </Card>
            )}
          </>
        )}
      </ScrollView>

      {/* Transaction Details Modal */}
      <RNModal visible={Boolean(selectedTx)} transparent animationType="fade" onRequestClose={() => setSelectedTx(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.sectionTitle}>Transaction Details</Text>
            {selectedTx && (
              <View style={{ gap: 6, marginVertical: 10 }}>
                <Text style={styles.detailRow}>Reference: <Text style={styles.detailVal}>{selectedTx.rechargeCode}</Text></Text>
                <Text style={styles.detailRow}>Operator: <Text style={styles.detailVal}>{selectedTx.operatorCode}</Text></Text>
                <Text style={styles.detailRow}>Mobile: <Text style={styles.detailVal}>{selectedTx.mobileMasked}</Text></Text>
                <Text style={styles.detailRow}>Plan: <Text style={styles.detailVal}>{selectedTx.planTitle}</Text></Text>
                <Text style={styles.detailRow}>Amount: <Text style={styles.detailVal}>{formatPaiseToRupees(selectedTx.amountPaise)}</Text></Text>
                <Text style={styles.detailRow}>Points: <Text style={styles.detailVal}>{selectedTx.pointsRequired.toLocaleString()} PTS</Text></Text>
                <Text style={styles.detailRow}>Status: <Text style={styles.detailVal}>{selectedTx.status}</Text></Text>
                {selectedTx.providerRef ? (
                  <Text style={styles.detailRow}>Provider Ref: <Text style={styles.detailVal}>{selectedTx.providerRef}</Text></Text>
                ) : null}
                {selectedTx.failureReason ? (
                  <Text style={styles.detailRow}>Reason: <Text style={styles.detailVal}>{selectedTx.failureReason}</Text></Text>
                ) : null}
              </View>
            )}
            <Button title="Close" variant="secondary" onPress={() => setSelectedTx(null)} />
          </View>
        </View>
      </RNModal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.background },
  scroll: { padding: 16 },
  center: { paddingVertical: 40, alignItems: 'center' },
  pointsStrip: {
    backgroundColor: '#5B21B6',
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pointsLabel: { color: '#DDD6FE', fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  pointsValue: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', marginTop: 2 },
  modePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12 },
  modeMock: { backgroundColor: '#F59E0B' },
  modePreview: { backgroundColor: '#3B82F6' },
  modeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  card: { marginBottom: 14, padding: 14 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: THEME.colors.textPrimary, marginBottom: 10 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  iconTile: { width: '31%', alignItems: 'center', paddingVertical: 6 },
  iconCircle: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  iconTitle: { fontSize: 12, fontWeight: '700', color: THEME.colors.textPrimary, textAlign: 'center' },
  iconSub: { fontSize: 10, color: THEME.colors.textMuted, textAlign: 'center', marginTop: 1 },
  backToGridBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  backToGridText: { fontSize: 13, fontWeight: '700', color: THEME.colors.primary },
  previewNotice: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  previewNoticeText: { fontSize: 12, color: '#92400E', fontWeight: '600' },
  mutedText: { fontSize: 12, color: THEME.colors.textMuted },
  errorText: { fontSize: 13, color: THEME.colors.danger, marginBottom: 10 },
  label: { fontSize: 13, fontWeight: '700', color: THEME.colors.textPrimary, marginTop: 12, marginBottom: 8 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    backgroundColor: THEME.colors.surface,
  },
  chipActive: { backgroundColor: THEME.colors.primary, borderColor: THEME.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: THEME.colors.textPrimary },
  chipTextActive: { color: '#FFFFFF' },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#F3F4F6',
  },
  filterPillActive: { backgroundColor: '#EDE9FE' },
  filterText: { fontSize: 11, fontWeight: '600', color: '#4B5563' },
  filterTextActive: { color: '#6D28D9', fontWeight: '700' },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    marginBottom: 8,
  },
  planRowActive: { borderColor: THEME.colors.primary, backgroundColor: '#F5F3FF' },
  planTitle: { fontSize: 14, fontWeight: '700', color: THEME.colors.textPrimary },
  planSub: { fontSize: 11, color: THEME.colors.textMuted, marginTop: 2 },
  planValidity: { fontSize: 10, color: '#6D28D9', fontWeight: '600', marginTop: 2 },
  planAmount: { fontSize: 15, fontWeight: '800', color: THEME.colors.textPrimary },
  planPts: { fontSize: 12, color: THEME.colors.primary, fontWeight: '700' },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.border,
  },
  historyTitle: { fontSize: 13, fontWeight: '700', color: THEME.colors.textPrimary },
  statusTag: { fontSize: 11, fontWeight: '800', marginTop: 2 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18 },
  detailRow: { fontSize: 13, color: THEME.colors.textMuted },
  detailVal: { color: THEME.colors.textPrimary, fontWeight: '700' },
});
