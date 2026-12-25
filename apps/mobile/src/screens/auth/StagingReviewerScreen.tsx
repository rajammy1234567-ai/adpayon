import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Header } from '../../components/ui/Header';
import { Input } from '../../components/ui/Input';
import { THEME } from '../../constants/theme';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { enrollClientDemoApi, loginApi } from '../../services/api/auth.api';

type Props = NativeStackScreenProps<RootStackParamList, 'StagingReviewer'>;

/**
 * Isolated internal staging reviewer access screen.
 * Only registered in non-production builds so normal customer auth UI remains clean.
 */
export const StagingReviewerScreen: React.FC<Props> = ({ navigation }) => {
  const { setAuthSession } = useAuthStore();
  const [loginId, setLoginId] = useState('client.demo@adpayon.test');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isDemoEnrolling, setIsDemoEnrolling] = useState(false);
  const [error, setError] = useState('');

  const handleEnrollDemo = async () => {
    setIsDemoEnrolling(true);
    setError('');
    try {
      const res = await enrollClientDemoApi();
      if (res.success && res.data) {
        navigation.navigate('OTPVerify', {
          mobile: res.data.mobile,
          mode: 'SIGNUP',
          testOtp: res.data.testOtp,
        });
      }
    } catch (err: any) {
      setError(err.message || 'Staging demo enrollment is unavailable in this environment.');
    } finally {
      setIsDemoEnrolling(false);
    }
  };

  const handleReviewerLogin = async () => {
    if (!loginId.trim() || !password) {
      setError('Enter reviewer ID and password.');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const payload = loginId.includes('@')
        ? { loginId: loginId.trim(), password }
        : { mobile: loginId.trim(), password };
      const res = await loginApi(payload);
      if (res.success && res.data?.tokens && res.data?.user) {
        await setAuthSession(res.data.user, res.data.tokens);
      }
    } catch (err: any) {
      setError(err.message || 'Reviewer login failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <Header title="Staging Reviewer Access" onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Card variant="elevated" style={styles.card}>
            <Text style={styles.sectionTitle}>Internal Staging Testing</Text>
            <Text style={styles.sectionDesc}>
              For authorized staging reviewers only. Disabled in production builds.
            </Text>

            {error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{error}</Text>
              </View>
            ) : null}

            <Button
              title={isDemoEnrolling ? 'Creating Review Session...' : 'Launch Staging Review Session'}
              onPress={handleEnrollDemo}
              variant="gold"
              size="md"
              isLoading={isDemoEnrolling}
              style={styles.demoBtn}
            />

            <View style={styles.divider} />

            <Input
              label="Reviewer ID or Mobile"
              placeholder="client.demo@adpayon.test"
              autoCapitalize="none"
              value={loginId}
              onChangeText={(text) => {
                setLoginId(text);
                setError('');
              }}
            />

            <Input
              label="Password"
              placeholder="Enter reviewer password"
              secureTextEntry
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setError('');
              }}
            />

            <Button
              title="Sign In as Reviewer"
              onPress={handleReviewerLogin}
              variant="primary"
              size="md"
              isLoading={isLoading}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  keyboardView: {
    flex: 1,
  },
  scroll: {
    padding: THEME.spacing.lg,
    flexGrow: 1,
  },
  card: {
    padding: THEME.spacing.xl,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
    marginBottom: 4,
  },
  sectionDesc: {
    fontSize: 12.5,
    color: THEME.colors.textSecondary,
    marginBottom: 16,
    lineHeight: 18,
  },
  errorBanner: {
    backgroundColor: THEME.colors.dangerGlow,
    borderWidth: 1,
    borderColor: THEME.colors.danger,
    borderRadius: THEME.borderRadius.md,
    padding: 12,
    marginBottom: 14,
  },
  errorBannerText: {
    color: THEME.colors.danger,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  demoBtn: {
    marginBottom: 8,
  },
  divider: {
    height: 1,
    backgroundColor: THEME.colors.border,
    marginVertical: 18,
  },
});
