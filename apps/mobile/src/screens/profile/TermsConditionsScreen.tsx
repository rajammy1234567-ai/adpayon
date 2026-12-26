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

export const TermsConditionsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Terms & Conditions</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}>
        <View style={styles.card}>
          <Text style={styles.title}>1. Eligibility & Registration</Text>
          <Text style={styles.text}>
            Adpayon सेवाओं का उपयोग करने के लिए उपयोगकर्ता की आयु कम से कम 18 वर्ष होनी चाहिए। एक व्यक्ति केवल एक वैध खाते का उपयोग कर सकता है।
          </Text>

          <Text style={styles.title}>2. Earning Policy & Rewards</Text>
          <Text style={styles.text}>
            सभी tasks, video watch, quiz और offers के रिवॉर्ड Points (PTS) के रूप में दिए जाते हैं। वास्तविक रिडेम्पशन रेट सक्रिय पॉलिसी के अनुसार लागू होता है। किसी भी प्रकार के ऑटोमेशन, बॉट या फेक सबमिशन पर खाता बिना किसी पूर्व सूचना के स्थायी रूप से निलंबित कर दिया जाएगा।
          </Text>

          <Text style={styles.title}>3. Referral & 8-Level Network Program</Text>
          <Text style={styles.text}>
            रेफरल कमीशन वास्तविक और सक्रिय उपयोगकर्ताओं के जुड़ने और उनके टास्क पूरे करने पर ही मान्य होगा। फेक रेफरल्स के कारण अर्जित की गई राशि को रद्द किया जा सकता है।
          </Text>

          <Text style={styles.title}>4. KYC & Withdrawals</Text>
          <Text style={styles.text}>
            निकासी प्राप्त करने के लिए वैध PAN और आधार नंबर के साथ KYC सत्यापन आवश्यक है। निकासी सीधे उपयोगकर्ता द्वारा दिए गए बैंक खाते या UPI ID में भेजी जाती है।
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
