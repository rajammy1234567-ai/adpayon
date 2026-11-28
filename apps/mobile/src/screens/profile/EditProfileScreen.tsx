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
import { ArrowLeft, CheckCircle2 } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { updateUserProfileApi } from '../../services/api/features.api';

export const EditProfileScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, updateUser } = useAuthStore();
  const bottomSpacing = useBottomTabSpacing() + 30;

  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState((user as any)?.email || '');
  const [state, setState] = useState((user as any)?.metadata?.state || '');
  const [city, setCity] = useState((user as any)?.metadata?.city || '');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!name.trim()) {
      appAlert('Required', 'कृपया अपना नाम दर्ज करें।');
      return;
    }
    setSaving(true);
    try {
      await updateUserProfileApi({ name: name.trim(), email: email.trim(), state: state.trim(), city: city.trim() });
      updateUser({ name: name.trim() });
      appAlert('Profile Saved', 'आपकी प्रोफाइल सफलतापूर्वक अपडेट हो गई है।', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (err: any) {
      appAlert('Update Failed', err.message || 'Could not save profile changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Edit Profile</Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}>
        <View style={styles.formCard}>
          <Text style={styles.label}>Full Name *</Text>
          <TextInput value={name} onChangeText={setName} style={styles.input} />

          <Text style={styles.label}>Mobile Number</Text>
          <View style={styles.readonlyRow}>
            <TextInput value={user?.mobile || ''} editable={false} style={[styles.input, styles.readonlyInput]} />
            <View style={styles.verifiedBadge}>
              <CheckCircle2 size={14} color="#059669" />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          </View>

          <Text style={styles.label}>Email Address</Text>
          <TextInput value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" style={styles.input} />

          <Text style={styles.label}>State</Text>
          <TextInput value={state} onChangeText={setState} placeholder="e.g. Bihar" style={styles.input} />

          <Text style={styles.label}>City</Text>
          <TextInput value={city} onChangeText={setCity} placeholder="e.g. Patna" style={styles.input} />

          <TouchableOpacity activeOpacity={0.88} disabled={saving} onPress={handleSave} style={styles.saveBtn}>
            <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Changes'}</Text>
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
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: '#ECE8F3', gap: 10 },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 4 },
  input: { backgroundColor: '#F8F7FC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, color: '#211A35' },
  readonlyRow: { position: 'relative', justifyContent: 'center' },
  readonlyInput: { backgroundColor: '#F1F5F9', color: '#716A80' },
  verifiedBadge: { position: 'absolute', right: 12, flexDirection: 'row', alignItems: 'center', gap: 4 },
  verifiedText: { fontSize: 11, fontWeight: '700', color: '#059669' },
  saveBtn: { backgroundColor: '#7C3AED', paddingVertical: 14, borderRadius: 14, alignItems: 'center', marginTop: 14 },
  saveBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});
