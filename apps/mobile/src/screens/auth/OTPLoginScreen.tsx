import React, { useState } from 'react';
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
import { Globe } from 'lucide-react-native';
import { AdpayonLogo } from '../../components/ui/AdpayonLogo';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { THEME } from '../../constants/theme';
import { RootStackParamList } from '../../navigation/types';
import { useSettingsStore } from '../../store/settingsStore';
import { sendOtpApi } from '../../services/api/auth.api';

type Props = NativeStackScreenProps<RootStackParamList, 'OTPLogin'>;

function isAuthPurposeUnsupportedError(err: any): boolean {
  if (err?.code !== 'VALIDATION_ERROR') return false;
  const serialized = JSON.stringify(err?.details || err?.message || '');
  return /purpose|AUTH/i.test(serialized);
}

export const OTPLoginScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTranslation();
  const { language, setLanguage } = useSettingsStore();
  const isProduction = process.env.EXPO_PUBLIC_APP_ENV === 'production';

  const [mobile, setMobile] = useState('');
  const [isOtpLoading, setIsOtpLoading] = useState(false);
  const [errors, setErrors] = useState<{ mobile?: string; general?: string }>({});

  const handleMobileChange = (text: string) => {
    const digitsOnly = text.replace(/\D/g, '').slice(0, 10);
    setMobile(digitsOnly);
    if (errors.mobile || errors.general) {
      setErrors({});
    }
  };

  const handleGetOtp = async () => {
    const trimmed = mobile.trim();
    if (!/^[6-9]\d{9}$/.test(trimmed)) {
      setErrors({ mobile: 'Enter a valid 10-digit Indian mobile number' });
      return;
    }

    setIsOtpLoading(true);
    setErrors({});

    try {
      let mode: 'AUTH' | 'LOGIN' = 'AUTH';
      let res;
      try {
        res = await sendOtpApi({
          mobile: trimmed,
          purpose: 'AUTH',
        });
      } catch (err: any) {
        if (!isAuthPurposeUnsupportedError(err)) {
          throw err;
        }
        // Compatibility fallback for currently deployed backend pre-AUTH schema
        mode = 'LOGIN';
        res = await sendOtpApi({
          mobile: trimmed,
          purpose: 'LOGIN',
        });
      }

      if (!res?.success) {
        setErrors({
          general: res?.message || 'Unable to send OTP. Please try again later.',
        });
        return;
      }

      navigation.navigate('OTPVerify', {
        mobile: trimmed,
        mode,
        testOtp: isProduction ? undefined : res.data?.testOtp,
        requestId: res.data?.requestId,
        cooldownSeconds: res.data?.cooldownSeconds ?? 60,
      });
    } catch (err: any) {
      if (
        err.code === 'OTP_COOLDOWN_ACTIVE' ||
        err.code === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
        err.code === 'OTP_DAILY_LIMIT_EXCEEDED' ||
        err.code === 'OTP_RATE_LIMIT_EXCEEDED' ||
        err.code === 'OTP_IN_FLIGHT'
      ) {
        setErrors({
          general: err.message || 'Too many OTP requests. Please wait before trying again.',
        });
      } else if (err.code === 'SMS_PROVIDER_UNAVAILABLE' || err.code === 'OTP_DISPATCH_FAILED') {
        setErrors({
          general:
            err.message ||
            'OTP service is currently unavailable. Please try again later.',
        });
      } else {
        setErrors({
          general: err.message || 'Unable to send OTP. Please check your connection and try again.',
        });
      }
    } finally {
      setIsOtpLoading(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {/* Compact Language Toggle */}
          <View style={styles.topBar}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setLanguage(language === 'en' ? 'hi' : 'en')}
              style={styles.langBadge}
            >
              <Globe size={13} color={THEME.colors.primaryDark} />
              <Text style={styles.langText}>
                {language === 'en' ? 'हिन्दी' : 'English'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Centered Brand + Single Mobile Input */}
          <View style={styles.centerBlock}>
            <AdpayonLogo
              size="lg"
              showTagline
              tagline="Enter your mobile number to continue"
              style={styles.logoBlock}
            />

            <Card variant="elevated" style={styles.card}>
              {errors.general ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorBannerText}>{errors.general}</Text>
                </View>
              ) : null}

              <Input
                label={t('auth.mobileNumber')}
                placeholder="98765 43210"
                keyboardType="phone-pad"
                maxLength={10}
                value={mobile}
                onChangeText={handleMobileChange}
                error={errors.mobile}
                returnKeyType="done"
                onSubmitEditing={handleGetOtp}
                leftIcon={
                  <View style={styles.countryBadge}>
                    <Text style={styles.prefix}>+91</Text>
                  </View>
                }
              />

              <Button
                title="Get OTP"
                onPress={handleGetOtp}
                variant="primary"
                size="lg"
                isLoading={isOtpLoading}
                disabled={mobile.length !== 10}
                style={styles.submitBtn}
              />

              <Text style={styles.helperNote}>
                A 6-digit verification code will be sent via SMS.
              </Text>
            </Card>
          </View>

          {/* Separate Internal Staging Access (strictly hidden in Production) */}
          {!isProduction ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => navigation.navigate('StagingReviewer')}
              style={styles.stagingLinkBtn}
            >
              <Text style={styles.stagingLinkText}>Internal Staging Reviewer Access</Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.footerSpacer} />
          )}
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
    paddingHorizontal: THEME.spacing.lg,
    paddingVertical: THEME.spacing.md,
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  langBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: THEME.colors.primarySubtle,
    borderWidth: 1,
    borderColor: THEME.glass.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: THEME.borderRadius.full,
  },
  langText: {
    color: THEME.colors.primaryDark,
    fontSize: 12,
    fontWeight: '700',
  },
  centerBlock: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: THEME.spacing.md,
  },
  logoBlock: {
    marginBottom: 22,
  },
  card: {
    padding: THEME.spacing.xl,
    borderRadius: THEME.borderRadius.xl,
    borderColor: THEME.glass.borderStrong,
  },
  errorBanner: {
    backgroundColor: THEME.colors.dangerGlow,
    borderWidth: 1,
    borderColor: THEME.colors.danger,
    borderRadius: THEME.borderRadius.md,
    padding: 12,
    marginBottom: 16,
  },
  errorBannerText: {
    color: THEME.colors.danger,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  countryBadge: {
    backgroundColor: THEME.colors.primarySubtle,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: THEME.borderRadius.sm,
    borderWidth: 1,
    borderColor: THEME.glass.border,
  },
  prefix: {
    color: THEME.colors.primaryDark,
    fontWeight: '800',
    fontSize: 14,
  },
  submitBtn: {
    marginTop: 2,
  },
  helperNote: {
    marginTop: 12,
    fontSize: 12,
    color: THEME.colors.textMuted,
    textAlign: 'center',
  },
  stagingLinkBtn: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  stagingLinkText: {
    color: THEME.colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  footerSpacer: {
    height: 16,
  },
});
