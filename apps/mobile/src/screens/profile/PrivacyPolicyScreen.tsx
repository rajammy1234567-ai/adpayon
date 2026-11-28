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
            हम केवल खाता बनाने, सुरक्षा और भुगतान वितरण के लिए आवश्यक जानकारी जैसे नाम, मोबाइल नंबर, ईमेल और KYC पहचान पत्र एकत्र करते हैं।
          </Text>

          <Text style={styles.title}>2. How We Use Your Data</Text>
          <Text style={styles.text}>
            आपकी व्यक्तिगत जानकारी का उपयोग केवल आपके खाते के संचालन, रेफरल ट्रैकिंग, धोखाधड़ी की रोकथाम और सीधे भुगतान करने के लिए किया जाता है। हम कभी भी आपका डेटा किसी तीसरे पक्ष को नहीं बेचते।
          </Text>

          <Text style={styles.title}>3. Data Security & DPDP Compliance</Text>
          <Text style={styles.text}>
            हम भारतीय डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम (DPDP Act) का पूर्ण पालन करते हैं। सभी डेटा 256-बिट एन्क्रिप्शन के साथ सुरक्षित सर्वर पर संग्रहीत किए जाते हैं।
          </Text>

          <Text style={styles.title}>4. Account Deletion Right</Text>
          <Text style={styles.text}>
            उपयोगकर्ता किसी भी समय अपने प्रोफाइल सेटिंग्स में जाकर अपने खाते और संबंधित व्यक्तिगत डेटा को स्थायी रूप से हटाने का अनुरोध कर सकते हैं।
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
