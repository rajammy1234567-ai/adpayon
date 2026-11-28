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
import { ArrowLeft, Sparkles, ShieldCheck, Users, Zap } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';

export const AboutUsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>About Us • हमारे बारे में</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}>
        <View style={styles.heroBanner}>
          <Text style={styles.heroTitle}>Adpayon</Text>
          <Text style={styles.heroTagline}>Earn Like a Champion 🏆</Text>
          <Text style={styles.heroDesc}>
            भारत का सबसे विश्वसनीय Earning और Referral Platform जहाँ आप रोज़ाना micro-tasks, video watch, news reading, games और offers से असली पैसे कमा सकते हैं।
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.featureRow}>
            <View style={styles.iconCircle}><Sparkles size={20} color="#7C3AED" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.featureTitle}>आसान Earning Activities</Text>
              <Text style={styles.featureDesc}>Videos देखना, ताज़ा खबरें पढ़ना, Daily Quiz, Spin Wheel और गेम्स खेलकर रोज़ाना coins कमाएं।</Text>
            </View>
          </View>

          <View style={styles.featureRow}>
            <View style={styles.iconCircle}><Users size={20} color="#2563EB" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.featureTitle}>5 Level Team Income</Text>
              <Text style={styles.featureDesc}>अपनी टीम बनाएं और 5 Level तक अनलिमिटेड रेफरल बोनस और कमीशन लाइफटाइम पाएं।</Text>
            </View>
          </View>

          <View style={styles.featureRow}>
            <View style={styles.iconCircle}><Zap size={20} color="#059669" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.featureTitle}>Instant UPI & Bank Payout</Text>
              <Text style={styles.featureDesc}>न्यूनतम ₹50 होते ही सीधे अपने बैंक खाते या UPI ID में सुरक्षित निकासी पाएं।</Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionHeading}>हमारा उद्देश्य (Our Mission)</Text>
          <Text style={styles.bodyText}>
            Adpayon का मुख्य उद्देश्य हर भारतीय को अपने स्मार्टफोन के जरिए एक सुरक्षित और पारदर्शी इनकम का अवसर प्रदान करना है। हम डिजिटल इंडिया के विजन के साथ मिलकर लाखों उपयोगकर्ताओं को आर्थिक रूप से सशक्त बना रहे हैं।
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
  scrollContent: { padding: 16, gap: 14 },
  heroBanner: { backgroundColor: '#7C3AED', borderRadius: 20, padding: 20, alignItems: 'center' },
  heroTitle: { fontSize: 26, fontWeight: '900', color: '#FFFFFF' },
  heroTagline: { fontSize: 14, fontWeight: '700', color: '#FDE68A', marginTop: 4 },
  heroDesc: { fontSize: 12.5, color: '#E9D5FF', textAlign: 'center', marginTop: 10, lineHeight: 18 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#ECE8F3', gap: 14 },
  featureRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  iconCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F8F7FC', alignItems: 'center', justifyContent: 'center' },
  featureTitle: { fontSize: 14, fontWeight: '800', color: '#211A35' },
  featureDesc: { fontSize: 12, color: '#716A80', lineHeight: 17, marginTop: 2 },
  sectionHeading: { fontSize: 15, fontWeight: '800', color: '#211A35' },
  bodyText: { fontSize: 12.5, color: '#475569', lineHeight: 19 },
});
