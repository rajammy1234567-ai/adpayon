import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  Globe,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { appAlert } from '../../utils/feedback';
import {
  createBeneficiaryApi,
  deleteBeneficiaryApi,
  fetchWalletSummaryApi,
  getRedemptionOptionsApi,
  listBeneficiariesApi,
  listMyWithdrawalsApi,
  PayoutBeneficiaryItem,
  RedemptionOptionsResponse,
  submitWithdrawalFoundationApi,
  WalletSummaryResponse,
  WithdrawalHistoryItem,
} from '../../services/api/wallet.api';

function formatMinor(minor: number, currency: 'INR' | 'USD'): string {
  const major = (Number(minor || 0) / 100).toFixed(2);
  return currency === 'USD' ? `$${major}` : `₹${major}`;
}

function formatStatusLabel(status: string): string {
  switch (String(status || '').toUpperCase()) {
    case 'REQUESTED':
    case 'UNDER_REVIEW':
      return 'Pending';
    case 'APPROVED':
      return 'Approved';
    case 'PROCESSING':
      return 'Processing';
    case 'PAID':
      return 'Paid';
    case 'REJECTED':
      return 'Rejected';
    case 'FAILED':
    case 'REVERSED':
      return 'Failed';
    default:
      return status;
  }
}

export const WithdrawScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const bottomSpacing = useScreenBottomSpacing(56);
  const { fetchSummary, fetchTransactions } = useWalletStore();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [summary, setSummary] = useState<WalletSummaryResponse | null>(null);
  const [policy, setPolicy] = useState<RedemptionOptionsResponse | null>(null);
  const [beneficiaries, setBeneficiaries] = useState<PayoutBeneficiaryItem[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalHistoryItem[]>([]);

  const [currency, setCurrency] = useState<'INR' | 'USD'>('INR');
  const [payoutMode, setPayoutMode] = useState<'UPI' | 'INR_BANK' | 'USD_INTERNATIONAL_BANK'>('INR_BANK');
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState<string>('');
  const [amountInput, setAmountInput] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Add Beneficiary Modal
  const [showBenModal, setShowBenModal] = useState(false);
  const [benMethod, setBenMethod] = useState<'UPI' | 'INR_BANK' | 'USD_INTERNATIONAL_BANK'>('INR_BANK');
  const [benLabel, setBenLabel] = useState('');
  const [benCountry, setBenCountry] = useState('IN');
  const [benHolder, setBenHolder] = useState('');
  const [benUpi, setBenUpi] = useState('');
  const [benAcct, setBenAcct] = useState('');
  const [benIfsc, setBenIfsc] = useState('');
  const [benBankName, setBenBankName] = useState('');
  const [benSwift, setBenSwift] = useState('');
  const [benIban, setBenIban] = useState('');
  const [savingBen, setSavingBen] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [sumRes, optRes, benRes, histRes] = await Promise.all([
        fetchWalletSummaryApi(),
        getRedemptionOptionsApi(),
        listBeneficiariesApi().catch(() => []),
        listMyWithdrawalsApi().catch(() => []),
      ]);
      setSummary(sumRes);
      setPolicy(optRes);
      setBeneficiaries(benRes);
      setWithdrawals(histRes);
      fetchSummary().catch(() => {});
      fetchTransactions().catch(() => {});
    } catch (err: any) {
      appAlert('Withdrawals', err?.message || 'Unable to load withdrawal details.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fetchSummary, fetchTransactions]);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll])
  );

  const activeLimits = currency === 'INR' ? policy?.inrLimits : policy?.usdLimits;
  const amountMinor = useMemo(() => {
    const parsed = Number(amountInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.round(parsed * 100);
  }, [amountInput]);

  const charges = useMemo(() => {
    if (amountMinor <= 0 || !activeLimits) return { feeMinor: 0, netMinor: 0 };
    const pct = Math.round((amountMinor * (activeLimits.feePercentBps || 0)) / 10000);
    const feeMinor = Math.min(amountMinor, pct + (activeLimits.fixedFeeMinor || 0));
    return { feeMinor, netMinor: Math.max(0, amountMinor - feeMinor) };
  }, [amountMinor, activeLimits]);

  const matchingBeneficiaries = useMemo(
    () => beneficiaries.filter((b) => b.currency === currency && b.method === payoutMode),
    [beneficiaries, currency, payoutMode]
  );

  const payoutsReady = Boolean(
    policy &&
      policy.livePayoutsEnabled &&
      !policy.emergencyDisabled &&
      ((currency === 'INR' && policy.inrEnabled) ||
        (currency === 'USD' && policy.usdEnabled && policy.paisePerUsd))
  );

  const handleSelectCurrency = (next: 'INR' | 'USD') => {
    setCurrency(next);
    setPayoutMode(next === 'INR' ? 'INR_BANK' : 'USD_INTERNATIONAL_BANK');
    setSelectedBeneficiaryId('');
  };

  const handleOpenAddBeneficiary = () => {
    setBenMethod(currency === 'INR' ? payoutMode : 'USD_INTERNATIONAL_BANK');
    setBenCountry(currency === 'INR' ? 'IN' : 'US');
    setBenLabel('');
    setBenHolder('');
    setBenUpi('');
    setBenAcct('');
    setBenIfsc('');
    setBenBankName('');
    setBenSwift('');
    setBenIban('');
    setShowBenModal(true);
  };

  const handleSaveBeneficiary = async () => {
    if (!benLabel.trim() || !benHolder.trim()) {
      appAlert('Validation', 'Label and account holder name are required.');
      return;
    }
    setSavingBen(true);
    try {
      const created = await createBeneficiaryApi({
        currency: benMethod === 'USD_INTERNATIONAL_BANK' ? 'USD' : 'INR',
        method: benMethod,
        label: benLabel.trim(),
        countryCode: benCountry.trim().toUpperCase(),
        accountHolderName: benHolder.trim(),
        upiId: benUpi.trim() || undefined,
        accountNumber: benAcct.trim() || undefined,
        ifscCode: benIfsc.trim().toUpperCase() || undefined,
        bankName: benBankName.trim() || undefined,
        swiftBic: benSwift.trim().toUpperCase() || undefined,
        ibanOrRouting: benIban.trim() || undefined,
        bankCountry: benCountry.trim().toUpperCase(),
      });
      setShowBenModal(false);
      setSelectedBeneficiaryId(created.id);
      await loadAll();
      appAlert('Saved', 'Beneficiary added.');
    } catch (err: any) {
      appAlert('Invalid Beneficiary', err?.message || 'Could not save beneficiary.');
    } finally {
      setSavingBen(false);
    }
  };

  const handleSubmitWithdrawal = async () => {
    if (!payoutsReady) {
      appAlert(
        'Payouts Disabled',
        'Withdrawals remain disabled until authorized payout providers and Admin compliance checks are activated.'
      );
      return;
    }
    if (amountMinor <= 0 || !selectedBeneficiaryId) {
      appAlert('Validation', 'Enter withdrawal amount and select a beneficiary.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitWithdrawalFoundationApi({
        currency,
        payoutMode,
        amountMinor,
        beneficiaryId: selectedBeneficiaryId,
        idempotencyKey: `wd-${currency}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });
      setAmountInput('');
      await loadAll();
      appAlert('Withdrawal Submitted', res.message || 'Withdrawal request submitted.');
    } catch (err: any) {
      appAlert('Withdrawal Unavailable', err?.message || 'Unable to submit withdrawal.');
    } finally {
      setSubmitting(false);
    }
  };

  const availableCashPaise = summary?.availableBalancePaise || 0;
  const reservedCashPaise = summary?.reservedWithdrawalPaise || 0;
  const promoPoints = summary?.pointsBalance || 0;
  const kycStatus = summary?.kycStatus || policy?.kycStatus || 'NOT_SUBMITTED';

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Withdrawals &amp; Payouts</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadAll();
            }}
            tintColor="#7C3AED"
          />
        }
      >
        {loading ? (
          <ActivityIndicator size="large" color="#7C3AED" style={{ marginVertical: 24 }} />
        ) : (
          <>
            {/* Separated Balances Card */}
            <View style={styles.balanceCard}>
              <Text style={styles.balanceEyebrow}>WITHDRAWABLE CASH BALANCE</Text>
              <Text style={styles.balanceValue}>
                ₹{(availableCashPaise / 100).toFixed(2)}
              </Text>
              {policy?.paisePerUsd ? (
                <Text style={styles.rateNote}>
                  Configured USD Reference: 1 USD = ₹{(policy.paisePerUsd / 100).toFixed(2)}
                </Text>
              ) : (
                <Text style={styles.rateNote}>
                  USD conversion rate is Admin-configured when enabled
                </Text>
              )}

              <View style={styles.subBalancesRow}>
                <View style={styles.subBalanceBox}>
                  <Text style={styles.subBalanceLbl}>Pending / Reserved</Text>
                  <Text style={styles.subBalanceVal}>₹{(reservedCashPaise / 100).toFixed(2)}</Text>
                </View>
                <View style={styles.subBalanceBox}>
                  <Text style={styles.subBalanceLbl}>Promotional Points (Non-Cash)</Text>
                  <Text style={styles.subBalanceVal}>{promoPoints.toLocaleString()} PTS</Text>
                </View>
              </View>
            </View>

            {/* KYC Status Banner */}
            <View style={styles.kycCard}>
              <View style={{ flex: 1 }}>
                <View style={styles.rowGap}>
                  <ShieldCheck size={16} color={kycStatus === 'VERIFIED' ? '#059669' : '#B45309'} />
                  <Text style={styles.kycTitle}>KYC Status: {kycStatus}</Text>
                </View>
                <Text style={styles.kycSub}>
                  {kycStatus === 'VERIFIED'
                    ? 'Identity verified for eligible cash payouts.'
                    : 'KYC verification is required before cash withdrawals can be processed.'}
                </Text>
              </View>
              {kycStatus !== 'VERIFIED' ? (
                <TouchableOpacity
                  style={styles.kycBtn}
                  onPress={() => navigation.navigate('KycUpload')}
                >
                  <Text style={styles.kycBtnTxt}>Verify KYC</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Payout Readiness / Disabled Disclosure */}
            {!payoutsReady ? (
              <View style={styles.disabledBanner}>
                <AlertTriangle size={18} color="#92400E" />
                <Text style={styles.disabledText}>
                  {policy?.emergencyDisabled
                    ? 'Withdrawals are currently paused by Administrator emergency lock.'
                    : 'Real INR & USD payouts remain disabled until authorized payout providers and compliance requirements are verified. Promotional points never auto-convert to cash.'}
                </Text>
              </View>
            ) : null}

            {/* Currency & Payout Method Selection */}
            <View style={styles.sectionCard}>
              <Text style={styles.cardTitle}>1. Select Currency &amp; Method</Text>
              <View style={styles.toggleRow}>
                {(['INR', 'USD'] as const).map((c) => {
                  const active = currency === c;
                  const enabledFlag = c === 'INR' ? policy?.inrEnabled : policy?.usdEnabled;
                  return (
                    <TouchableOpacity
                      key={c}
                      style={[styles.choiceBtn, active && styles.choiceBtnActive]}
                      onPress={() => handleSelectCurrency(c)}
                    >
                      <Text style={[styles.choiceTxt, active && styles.choiceTxtActive]}>
                        {c === 'INR' ? 'INR (₹ Indian Rupee)' : 'USD ($ US Dollar)'}
                      </Text>
                      <Text style={[styles.choiceSub, active && { color: '#FEF08A' }]}>
                        {enabledFlag && policy?.livePayoutsEnabled ? 'Enabled' : 'Disabled'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.toggleRow}>
                {currency === 'INR' ? (
                  <>
                    <TouchableOpacity
                      style={[styles.methodChip, payoutMode === 'INR_BANK' && styles.methodChipActive]}
                      onPress={() => {
                        setPayoutMode('INR_BANK');
                        setSelectedBeneficiaryId('');
                      }}
                    >
                      <Building2 size={14} color={payoutMode === 'INR_BANK' ? '#FFFFFF' : '#5B21B6'} />
                      <Text style={[styles.methodTxt, payoutMode === 'INR_BANK' && { color: '#FFFFFF' }]}>
                        Bank Account
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.methodChip, payoutMode === 'UPI' && styles.methodChipActive]}
                      onPress={() => {
                        setPayoutMode('UPI');
                        setSelectedBeneficiaryId('');
                      }}
                    >
                      <Text style={[styles.methodTxt, payoutMode === 'UPI' && { color: '#FFFFFF' }]}>
                        UPI Payout
                      </Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <View style={[styles.methodChip, styles.methodChipActive, { flex: 1 }]}>
                    <Globe size={14} color="#FFFFFF" />
                    <Text style={[styles.methodTxt, { color: '#FFFFFF' }]}>
                      USD International Bank (SWIFT / IBAN)
                    </Text>
                  </View>
                )}
              </View>

              {activeLimits ? (
                <Text style={styles.limitInfo}>
                  Limits: {formatMinor(activeLimits.minMinor, currency)} –{' '}
                  {formatMinor(activeLimits.maxMinor, currency)} • Daily cap:{' '}
                  {formatMinor(activeLimits.dailyLimitMinor, currency)} • Countries:{' '}
                  {(policy?.supportedCountries || ['IN', 'US']).join(', ')}
                </Text>
              ) : null}
            </View>

            {/* Beneficiary Management */}
            <View style={styles.sectionCard}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>2. Payout Beneficiary</Text>
                <TouchableOpacity style={styles.addBenBtn} onPress={handleOpenAddBeneficiary}>
                  <Plus size={14} color="#FFFFFF" />
                  <Text style={styles.addBenTxt}>Add Beneficiary</Text>
                </TouchableOpacity>
              </View>

              {matchingBeneficiaries.length === 0 ? (
                <Text style={styles.emptyHistoryText}>
                  No saved {currency} ({payoutMode.replace(/_/g, ' ')}) beneficiary yet.
                </Text>
              ) : (
                matchingBeneficiaries.map((b) => {
                  const selected = selectedBeneficiaryId === b.id;
                  return (
                    <TouchableOpacity
                      key={b.id}
                      style={[styles.benRow, selected && styles.benRowActive]}
                      onPress={() => setSelectedBeneficiaryId(b.id)}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.benLabel}>{b.label}</Text>
                        <Text style={styles.benSub}>
                          {b.details.accountHolderName} •{' '}
                          {b.details.upiId || b.details.accountNumberMasked || b.details.swiftBic}{' '}
                          ({b.countryCode})
                        </Text>
                        <Text style={styles.benStatus}>
                          Verification: {b.verificationStatus}
                          {b.rejectionReason ? ` — ${b.rejectionReason}` : ''}
                        </Text>
                      </View>
                      <TouchableOpacity
                        onPress={() =>
                          deleteBeneficiaryApi(b.id).then(loadAll).catch(() => {})
                        }
                        style={{ padding: 6 }}
                      >
                        <Trash2 size={16} color="#DC2626" />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>

            {/* Amount, Charges & Final Receivable */}
            <View style={styles.sectionCard}>
              <Text style={styles.cardTitle}>3. Withdrawal Amount ({currency})</Text>
              <TextInput
                placeholder={currency === 'INR' ? 'Enter INR amount (e.g. 500)' : 'Enter USD amount (e.g. 25)'}
                placeholderTextColor="#94A3B8"
                keyboardType="decimal-pad"
                value={amountInput}
                onChangeText={setAmountInput}
                style={styles.input}
              />

              <View style={styles.breakdownBox}>
                <View style={styles.rowBetween}>
                  <Text style={styles.breakLbl}>Withdrawal Amount</Text>
                  <Text style={styles.breakVal}>{formatMinor(amountMinor, currency)}</Text>
                </View>
                <View style={styles.rowBetween}>
                  <Text style={styles.breakLbl}>Transaction Charges</Text>
                  <Text style={styles.breakVal}>-{formatMinor(charges.feeMinor, currency)}</Text>
                </View>
                <View style={[styles.rowBetween, styles.breakTotalRow]}>
                  <Text style={styles.breakTotalLbl}>Final Receivable</Text>
                  <Text style={styles.breakTotalVal}>{formatMinor(charges.netMinor, currency)}</Text>
                </View>
              </View>

              <TouchableOpacity
                disabled={!payoutsReady || submitting}
                style={[styles.submitBtn, (!payoutsReady || submitting) && styles.submitBtnDisabled]}
                onPress={handleSubmitWithdrawal}
              >
                <Text style={styles.submitBtnTxt}>
                  {!payoutsReady
                    ? 'Payouts Disabled Pending Verification'
                    : submitting
                    ? 'Submitting...'
                    : `Request ${currency} Withdrawal`}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Withdrawal Transaction History */}
            <View style={styles.sectionCard}>
              <Text style={styles.cardTitle}>Withdrawal Transaction History</Text>
              {withdrawals.length === 0 ? (
                <View style={styles.emptyHistoryBox}>
                  <Clock size={20} color="#94A3B8" />
                  <Text style={styles.emptyHistoryText}>No withdrawal transactions yet</Text>
                </View>
              ) : (
                withdrawals.map((w) => (
                  <View key={w.id} style={styles.historyRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.historyDesc}>
                        {w.referenceNumber} • {w.currency} ({w.payoutMode.replace(/_/g, ' ')})
                      </Text>
                      <Text style={styles.historyDate}>
                        {new Date(w.createdAt).toLocaleString()} • Fee:{' '}
                        {formatMinor(w.feeMinor, w.currency)} • Net:{' '}
                        {formatMinor(w.netPayoutMinor, w.currency)}
                      </Text>
                      {w.payoutReference ? (
                        <Text style={styles.refTxt}>Payout Ref: {w.payoutReference}</Text>
                      ) : null}
                      {w.rejectionReason ? (
                        <Text style={styles.rejectTxt}>Reason: {w.rejectionReason}</Text>
                      ) : null}
                    </View>
                    <View style={styles.historyRight}>
                      <Text style={styles.historyAmt}>{formatMinor(w.payoutMinor, w.currency)}</Text>
                      <View style={styles.statusPill}>
                        <Text style={styles.historyStatus}>{formatStatusLabel(w.status)}</Text>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* Add Beneficiary Modal */}
      <Modal visible={showBenModal} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.modalBackdrop, { paddingBottom: Math.max(insets.bottom, 20) }]}
        >
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              <Text style={styles.modalTitle}>Add {currency} Payout Beneficiary</Text>
              <TextInput
                placeholder="Nickname / Label (e.g. Primary HDFC)"
                placeholderTextColor="#94A3B8"
                value={benLabel}
                onChangeText={setBenLabel}
                style={styles.input}
              />
              <TextInput
                placeholder="Account Holder Name *"
                placeholderTextColor="#94A3B8"
                value={benHolder}
                onChangeText={setBenHolder}
                style={styles.input}
              />
              <TextInput
                placeholder="Country Code (IN / US)"
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
                value={benCountry}
                onChangeText={setBenCountry}
                style={styles.input}
              />
              {benMethod === 'UPI' ? (
                <TextInput
                  placeholder="UPI ID (example@bank) *"
                  placeholderTextColor="#94A3B8"
                  autoCapitalize="none"
                  value={benUpi}
                  onChangeText={setBenUpi}
                  style={styles.input}
                />
              ) : benMethod === 'INR_BANK' ? (
                <>
                  <TextInput
                    placeholder="Bank Name"
                    placeholderTextColor="#94A3B8"
                    value={benBankName}
                    onChangeText={setBenBankName}
                    style={styles.input}
                  />
                  <TextInput
                    placeholder="Account Number *"
                    placeholderTextColor="#94A3B8"
                    keyboardType="number-pad"
                    value={benAcct}
                    onChangeText={setBenAcct}
                    style={styles.input}
                  />
                  <TextInput
                    placeholder="IFSC Code (e.g. HDFC0001234) *"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="characters"
                    value={benIfsc}
                    onChangeText={setBenIfsc}
                    style={styles.input}
                  />
                </>
              ) : (
                <>
                  <TextInput
                    placeholder="International Bank Name"
                    placeholderTextColor="#94A3B8"
                    value={benBankName}
                    onChangeText={setBenBankName}
                    style={styles.input}
                  />
                  <TextInput
                    placeholder="SWIFT / BIC Code *"
                    placeholderTextColor="#94A3B8"
                    autoCapitalize="characters"
                    value={benSwift}
                    onChangeText={setBenSwift}
                    style={styles.input}
                  />
                  <TextInput
                    placeholder="IBAN or Routing Number *"
                    placeholderTextColor="#94A3B8"
                    value={benIban}
                    onChangeText={setBenIban}
                    style={styles.input}
                  />
                </>
              )}
              <View style={styles.toggleRow}>
                <TouchableOpacity
                  style={[styles.choiceBtn, { flex: 1 }]}
                  onPress={() => setShowBenModal(false)}
                >
                  <Text style={styles.choiceTxt}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.choiceBtn, styles.choiceBtnActive, { flex: 1 }]}
                  onPress={handleSaveBeneficiary}
                  disabled={savingBen}
                >
                  <Text style={[styles.choiceTxt, styles.choiceTxtActive]}>
                    {savingBen ? 'Saving...' : 'Save Beneficiary'}
                  </Text>
                </TouchableOpacity>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17.5, fontWeight: '900', color: '#211A35' },
  scrollContent: { padding: 16, gap: 14 },
  balanceCard: { backgroundColor: '#5B21B6', borderRadius: 20, padding: 18, gap: 6 },
  balanceEyebrow: { fontSize: 10.5, fontWeight: '800', color: '#FACC15', letterSpacing: 0.7 },
  balanceValue: { fontSize: 28, fontWeight: '900', color: '#FFFFFF' },
  rateNote: { fontSize: 11.5, color: '#DDD6FE', fontWeight: '600' },
  subBalancesRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  subBalanceBox: { flex: 1, backgroundColor: 'rgba(15, 10, 40, 0.28)', borderRadius: 12, padding: 10 },
  subBalanceLbl: { color: '#CBD5E1', fontSize: 10.5, fontWeight: '600' },
  subBalanceVal: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', marginTop: 2 },
  kycCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EDE9FE',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kycTitle: { fontSize: 13.5, fontWeight: '800', color: '#211A35' },
  kycSub: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  kycBtn: { backgroundColor: '#7C3AED', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  kycBtnTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  disabledBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  disabledText: { flex: 1, fontSize: 12, color: '#92400E', lineHeight: 17, fontWeight: '600' },
  sectionCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#ECE8F3', gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#211A35' },
  toggleRow: { flexDirection: 'row', gap: 8 },
  choiceBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    backgroundColor: '#F5F3FF',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
  },
  choiceBtnActive: { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
  choiceTxt: { fontSize: 12, fontWeight: '800', color: '#5B21B6' },
  choiceTxtActive: { color: '#FFFFFF' },
  choiceSub: { fontSize: 10.5, fontWeight: '700', color: '#64748B', marginTop: 2 },
  methodChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingVertical: 9,
  },
  methodChipActive: { backgroundColor: '#5B21B6', borderColor: '#5B21B6' },
  methodTxt: { fontSize: 12, fontWeight: '800', color: '#5B21B6' },
  limitInfo: { fontSize: 11.5, color: '#64748B', lineHeight: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  addBenBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#7C3AED', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9 },
  addBenTxt: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' },
  benRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  benRowActive: { borderColor: '#7C3AED', backgroundColor: '#FAF5FF' },
  benLabel: { fontSize: 13.5, fontWeight: '800', color: '#211A35' },
  benSub: { fontSize: 11.5, color: '#475569', marginTop: 2 },
  benStatus: { fontSize: 11, fontWeight: '700', color: '#7C3AED', marginTop: 2 },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
    color: '#0F172A',
  },
  breakdownBox: { backgroundColor: '#F8F7FC', borderRadius: 12, padding: 12, gap: 6 },
  breakLbl: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  breakVal: { fontSize: 12.5, color: '#211A35', fontWeight: '700' },
  breakTotalRow: { borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 6, marginTop: 2 },
  breakTotalLbl: { fontSize: 13, color: '#211A35', fontWeight: '900' },
  breakTotalVal: { fontSize: 14, color: '#5B21B6', fontWeight: '900' },
  submitBtn: { backgroundColor: '#7C3AED', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  submitBtnDisabled: { backgroundColor: '#94A3B8' },
  submitBtnTxt: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '900' },
  emptyHistoryBox: { backgroundColor: '#F8F7FC', borderRadius: 12, padding: 18, alignItems: 'center', gap: 6 },
  emptyHistoryText: { fontSize: 12, color: '#94A3B8' },
  historyRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F1F5F9', gap: 10 },
  historyDesc: { fontSize: 12.5, fontWeight: '800', color: '#211A35' },
  historyDate: { fontSize: 11, color: '#64748B', marginTop: 2 },
  refTxt: { fontSize: 11, color: '#059669', fontWeight: '700', marginTop: 2 },
  rejectTxt: { fontSize: 11, color: '#DC2626', fontWeight: '600', marginTop: 2 },
  historyRight: { alignItems: 'flex-end', gap: 4 },
  historyAmt: { fontSize: 13, fontWeight: '900', color: '#211A35' },
  statusPill: { backgroundColor: '#F3E8FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  historyStatus: { fontSize: 10.5, fontWeight: '800', color: '#5B21B6' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 18 },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 18, maxHeight: '85%' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#211A35', marginBottom: 4 },
});
