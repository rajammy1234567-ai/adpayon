import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AlertTriangle, ArrowLeft, CheckCircle2, ShieldAlert, Trash2 } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { useDemoStore } from '../../store/demoStore';
import { deleteCustomerAccountApi, sendAccountDeletionOtpApi } from '../../services/api/auth.api';
import { ApiError } from '../../services/api/client';
import { appAlert } from '../../utils/feedback';

type Step = 'WARNING' | 'OTP' | 'FINAL_CONFIRM' | 'DONE';

export const DeleteAccountScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, clearLocalSession } = useAuthStore();
  const isDemoMode = useDemoStore((s) => s.isDemoMode);

  const [step, setStep] = useState<Step>('WARNING');
  const [requestId, setRequestId] = useState<string | undefined>(undefined);
  const [otp, setOtp] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testOtpHint, setTestOtpHint] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const maskedMobile = user?.mobile
    ? `+91 ••••••${user.mobile.slice(-4)}`
    : 'your registered mobile';

  const handleSendOtp = async () => {
    if (isDemoMode) {
      appAlert(
        'Demo Mode',
        'Demo reviewer accounts cannot be deleted. Please sign in with a real customer account to test deletion.'
      );
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await sendAccountDeletionOtpApi();
      setRequestId(res.data?.requestId);
      setCooldown(res.data?.cooldownSeconds ?? 60);
      setTestOtpHint(res.data?.testOtp || null);
      setStep('OTP');
    } catch (err: any) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Unable to send deletion OTP right now. Please try again.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleProceedToFinalConfirmation = () => {
    const cleanOtp = otp.replace(/\D/g, '');
    if (cleanOtp.length !== 6) {
      setErrorMsg('Please enter the 6-digit verification code sent to your mobile.');
      return;
    }
    setErrorMsg(null);
    setStep('FINAL_CONFIRM');
  };

  const handleConfirmPermanentDeletion = async () => {
    if (confirmText.trim().toUpperCase() !== 'DELETE') {
      setErrorMsg('Type DELETE in all caps to confirm permanent account deletion.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      await deleteCustomerAccountApi({
        otp: otp.replace(/\D/g, ''),
        requestId,
        confirmDeletion: true,
      });
      setStep('DONE');
      useDemoStore.getState().exitDemoMode();
      await clearLocalSession();
    } catch (err: any) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Account deletion could not be completed. Please try again.';
      setErrorMsg(msg);
      if (err instanceof ApiError && (err.code === 'INVALID_OTP' || err.code === 'EXPIRED_OR_NOT_FOUND' || err.code === 'MAX_ATTEMPTS_EXCEEDED')) {
        setStep('OTP');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Delete Account Permanently</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {step === 'WARNING' && (
          <View style={styles.card}>
            <View style={styles.iconBadge}>
              <AlertTriangle size={28} color="#DC2626" />
            </View>
            <Text style={styles.title}>Permanent Account Deletion</Text>
            <Text style={styles.subtitle}>
              This action permanently deletes your ADPAYON profile and logs you out across all devices. It cannot be undone.
            </Text>

            <View style={styles.infoBox}>
              <Text style={styles.infoHeading}>What will be deleted:</Text>
              <Text style={styles.infoItem}>• Your profile name, registered mobile number, email & KYC details</Text>
              <Text style={styles.infoItem}>• All active login sessions & push notification tokens</Text>
              <Text style={styles.infoItem}>• Access to unused promotional points & task streaks</Text>
            </View>

            <View style={styles.retentionBox}>
              <Text style={styles.retentionHeading}>What is retained for compliance:</Text>
              <Text style={styles.retentionItem}>
                • Immutable wallet ledger entries, withdrawal records, and anonymized referral tree IDs are retained strictly for legal, tax, and anti-fraud compliance without personal contact details.
              </Text>
              <Text style={styles.retentionItem}>
                • Accounts with pending withdrawal requests cannot be deleted until resolved.
              </Text>
            </View>

            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={loading}
              onPress={handleSendOtp}
              style={styles.dangerButton}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.dangerButtonText}>Send Verification OTP to {maskedMobile}</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {step === 'OTP' && (
          <View style={styles.card}>
            <View style={styles.iconBadge}>
              <ShieldAlert size={28} color="#7C3AED" />
            </View>
            <Text style={styles.title}>Verify Your Mobile Number</Text>
            <Text style={styles.subtitle}>
              Enter the 6-digit account deletion OTP sent to {maskedMobile}. This code is valid only for deleting your account.
            </Text>

            {testOtpHint ? (
              <View style={styles.testOtpBanner}>
                <Text style={styles.testOtpText}>Staging Test OTP: {testOtpHint}</Text>
              </View>
            ) : null}

            <TextInput
              value={otp}
              onChangeText={(val) => setOtp(val.replace(/\D/g, '').slice(0, 6))}
              placeholder="Enter 6-digit OTP"
              placeholderTextColor="#94A3B8"
              keyboardType="number-pad"
              maxLength={6}
              style={styles.input}
            />

            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleProceedToFinalConfirmation}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Verify & Continue</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              disabled={cooldown > 0 || loading}
              onPress={handleSendOtp}
              style={styles.secondaryLink}
            >
              <Text style={styles.secondaryLinkText}>
                {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend Deletion OTP'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {step === 'FINAL_CONFIRM' && (
          <View style={styles.card}>
            <View style={styles.iconBadge}>
              <Trash2 size={28} color="#DC2626" />
            </View>
            <Text style={styles.title}>Final Confirmation</Text>
            <Text style={styles.subtitle}>
              Type <Text style={{ fontWeight: '900', color: '#DC2626' }}>DELETE</Text> below to permanently delete your ADPAYON account.
            </Text>

            <TextInput
              value={confirmText}
              onChangeText={setConfirmText}
              placeholder="Type DELETE"
              placeholderTextColor="#94A3B8"
              autoCapitalize="characters"
              style={styles.input}
            />

            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={loading}
              onPress={handleConfirmPermanentDeletion}
              style={styles.dangerButton}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.dangerButtonText}>Permanently Delete Account</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              disabled={loading}
              onPress={() => navigation.goBack()}
              style={styles.secondaryLink}
            >
              <Text style={styles.secondaryLinkText}>Cancel and Keep My Account</Text>
            </TouchableOpacity>
          </View>
        )}

        {step === 'DONE' && (
          <View style={styles.card}>
            <View style={[styles.iconBadge, { backgroundColor: '#DCFCE7' }]}>
              <CheckCircle2 size={28} color="#16A34A" />
            </View>
            <Text style={styles.title}>Account Deleted</Text>
            <Text style={styles.subtitle}>
              Your ADPAYON account has been permanently deleted and all local credentials have been cleared.
            </Text>
          </View>
        )}
      </ScrollView>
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
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: '#211A35' },
  scrollContent: { padding: 16 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 18, fontWeight: '900', color: '#211A35', textAlign: 'center' },
  subtitle: {
    marginTop: 8,
    fontSize: 13.5,
    lineHeight: 20,
    color: '#5B536E',
    textAlign: 'center',
  },
  infoBox: {
    marginTop: 18,
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
    gap: 6,
  },
  infoHeading: { fontSize: 13, fontWeight: '800', color: '#991B1B' },
  infoItem: { fontSize: 12.5, lineHeight: 18, color: '#7F1D1D' },
  retentionBox: {
    marginTop: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  retentionHeading: { fontSize: 13, fontWeight: '800', color: '#334155' },
  retentionItem: { fontSize: 12.5, lineHeight: 18, color: '#475569' },
  input: {
    marginTop: 18,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D8D1E8',
    backgroundColor: '#FAF9FD',
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: '700',
    color: '#211A35',
    textAlign: 'center',
    letterSpacing: 2,
  },
  testOtpBanner: {
    marginTop: 14,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
  },
  testOtpText: { fontSize: 13, fontWeight: '800', color: '#5B21B6' },
  errorText: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '700',
    color: '#DC2626',
    textAlign: 'center',
  },
  dangerButton: {
    marginTop: 18,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  primaryButton: {
    marginTop: 18,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  secondaryLink: { marginTop: 14, alignItems: 'center', paddingVertical: 6 },
  secondaryLinkText: { color: '#7C3AED', fontSize: 13.5, fontWeight: '700' },
});
