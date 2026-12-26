import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
  BookOpen,
  Briefcase,
  CalendarCheck2,
  FileImage,
  HelpCircle,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Users,
  Video,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { RootStackParamList } from '../../navigation/types';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { getPublicAppConfigApi, PublicAppConfig } from '../../services/api/features.api';

const SECTION_ICONS: Record<string, React.ComponentType<{ size?: number; color?: string }>> = {
  social_media: Share2,
  business_promotion: Briefcase,
  live_meetings: Video,
  academy: BookOpen,
  marketing_materials: FileImage,
  shopping_offers: ShoppingBag,
  daily_attendance: CalendarCheck2,
  referral_network: Users,
  help_support: HelpCircle,
};

const FALLBACK_SECTIONS = {
  en: {
    tagline: 'Verified Digital Tasks, Learning & Community Rewards',
    overview:
      'ADPAYON is a transparent digital engagement platform where users complete verified tasks, learn practical digital skills, and track points and eligible rewards.',
    mission:
      'Our mission is to provide a compliant, Admin-governed digital participation platform with clear verification rules and reliable user support.',
    payoutDisclosure:
      'Promotional ADPAYON Points and eligible cash earnings are tracked separately. Future INR or USD withdrawals remain subject to KYC verification, Admin-configured limits, and authorized payout provider activation.',
    sections: [
      {
        key: 'social_media',
        title: 'Social Media Department',
        description:
          'Complete Admin-published social tasks, submit screenshot and post-link proofs directly without linking social accounts, and build streaks and badges.',
      },
      {
        key: 'business_promotion',
        title: 'Business Promotion',
        description:
          'Businesses can enroll for Admin verification, receive a Sponsor ID, and manage funded promotional campaigns.',
      },
      {
        key: 'live_meetings',
        title: 'Live Meetings & Training',
        description:
          'Join official ADPAYON training sessions and downline team calls via manual Zoom or Google Meet links with attendance verification.',
      },
      {
        key: 'academy',
        title: 'ADPAYON Academy',
        description:
          'Watch structured video lessons, complete quizzes, and track course progress and certificates.',
      },
      {
        key: 'marketing_materials',
        title: 'Marketing Materials',
        description:
          'Access Admin-approved posters, training videos, PDFs, and personalized referral QR sharing tools.',
      },
      {
        key: 'shopping_offers',
        title: 'Shopping & Offers',
        description:
          'Explore verified partner offers, curated news/videos, and partner shopping previews.',
      },
      {
        key: 'daily_attendance',
        title: 'Daily Attendance',
        description:
          'Check in once per IST day across a 7-day cycle to earn Admin-configured promotional attendance points.',
      },
      {
        key: 'referral_network',
        title: '8-Level Referral Network',
        description:
          'Build a genuine team across up to 8 referral levels (Level 1 direct and Levels 2-8 indirect). Rewards and eligibility are Admin-controlled.',
      },
      {
        key: 'help_support',
        title: 'Help & Support',
        description:
          'Submit in-app support tickets or contact our verified support desk via WhatsApp and email.',
      },
    ],
  },
  hi: {
    tagline: 'सत्यापित डिजिटल टास्क, लर्निंग और कम्युनिटी रिवॉर्ड्स',
    overview:
      'ADPAYON एक पारदर्शी डिजिटल एंगेजमेंट प्लेटफॉर्म है जहाँ उपयोगकर्ता सत्यापित टास्क पूरे कर सकते हैं, डिजिटल कौशल सीख सकते हैं और अपने पॉइंट्स व रिवॉर्ड्स ट्रैक कर सकते हैं।',
    mission:
      'हमारा उद्देश्य पारदर्शी वेरिफिकेशन नियमों, एडमिन-नियंत्रित रिवॉर्ड सिस्टम और भरोसेमंद सपोर्ट के साथ एक सुरक्षित डिजिटल प्लेटफॉर्म प्रदान करना है।',
    payoutDisclosure:
      'प्रमोशनल ADPAYON पॉइंट्स और पात्र कैश बैलेंस अलग-अलग ट्रैक किए जाते हैं। भविष्य की INR या USD निकासी KYC सत्यापन, एडमिन सीमाओं और अधिकृत पेआउट प्रोवाइडर सक्रिय होने के अधीन है।',
    sections: [
      {
        key: 'social_media',
        title: 'सोशल मीडिया विभाग',
        description:
          'सोशल अकाउंट लिंक किए बिना एडमिन-प्रकाशित टास्क पूरे करें, सीधे स्क्रीनशॉट व पोस्ट लिंक प्रूफ जमा करें और डेली स्ट्रीक व बैज हासिल करें।',
      },
      {
        key: 'business_promotion',
        title: 'बिजनेस प्रमोशन',
        description:
          'व्यवसाय एडमिन सत्यापन के लिए नामांकन कर सकते हैं और आधिकारिक स्पॉन्सर आईडी के साथ कैंपेन प्रबंधित कर सकते हैं।',
      },
      {
        key: 'live_meetings',
        title: 'लाइव मीटिंग्स और ट्रेनिंग',
        description:
          'आधिकारिक ट्रेनिंग और डाउनलाइन टीम मीटिंग्स (मैन्युअल Zoom या Google Meet लिंक) में भाग लें और अटेंडेंस कोड से बैज पाएं।',
      },
      {
        key: 'academy',
        title: 'ADPAYON अकादमी',
        description: 'वीडियो पाठ देखें, क्विज़ पूरा करें और अपनी लर्निंग प्रगति ट्रैक करें।',
      },
      {
        key: 'marketing_materials',
        title: 'मार्केटिंग मटेरियल',
        description: 'एडमिन द्वारा स्वीकृत पोस्टर, वीडियो, PDF और रेफरल QR टूल का उपयोग करें।',
      },
      {
        key: 'shopping_offers',
        title: 'शॉपिंग और ऑफर्स',
        description: 'सत्यापित पार्टनर ऑफर्स, न्यूज़/वीडियो और शॉपिंग पार्टनर प्रीव्यू देखें।',
      },
      {
        key: 'daily_attendance',
        title: 'डेली अटेंडेंस',
        description: '7-दिन के चक्र में प्रतिदिन IST समय के अनुसार चेक-इन करें और प्रमोशनल पॉइंट्स प्राप्त करें।',
      },
      {
        key: 'referral_network',
        title: '8-लेवल रेफरल नेटवर्क',
        description: 'अधिकतम 8 सत्यापित स्तरों तक अपनी टीम बनाएं। पात्रता और रिवॉर्ड एडमिन पॉलिसी द्वारा नियंत्रित होते हैं।',
      },
      {
        key: 'help_support',
        title: 'हेल्प और सपोर्ट',
        description: 'ऐप के भीतर सपोर्ट टिकट बनाएं या आधिकारिक WhatsApp और ईमेल पर सहायता प्राप्त करें।',
      },
    ],
  },
};

export const AboutUsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { i18n } = useTranslation();
  const bottomSpacing = useScreenBottomSpacing(40);
  const [lang, setLang] = useState<'en' | 'hi'>(i18n.language === 'hi' ? 'hi' : 'en');
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<PublicAppConfig | null>(null);

  useEffect(() => {
    getPublicAppConfigApi()
      .then((res) => setConfig(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const maxLevels = config?.referralConfig?.maxLevels || 8;
  const localeData = config?.aboutUs?.[lang] || FALLBACK_SECTIONS[lang];

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>About Us • हमारे बारे में</Text>
        <View style={styles.langToggle}>
          {(['en', 'hi'] as const).map((code) => (
            <TouchableOpacity
              key={code}
              style={[styles.langBtn, lang === code && styles.langBtnActive]}
              onPress={() => setLang(code)}
            >
              <Text style={[styles.langTxt, lang === code && styles.langTxtActive]}>
                {code.toUpperCase()}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}>
        <View style={styles.heroBanner}>
          <Text style={styles.heroTitle}>ADPAYON</Text>
          <Text style={styles.heroTagline}>{localeData.tagline}</Text>
          <Text style={styles.heroDesc}>{localeData.overview}</Text>
          <View style={styles.depthPill}>
            <Users size={13} color="#211A35" />
            <Text style={styles.depthPillTxt}>
              {lang === 'hi'
                ? `${maxLevels}-लेवल रेफरल नेटवर्क (एडमिन नियंत्रित)`
                : `${maxLevels}-Level Referral Network (Admin Controlled)`}
            </Text>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator size="small" color="#7C3AED" style={{ marginVertical: 8 }} />
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionHeading}>
            {lang === 'hi' ? 'प्लेटफॉर्म मॉड्यूल और सुविधाएँ' : 'Platform Modules & Features'}
          </Text>
          {localeData.sections.map((sec) => {
            const Icon = SECTION_ICONS[sec.key] || ShieldCheck;
            return (
              <View key={sec.key} style={styles.featureRow}>
                <View style={styles.iconCircle}>
                  <Icon size={18} color="#7C3AED" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.featureTitle}>{sec.title}</Text>
                  <Text style={styles.featureDesc}>{sec.description}</Text>
                </View>
              </View>
            );
          })}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionHeading}>
            {lang === 'hi' ? 'हमारा उद्देश्य' : 'Our Mission'}
          </Text>
          <Text style={styles.bodyText}>{localeData.mission}</Text>
        </View>

        <View style={styles.disclosureCard}>
          <View style={styles.disclosureHeader}>
            <ShieldCheck size={16} color="#5B21B6" />
            <Text style={styles.disclosureTitle}>
              {lang === 'hi' ? 'रिवॉर्ड और निकासी पारदर्शिता' : 'Rewards & Withdrawal Transparency'}
            </Text>
          </View>
          <Text style={styles.disclosureText}>{localeData.payoutDisclosure}</Text>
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
    gap: 8,
  },
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '900', color: '#211A35', flex: 1, textAlign: 'center' },
  langToggle: { flexDirection: 'row', backgroundColor: '#F3E8FF', borderRadius: 10, padding: 2 },
  langBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  langBtnActive: { backgroundColor: '#7C3AED' },
  langTxt: { fontSize: 11, fontWeight: '800', color: '#5B21B6' },
  langTxtActive: { color: '#FFFFFF' },
  scrollContent: { padding: 16, gap: 14 },
  heroBanner: { backgroundColor: '#5B21B6', borderRadius: 20, padding: 20, alignItems: 'center', gap: 8 },
  heroTitle: { fontSize: 26, fontWeight: '900', color: '#FFFFFF' },
  heroTagline: { fontSize: 13.5, fontWeight: '800', color: '#FACC15', textAlign: 'center' },
  heroDesc: { fontSize: 12.5, color: '#EDE9FE', textAlign: 'center', lineHeight: 18 },
  depthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FACC15',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    marginTop: 2,
  },
  depthPillTxt: { color: '#211A35', fontSize: 11, fontWeight: '800' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#ECE8F3', gap: 14 },
  featureRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  iconCircle: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#F3E8FF', alignItems: 'center', justifyContent: 'center' },
  featureTitle: { fontSize: 14, fontWeight: '800', color: '#211A35' },
  featureDesc: { fontSize: 12.5, color: '#64748B', lineHeight: 17.5, marginTop: 2 },
  sectionHeading: { fontSize: 15, fontWeight: '800', color: '#211A35' },
  bodyText: { fontSize: 12.5, color: '#475569', lineHeight: 18.5 },
  disclosureCard: {
    backgroundColor: '#FAF5FF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    gap: 6,
  },
  disclosureHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  disclosureTitle: { fontSize: 13.5, fontWeight: '800', color: '#5B21B6' },
  disclosureText: { fontSize: 12, color: '#475569', lineHeight: 17.5 },
});
