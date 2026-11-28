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
import { ArrowLeft, Mail, Phone, MapPin, Globe } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { getPublicAppConfigApi } from '../../services/api/features.api';

export const ContactUsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;
  const [support, setSupport] = useState({
    whatsappNumber: '+91 9546252445',
    email: 'support@adpayon.com',
    businessEmail: 'business@adpayon.com',
    officeAddress: 'Adpayon Digital Private Limited, India',
  });

  useEffect(() => {
    getPublicAppConfigApi()
      .then((cfg) => {
        if (cfg?.supportDetails) {
          setSupport(cfg.supportDetails);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Contact Us • संपर्क करें</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Get in Touch</Text>
          <Text style={styles.cardDesc}>किसी भी सहायता, शिकायत या सुझाव के लिए हमसे संपर्क करें।</Text>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => Linking.openURL(`mailto:${support.email}`)}
            style={styles.contactItem}
          >
            <View style={styles.iconBox}><Mail size={18} color="#7C3AED" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactLabel}>Customer Support Email</Text>
              <Text style={styles.contactValue}>{support.email}</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => Linking.openURL(`mailto:${support.businessEmail}`)}
            style={styles.contactItem}
          >
            <View style={styles.iconBox}><Globe size={18} color="#2563EB" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactLabel}>Business & Brand Partnerships</Text>
              <Text style={styles.contactValue}>{support.businessEmail}</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => Linking.openURL(`https://wa.me/${support.whatsappNumber.replace(/[^0-9]/g, '')}`)}
            style={styles.contactItem}
          >
            <View style={styles.iconBox}><Phone size={18} color="#10B981" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactLabel}>WhatsApp Helpline</Text>
              <Text style={styles.contactValue}>{support.whatsappNumber}</Text>
            </View>
          </TouchableOpacity>

          <View style={styles.contactItem}>
            <View style={styles.iconBox}><MapPin size={18} color="#EF4444" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactLabel}>Registered Office</Text>
              <Text style={styles.contactValue}>{support.officeAddress}</Text>
            </View>
          </View>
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
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#ECE8F3', gap: 14 },
  cardTitle: { fontSize: 16, fontWeight: '900', color: '#211A35' },
  cardDesc: { fontSize: 12, color: '#716A80', marginTop: -6 },
  contactItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  iconBox: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#F8F7FC', alignItems: 'center', justifyContent: 'center' },
  contactLabel: { fontSize: 11, color: '#716A80', fontWeight: '600' },
  contactValue: { fontSize: 13.5, fontWeight: '700', color: '#211A35', marginTop: 1 },
});
