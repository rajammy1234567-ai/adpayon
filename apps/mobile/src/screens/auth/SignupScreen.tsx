import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { THEME } from '../../constants/theme';
import { RootStackParamList } from '../../navigation/types';
import { registerApi, enrollClientDemoApi } from '../../services/api/auth.api';
import {
  clearPendingReferralAttribution,
  getPendingReferralAttribution,
} from '../../services/referralAttribution';

type Props = NativeStackScreenProps<RootStackParamList, 'Signup'>;

export const SignupScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  // Use ADP1000 exclusively as a development bootstrap example in dev mode
  const [sponsorCode, setSponsorCode] = useState(__DEV__ ? 'ADP1000' : '');
  const [sponsorName, setSponsorName] = useState(
    __DEV__ ? 'ADPAYON Dev Sponsor' : ''
  );
  const [isAutoAttributed, setIsAutoAttributed] = useState(false);

  useEffect(() => {
    let mounted = true;
    getPendingReferralAttribution()
      .then((pending) => {
        if (mounted && pending?.code) {
          setSponsorCode(pending.code);
          setSponsorName(`Invited via ${pending.source === 'PLAY_INSTALL_REFERRER' ? 'Play Store' : 'referral link'}`);
          setIsAutoAttributed(true);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [isDemoEnrolling, setIsDemoEnrolling] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleTryClientDemo = async () => {
    setIsDemoEnrolling(true);
    setErrors({});
    try {
      const res = await enrollClientDemoApi();
      if (res.success && res.data) {
        await clearPendingReferralAttribution();

      navigation.navigate('OTPVerify', {
          mobile: res.data.mobile,
          mode: 'SIGNUP',
          testOtp: res.data.testOtp,
        });
      }
    } catch (err: any) {
      setErrors({ terms: err.message || 'Client demo review mode unavailable.' });
    } finally {
      setIsDemoEnrolling(false);
    }
  };

  const validate = () => {
    const err: Record<string, string> = {};
    if (!name || name.trim().length < 2) {
      err.name = 'Full name is required';
    }
    if (!/^[6-9]\d{9}$/.test(mobile.trim())) {
      err.mobile = 'Enter a valid 10-digit Indian mobile number';
    }
    if (!password || password.length < 6) {
      err.password = 'Password must be at least 6 characters';
    }
    if (sponsorCode.trim() && sponsorCode.trim().length < 3) {
      err.sponsorCode = 'Sponsor code must be at least 3 characters if provided';
    }
    if (!agreeTerms) {
      err.terms = 'Please accept terms & conditions to proceed';
    }
    setErrors(err);
    return Object.keys(err).length === 0;
  };

  const handleSponsorChange = (code: string) => {
    const upper = code.toUpperCase();
    setSponsorCode(upper);
    if (upper === 'ADP1000') {
      setSponsorName('ADPAYON Dev Sponsor');
    } else if (upper.length >= 4) {
      setSponsorName('Verified Sponsor');
    } else {
      setSponsorName('');
    }
  };

  const handleSignup = async () => {
    if (!validate()) return;
    setIsLoading(true);
    setErrors({});

    try {
      const res = await registerApi({
        name: name.trim(),
        mobile: mobile.trim(),
        password,
        sponsorReferralCode: sponsorCode.trim() ? sponsorCode.trim().toUpperCase() : undefined,
        acceptTerms: agreeTerms,
      });

      await clearPendingReferralAttribution();

      navigation.navigate('OTPVerify', {
        mobile: mobile.trim(),
        mode: 'SIGNUP',
        testOtp: res.data?.testOtp,
        requestId: res.data?.requestId,
        cooldownSeconds: res.data?.cooldownSeconds,
      });
    } catch (err: any) {
      if (err.code === 'MOBILE_EXISTS') {
        setErrors({ mobile: 'An account with this mobile number already exists.' });
      } else if (err.code === 'INVALID_SPONSOR') {
        if (isAutoAttributed) {
          await clearPendingReferralAttribution();
          setIsAutoAttributed(false);
          setSponsorName('');
        }
        setErrors({
          sponsorCode: isAutoAttributed
            ? 'The captured referral link is invalid or expired. You may clear it or enter another code.'
            : 'Sponsor referral code was not found. Please verify the code.',
        });
      } else if (
        err.code === 'OTP_COOLDOWN_ACTIVE' ||
        err.code === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
        err.code === 'OTP_DAILY_LIMIT_EXCEEDED' ||
        err.code === 'OTP_RATE_LIMIT_EXCEEDED'
      ) {
        setErrors({ terms: err.message || 'Too many OTP requests. Please wait before trying again.' });
      } else if (err.code === 'SMS_PROVIDER_UNAVAILABLE' || err.code === 'OTP_DISPATCH_FAILED') {
        setErrors({ terms: 'SMS provider is temporarily unavailable. Please try again shortly.' });
      } else {
        setErrors({ terms: err.message || 'Registration failed. Please check your connection and try again.' });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.title}>{t('auth.signup')}</Text>
            <Text style={styles.subtitle}>
              Join AdPayOn to build your referral network and unlock verified rewards
            </Text>
          </View>

          {/* Quick Demo Option for Client Reviewers */}
          <TouchableOpacity
            activeOpacity={0.8}
            style={styles.demoLinkBox}
            onPress={handleTryClientDemo}
            disabled={isDemoEnrolling}
          >
            <Text style={styles.demoLinkText}>
              {isDemoEnrolling ? 'Loading Client Demo...' : '⚡ Testing without SMS? Tap here to Try Client Demo'}
            </Text>
          </TouchableOpacity>

          {/* Form */}
          <Card variant="elevated" style={styles.card}>
            <Input
              label={t('auth.fullName')}
              placeholder={t('auth.fullNamePlaceholder')}
              value={name}
              onChangeText={(text) => {
                setName(text);
                if (errors.name) setErrors({ ...errors, name: '' });
              }}
              error={errors.name}
            />

            <Input
              label={t('auth.mobileNumber')}
              placeholder={t('auth.mobilePlaceholder')}
              keyboardType="phone-pad"
              maxLength={10}
              value={mobile}
              onChangeText={(text) => {
                setMobile(text);
                if (errors.mobile) setErrors({ ...errors, mobile: '' });
              }}
              error={errors.mobile}
              leftIcon={<Text style={styles.prefix}>+91</Text>}
            />

            <Input
              label={t('auth.password')}
              placeholder={t('auth.passwordPlaceholder')}
              secureTextEntry
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                if (errors.password) setErrors({ ...errors, password: '' });
              }}
              error={errors.password}
            />

            {/* Sponsor ID — auto-locked when captured from referral link, manual fallback otherwise */}
            <Input
              label={t('auth.sponsorId')}
              placeholder={t('auth.sponsorPlaceholder')}
              autoCapitalize="characters"
              value={sponsorCode}
              editable={!isAutoAttributed}
              onChangeText={isAutoAttributed ? undefined : handleSponsorChange}
              error={errors.sponsorCode}
              helperText={
                isAutoAttributed
                  ? `✓ Automatically linked referral: ${sponsorCode} (${sponsorName})`
                  : sponsorName
                    ? `✓ Sponsor: ${sponsorName}`
                    : undefined
              }
            />

            {/* Terms Agreement */}
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setAgreeTerms(!agreeTerms)}
              style={styles.termsRow}
            >
              <View style={[styles.checkbox, agreeTerms ? styles.checkboxActive : undefined]}>
                {agreeTerms ? <Text style={styles.checkMark}>✓</Text> : null}
              </View>
              <Text style={styles.termsText}>{t('auth.agreeTerms')}</Text>
            </TouchableOpacity>
            {errors.terms ? <Text style={styles.termsError}>{errors.terms}</Text> : null}

            <Button
              title={t('auth.signup')}
              onPress={handleSignup}
              variant="primary"
              size="lg"
              isLoading={isLoading}
              style={styles.submitBtn}
            />
          </Card>

          {/* Already have an account */}
          <View style={styles.footerRow}>
            <Text style={styles.footerText}>{t('auth.alreadyHaveAccount')}</Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => navigation.navigate('OTPLogin')}
            >
              <Text style={styles.footerLink}> {t('auth.login')}</Text>
            </TouchableOpacity>
          </View>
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
    paddingBottom: 40,
  },
  header: {
    marginBottom: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: '900',
    color: THEME.colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginTop: 4,
    lineHeight: 18,
  },
  card: {
    padding: THEME.spacing.xl,
  },
  prefix: {
    color: THEME.colors.primary,
    fontWeight: '800',
    fontSize: 15,
    marginRight: 6,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: THEME.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  checkboxActive: {
    backgroundColor: THEME.colors.emerald,
    borderColor: THEME.colors.emerald,
  },
  checkMark: {
    color: '#000000',
    fontSize: 12,
    fontWeight: '900',
  },
  termsText: {
    color: THEME.colors.textSecondary,
    fontSize: 12,
    flex: 1,
  },
  termsError: {
    color: THEME.colors.danger,
    fontSize: 12,
    marginTop: -12,
    marginBottom: 16,
  },
  submitBtn: {
    marginTop: 4,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
  },
  footerText: {
    color: THEME.colors.textSecondary,
    fontSize: 14,
  },
  footerLink: {
    color: THEME.colors.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  demoLinkBox: {
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderWidth: 1,
    borderColor: THEME.colors.gold,
    borderRadius: THEME.borderRadius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 16,
    alignItems: 'center',
  },
  demoLinkText: {
    color: THEME.colors.goldLight,
    fontSize: 12,
    fontWeight: '700',
  },
});
