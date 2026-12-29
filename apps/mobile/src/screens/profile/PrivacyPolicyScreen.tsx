import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';

export const PrivacyPolicyScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Privacy Policy</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}>
        <View style={styles.card}>
          <Text style={styles.title}>1. Data We Collect</Text>
          <Text style={styles.text}>
            We collect only the information required for OTP-based account security and platform features: your name, verified +91 mobile number, optional email, optional KYC verification details, push notification device token (if permitted), and task/learning activity.
          </Text>

          <Text style={styles.title}>2. Promotional Points, Referrals & Payouts</Text>
          <Text style={styles.text}>
            Promotional points earned from daily attendance, learning courses, games, or social media tasks are non-cash platform rewards and do not convert automatically into INR or USD cash. Real-money INR/USD payout integrations remain disabled until authorized payment partners and compliance checks are active. Financial product listings are informational previews only.
          </Text>

          <Text style={styles.title}>3. Advertising Status</Text>
          <Text style={styles.text}>
            Third-party AdMob advertising is currently disabled in this build. No live advertisements are served, and no ad-view rewards are offered.
          </Text>

          <Text style={styles.title}>4. Permanent Account Deletion & Retention</Text>
          <Text style={styles.text}>
            You can permanently delete your account anytime inside the app via Profile → Delete Account Permanently (verified via dedicated OTP) or online at https://adpayon-client-api.onrender.com/account-deletion. Personal profile details, active sessions, and push tokens are removed, while immutable financial ledger entries and anonymized referral tree IDs are retained strictly for legal, tax, and anti-fraud compliance.
          </Text>
        </View>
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
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '900', color: '#211A35' },
  scrollContent: { padding: 16 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: '#ECE8F3', gap: 12 },
  title: { fontSize: 14, fontWeight: '800', color: '#211A35', marginTop: 4 },
  text: { fontSize: 12.5, color: '#475569', lineHeight: 18 },
});
