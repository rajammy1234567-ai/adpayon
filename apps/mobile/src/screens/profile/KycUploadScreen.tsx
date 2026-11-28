import React, { useState } from 'react';
import { appAlert } from '../../utils/feedback';
import {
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
import {
  ArrowLeft,
  ShieldCheck,
  Upload,
  CheckCircle2,
  Building,
  Smartphone,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { ProofImagePicker } from '../../components/ui/ProofImagePicker';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';

export const KycUploadScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, updateUser } = useAuthStore();
  const bottomSpacing = useBottomTabSpacing() + 30;

  const [fullName, setFullName] = useState(user?.name || '');
  const [panNumber, setPanNumber] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [payoutMode, setPayoutMode] = useState<'UPI' | 'BANK'>('UPI');
  const [upiId, setUpiId] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [confirmBankAccount, setConfirmBankAccount] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [bankName, setBankName] = useState('');

  const [panPhoto, setPanPhoto] = useState('');
  const [aadhaarFront, setAadhaarFront] = useState('');
  const [aadhaarBack, setAadhaarBack] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (!fullName.trim() || !panNumber.trim() || !aadhaarNumber.trim()) {
      appAlert('Required Fields', 'कृपया नाम, PAN और आधार नंबर भरें।');
      return;
    }
    if (payoutMode === 'UPI' && !upiId.trim()) {
      appAlert('Required Field', 'कृपया valid UPI ID डालें।');
      return;
    }
    if (payoutMode === 'BANK' && (!bankAccount.trim() || !ifsc.trim())) {
      appAlert('Required Fields', 'कृपया Account Number और IFSC Code भरें।');
      return;
    }

    setIsSubmitting(true);
    try {
      const { submitKycApi } = await import('../../services/api/wallet.api');
      await submitKycApi({
        panNumber: panNumber.trim().toUpperCase(),
        aadhaarLast4: aadhaarNumber.trim().slice(-4),
        accountHolderName: fullName.trim(),
        bankAccount: bankAccount.trim() || undefined,
        ifscCode: ifsc.trim().toUpperCase() || undefined,
      });

      updateUser({
        isKycVerified: true,
        kycDetails: {
          panMasked: `${panNumber.slice(0, 5)}****${panNumber.slice(-1)}`,
          aadhaarLast4: aadhaarNumber.slice(-4),
          bankAccountMasked: bankAccount ? `XXXXXXXX${bankAccount.slice(-4)}` : undefined,
          ifsc: ifsc.toUpperCase(),
          accountHolderName: fullName,
          upiIdMasked: upiId,
          status: 'VERIFIED',
          verifiedAt: new Date().toISOString(),
        },
      });

      appAlert(
        'KYC Verified Successfully 🛡️',
        'आपका KYC सत्यापित हो गया है। Withdraw limits active हो गई हैं!',
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
    } catch (err: any) {
      appAlert('KYC Submission Failed', err?.message || 'Unable to verify KYC details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>KYC Verification</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Verification Notice */}
        <View style={styles.noticeCard}>
          <ShieldCheck size={20} color="#7C3AED" />
          <Text style={styles.noticeText}>
            KYC 24-48 घंटे में verify हो जाएगा। गलत document देने पर account block हो सकता है।
          </Text>
        </View>

        {/* Identity Details Card */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Identity Details</Text>

          <Text style={styles.inputLabel}>Full Name (PAN के अनुसार) *</Text>
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="PAN कार्ड पर लिखा पूरा नाम"
            placeholderTextColor="#94A3B8"
            style={styles.textInput}
          />

          <Text style={styles.inputLabel}>PAN Number *</Text>
          <TextInput
            value={panNumber}
            onChangeText={(t) => setPanNumber(t.toUpperCase())}
            placeholder="ABCDE1234F"
            placeholderTextColor="#94A3B8"
            autoCapitalize="characters"
            maxLength={10}
            style={styles.textInput}
          />

          <Text style={styles.inputLabel}>Aadhaar Number *</Text>
          <TextInput
            value={aadhaarNumber}
            onChangeText={setAadhaarNumber}
            placeholder="12 digit Aadhaar number"
            placeholderTextColor="#94A3B8"
            keyboardType="number-pad"
            maxLength={12}
            style={styles.textInput}
          />
        </View>

        {/* Document Photos Card */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Document Photos</Text>

          <Text style={styles.inputLabel}>PAN Card Photo *</Text>
          <ProofImagePicker onProofUploaded={(proof) => { if (proof) setPanPhoto(proof.fileId); }} />

          <Text style={styles.inputLabel}>Aadhaar Front Photo *</Text>
          <ProofImagePicker onProofUploaded={(proof) => { if (proof) setAadhaarFront(proof.fileId); }} />

          <Text style={styles.inputLabel}>Aadhaar Back Photo *</Text>
          <ProofImagePicker onProofUploaded={(proof) => { if (proof) setAadhaarBack(proof.fileId); }} />
        </View>

        {/* Payout Method Toggle Card */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Payout Method</Text>

          <View style={styles.toggleRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setPayoutMode('UPI')}
              style={[styles.toggleBtn, payoutMode === 'UPI' && styles.toggleBtnActive]}
            >
              <Smartphone size={16} color={payoutMode === 'UPI' ? '#FFFFFF' : '#716A80'} />
              <Text style={[styles.toggleBtnText, payoutMode === 'UPI' && styles.toggleBtnTextActive]}>
                UPI ID
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => setPayoutMode('BANK')}
              style={[styles.toggleBtn, payoutMode === 'BANK' && styles.toggleBtnActive]}
            >
              <Building size={16} color={payoutMode === 'BANK' ? '#FFFFFF' : '#716A80'} />
              <Text style={[styles.toggleBtnText, payoutMode === 'BANK' && styles.toggleBtnTextActive]}>
                Bank Account
              </Text>
            </TouchableOpacity>
          </View>

          {payoutMode === 'UPI' ? (
            <View style={{ gap: 8, marginTop: 10 }}>
              <Text style={styles.inputLabel}>UPI ID (e.g. name@okhdfcbank) *</Text>
              <TextInput
                value={upiId}
                onChangeText={setUpiId}
                placeholder="name@upi"
                placeholderTextColor="#94A3B8"
                autoCapitalize="none"
                style={styles.textInput}
              />
            </View>
          ) : (
            <View style={{ gap: 10, marginTop: 10 }}>
              <Text style={styles.inputLabel}>Bank Account Number *</Text>
              <TextInput
                value={bankAccount}
                onChangeText={setBankAccount}
                placeholder="Account Number"
                placeholderTextColor="#94A3B8"
                keyboardType="number-pad"
                style={styles.textInput}
              />

              <Text style={styles.inputLabel}>IFSC Code *</Text>
              <TextInput
                value={ifsc}
                onChangeText={(t) => setIfsc(t.toUpperCase())}
                placeholder="HDFC0001234"
                placeholderTextColor="#94A3B8"
                autoCapitalize="characters"
                style={styles.textInput}
              />

              <Text style={styles.inputLabel}>Bank Name</Text>
              <TextInput
                value={bankName}
                onChangeText={setBankName}
                placeholder="e.g. HDFC Bank, SBI"
                placeholderTextColor="#94A3B8"
                style={styles.textInput}
              />
            </View>
          )}
        </View>

        {/* Submit Button */}
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={handleSubmit}
          disabled={isSubmitting}
          style={styles.submitBtn}
        >
          <Text style={styles.submitBtnText}>KYC Submit करें</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F7FC',
  },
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
  headerTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#211A35',
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F3E8FF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    color: '#6B21A8',
    lineHeight: 17,
    fontWeight: '600',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    gap: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: '#211A35',
    marginBottom: 4,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginTop: 2,
  },
  textInput: {
    backgroundColor: '#F8F7FC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#211A35',
  },
  toggleRow: {
    flexDirection: 'row',
    gap: 10,
  },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    paddingVertical: 10,
    borderRadius: 12,
  },
  toggleBtnActive: {
    backgroundColor: '#7C3AED',
  },
  toggleBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#716A80',
  },
  toggleBtnTextActive: {
    color: '#FFFFFF',
  },
  submitBtn: {
    backgroundColor: '#7C3AED',
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: 'center',
    marginTop: 6,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
});
