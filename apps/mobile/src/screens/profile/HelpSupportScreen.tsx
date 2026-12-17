import React, { useEffect, useState } from 'react';
import {
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowLeft,
  MessageCircle,
  Mail,
  Clock,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { getPublicAppConfigApi } from '../../services/api/features.api';

export const HelpSupportScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;
  const [support, setSupport] = useState({
    whatsappNumber: '+91 9546252445',
    email: 'support@adpayon.com',
    timings: '10:00 AM - 7:00 PM (सोमवार - शनिवार)',
  });

  useEffect(() => {
    getPublicAppConfigApi()
      .then((cfg) => {
        if (cfg?.supportDetails) {
          setSupport({
            whatsappNumber: cfg.supportDetails.whatsappNumber,
            email: cfg.supportDetails.email,
            timings: cfg.supportDetails.timings,
          });
        }
      })
      .catch(() => {});
  }, []);

  const faqs = [
    {
      q: 'Coins कब मिलते हैं?',
      a: 'Task और Activity पूरी करने के तुरंत बाद या Offer review complete होने पर 24 घंटे के अंदर coins आपके wallet में add हो जाते हैं।',
    },
    {
      q: '1,000 Coins = कितने रुपये?',
      a: 'Adpayon में सभी रिवॉर्ड Points (PTS) के रूप में दिए जाते हैं। वास्तविक रिडेम्पशन रेट सक्रिय पॉलिसी के अनुसार लागू होता है।',
    },
    {
      q: 'Referral commission कब क्रेडिट होता है?',
      a: 'जैसे ही आपका रेफरल मेंबर कोई task या offer पूरा करता है, 5 Level commission तुरंत आपके वॉलेट में क्रेडिट हो जाता है।',
    },
    {
      q: 'KYC में कितना समय लगता है?',
      a: 'डॉक्यूमेंट्स सबमिट करने के 24 से 48 working hours के अंदर KYC verification पूरा हो जाता है।',
    },
    {
      q: 'न्यूनतम निकासी (Minimum Withdrawal) कितनी है?',
      a: 'Adpayon में न्यूनतम निकासी सीमा केवल ₹50 (5,000 coins) है।',
    },
  ];

  const handleWhatsApp = () => {
    const cleanPhone = support.whatsappNumber.replace(/[^0-9]/g, '');
    Linking.openURL(`https://wa.me/${cleanPhone}?text=Hello%20Adpayon%20Support`);
  };

  const handleEmail = () => {
    Linking.openURL(`mailto:${support.email}`);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Help & Support</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}>
        {/* Contact Support Options */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Customer Support</Text>
          <Text style={styles.cardSubtitle}>हम आपकी सहायता के लिए सदैव उपलब्ध हैं</Text>

          <TouchableOpacity activeOpacity={0.88} onPress={handleWhatsApp} style={styles.whatsappBtn}>
            <MessageCircle size={18} color="#FFFFFF" />
            <Text style={styles.whatsappBtnText}>WhatsApp पर Chat करें</Text>
          </TouchableOpacity>

          <TouchableOpacity activeOpacity={0.88} onPress={handleEmail} style={styles.emailBtn}>
            <Mail size={18} color="#7C3AED" />
            <Text style={styles.emailBtnText}>Email: {support.email}</Text>
          </TouchableOpacity>

          <View style={styles.timingRow}>
            <Clock size={15} color="#716A80" />
            <Text style={styles.timingText}>समय: {support.timings}</Text>
          </View>
        </View>

        {/* FAQs */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Frequently Asked Questions (FAQ)</Text>
          {faqs.map((faq, idx) => (
            <View key={idx} style={[styles.faqItem, idx !== faqs.length - 1 && styles.faqBorder]}>
              <Text style={styles.faqQ}>Q. {faq.q}</Text>
              <Text style={styles.faqA}>{faq.a}</Text>
            </View>
          ))}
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
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#ECE8F3', gap: 12 },
  cardTitle: { fontSize: 16, fontWeight: '900', color: '#211A35' },
  cardSubtitle: { fontSize: 12, color: '#716A80', marginTop: -6 },
  whatsappBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#10B981',
    paddingVertical: 12,
    borderRadius: 14,
  },
  whatsappBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  emailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingVertical: 12,
    borderRadius: 14,
  },
  emailBtnText: { color: '#7C3AED', fontSize: 13, fontWeight: '700' },
  timingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center', marginTop: 4 },
  timingText: { fontSize: 11, color: '#716A80', fontWeight: '500' },
  faqItem: { paddingVertical: 10, gap: 4 },
  faqBorder: { borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  faqQ: { fontSize: 13.5, fontWeight: '800', color: '#211A35' },
  faqA: { fontSize: 12, color: '#475569', lineHeight: 18 },
});
