import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatPaiseToRupees } from '@adpayon/shared';
import { appAlert } from '../../utils/feedback';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Header } from '../../components/ui/Header';
import { Input } from '../../components/ui/Input';
import { THEME } from '../../constants/theme';
import {
  fetchMyRechargesApi,
  fetchRechargeConfigApi,
  fetchRechargePlansApi,
  initiateRechargeApi,
  RechargeOperatorItem,
  RechargePlanApiItem,
  RechargeTxApiItem,
} from '../../services/api/recharge.api';

export const MobileRechargeScreen: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [isEnabled, setIsEnabled] = useState(false);
  const [isSynthetic, setIsSynthetic] = useState(false);
  const [availablePoints, setAvailablePoints] = useState(0);
  const [operators, setOperators] = useState<RechargeOperatorItem[]>([]);
  const [selectedOperator, setSelectedOperator] = useState('');
  const [plans, setPlans] = useState<RechargePlanApiItem[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<RechargePlanApiItem | null>(null);
  const [mobileNumber, setMobileNumber] = useState('');
  const [history, setHistory] = useState<RechargeTxApiItem[]>([]);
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
        `Required: ${selectedPlan.pointsRequired.toLocaleString()} pts, Available: ${availablePoints.toLocaleString()} pts.`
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
      <Header title="Mobile Recharge" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {isSynthetic ? (
          <View style={styles.sandboxBanner}>
            <Text style={styles.sandboxText}>SANDBOX MOCK MODE — No real recharge will be performed.</Text>
          </View>
        ) : !loading && !isEnabled ? (
          <View style={styles.sandboxBanner}>
            <Text style={styles.sandboxText}>
              PREVIEW MODE — Live recharge provider pending configuration. Submissions are disabled.
            </Text>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={THEME.colors.primary} />
          </View>
        ) : error ? (
          <Card style={styles.card}>
            <Text style={styles.errorText}>{error}</Text>
            <Button title="Retry" onPress={loadConfig} />
          </Card>
        ) : (
          <>
            <Card style={styles.card}>
              <Text style={styles.mutedText}>Redeemable Points Balance</Text>
              <Text style={styles.balanceText}>{availablePoints.toLocaleString()} pts</Text>
            </Card>

            <Card style={styles.card}>
              <Input
                label="10-Digit Mobile Number"
                placeholder="9876543210"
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
                    style={[
                      styles.chip,
                      selectedOperator === op.code && styles.chipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selectedOperator === op.code && styles.chipTextActive,
                      ]}
                    >
                      {op.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Available Plans</Text>
              {plans.map((p) => (
                <TouchableOpacity
                  key={p.planId}
                  onPress={() => setSelectedPlan(p)}
                  style={[
                    styles.planRow,
                    selectedPlan?.planId === p.planId && styles.planRowActive,
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.planTitle}>{p.title}</Text>
                    <Text style={styles.planSub}>{p.benefits}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.planAmount}>{formatPaiseToRupees(p.amountPaise)}</Text>
                    <Text style={styles.planPts}>{p.pointsRequired.toLocaleString()} pts</Text>
                  </View>
                </TouchableOpacity>
              ))}

              <Button
                title={
                  !isEnabled
                    ? 'Recharge Disabled (Provider Pending)'
                    : isProcessing
                    ? 'Processing…'
                    : 'Confirm Recharge'
                }
                isLoading={isProcessing}
                disabled={!isEnabled || isProcessing || !selectedPlan}
                onPress={handleRecharge}
                style={{ marginTop: 12 }}
              />
            </Card>
          </>
        )}

        {history.length > 0 ? (
          <Card style={styles.card}>
            <Text style={styles.sectionTitle}>Recent Recharges</Text>
            {history.slice(0, 10).map((item) => (
              <View key={item.id} style={styles.historyRow}>
                <View>
                  <Text style={styles.planTitle}>{item.rechargeCode}</Text>
                  <Text style={styles.planSub}>
                    {item.operatorCode} • {item.mobileMasked}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.planAmount}>{formatPaiseToRupees(item.amountPaise)}</Text>
                  <Text style={styles.planSub}>{item.status}</Text>
                </View>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.background },
  scroll: { padding: 16, gap: 12 },
  center: { paddingVertical: 40, alignItems: 'center' },
  card: { padding: 16, gap: 8 },
  sandboxBanner: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
  },
  sandboxText: { fontSize: 12, fontWeight: '700', color: '#92400E', textAlign: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: THEME.colors.textPrimary },
  balanceText: { fontSize: 24, fontWeight: '900', color: THEME.colors.primary },
  mutedText: { fontSize: 13, color: THEME.colors.textSecondary },
  errorText: { fontSize: 13, color: '#DC2626' },
  label: { fontSize: 12, fontWeight: '700', color: THEME.colors.textSecondary, marginTop: 8 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.colors.border,
  },
  chipActive: { backgroundColor: THEME.colors.primary, borderColor: THEME.colors.primary },
  chipText: { fontSize: 12, fontWeight: '600', color: THEME.colors.textPrimary },
  chipTextActive: { color: '#FFFFFF' },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    marginTop: 6,
  },
  planRowActive: { borderColor: THEME.colors.primary, backgroundColor: '#F5F3FF' },
  planTitle: { fontSize: 13, fontWeight: '700', color: THEME.colors.textPrimary },
  planSub: { fontSize: 11, color: THEME.colors.textSecondary },
  planAmount: { fontSize: 14, fontWeight: '800', color: THEME.colors.textPrimary },
  planPts: { fontSize: 11, color: THEME.colors.primary, fontWeight: '700' },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border,
  },
});
