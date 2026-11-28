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
import { ArrowLeft, KeyRound } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';

export const ChangePasswordScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;

  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  const handleChange = () => {
    if (!oldPass || !newPass) {
      appAlert('Required', 'कृपया सभी फ़ील्ड भरें।');
      return;
    }
    if (newPass !== confirmPass) {
      appAlert('Mismatch', 'नया पासवर्ड और कन्फर्म पासवर्ड मेल नहीं खाते।');
      return;
    }
    appAlert('Password Updated', 'आपका पासवर्ड सफलतापूर्वक बदल दिया गया है।', [
      { text: 'OK', onPress: () => navigation.goBack() },
    ]);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Change Password</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}>
        <View style={styles.card}>
          <Text style={styles.label}>पुराना Password *</Text>
          <TextInput
            value={oldPass}
            onChangeText={setOldPass}
            secureTextEntry
            placeholder="Current Password"
            style={styles.input}
          />

          <Text style={styles.label}>नया Password *</Text>
          <TextInput
            value={newPass}
            onChangeText={setNewPass}
            secureTextEntry
            placeholder="New Password (min 6 characters)"
            style={styles.input}
          />

          <Text style={styles.label}>नया Password दोबारा डालें *</Text>
          <TextInput
            value={confirmPass}
            onChangeText={setConfirmPass}
            secureTextEntry
            placeholder="Confirm New Password"
            style={styles.input}
          />

          <TouchableOpacity activeOpacity={0.88} onPress={handleChange} style={styles.btn}>
            <Text style={styles.btnText}>Password बदलें</Text>
          </TouchableOpacity>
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
  card: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: '#ECE8F3', gap: 10 },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 4 },
  input: { backgroundColor: '#F8F7FC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, color: '#211A35' },
  btn: { backgroundColor: '#7C3AED', paddingVertical: 14, borderRadius: 14, alignItems: 'center', marginTop: 14 },
  btnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});
