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
import { Check, CheckCircle2, Gift, User } from 'lucide-react-native';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Header } from '../../components/ui/Header';
import { Input } from '../../components/ui/Input';
import { THEME } from '../../constants/theme';
import { RootStackParamList } from '../../navigation/types';
import { completeOtpRegistrationApi, registerApi } from '../../services/api/auth.api';
import {
  clearPendingReferralAttribution,
  getPendingReferralAttribution,
} from '../../services/referralAttribution';
import { useAuthStore } from '../../store/authStore';

type Props = NativeStackScreenProps<RootStackParamList, 'Signup'>;

function generateClientStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  let out = '';
  for (let i = 0; i < 24; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const SignupScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useTranslation();
  const { setAuthSession } = useAuthStore();
  const mobile = route.params?.mobile || '';
  const registrationToken = route.params?.registrationToken || '';
  const legacyRegistration = Boolean(route.params?.legacyRegistration);

  const [name, setName] = useState(route.params?.existingName || '');
  const [sponsorCode, setSponsorCode] = useState('');
  const [sponsorNote, setSponsorNote] = useState('');
  const [isAutoAttributed, setIsAutoAttributed] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    let mounted = true;
    getPendingReferralAttribution()
      .then((pending) => {
        if (mounted && pending?.code) {
          setSponsorCode(pending.code);
          setSponsorNote(
            `Linked via ${pending.source === 'PLAY_INSTALL_REFERRER' ? 'Play Store' : 'referral link'}`
          );
          setIsAutoAttributed(true);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const validate = () => {
    const err: Record<string, string> = {};
    if (!name || name.trim().length < 2) {
      err.name = 'Please enter your full name (minimum 2 characters)';
    }
    if (sponsorCode.trim() && sponsorCode.trim().length < 3) {
      err.sponsorCode = 'Referral code must be at least 3 characters if provided';
    }
    if (!agreeTerms) {
      err.terms = 'Please accept the Terms & Conditions and Privacy Policy to continue';
    }
    setErrors(err);
    return Object.keys(err).length === 0;
  };

  const handleSponsorChange = (code: string) => {
    const upper = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    setSponsorCode(upper);
    setSponsorNote(upper.length >= 3 ? 'Referral code will be verified on submit' : '');
    if (errors.sponsorCode) {
      setErrors({ ...errors, sponsorCode: '' });
    }
  };

  const handleCompleteRegistration = async () => {
    if (!registrationToken && !legacyRegistration) {
      navigation.replace('OTPLogin');
      return;
    }
    if (!validate()) return;

    setIsLoading(true);
    setErrors({});

    try {
      if (registrationToken) {
        const res = await completeOtpRegistrationApi({
          registrationToken,
          name: name.trim(),
          sponsorReferralCode: sponsorCode.trim() ? sponsorCode.trim().toUpperCase() : undefined,
          acceptTerms: agreeTerms,
        });

        await clearPendingReferralAttribution();

        if (res.success && res.data?.tokens && res.data?.user) {
          await setAuthSession(res.data.user, res.data.tokens);
        }
        return;
      }

      // Compatibility path for currently deployed pre-AUTH backend
      const res = await registerApi({
        name: name.trim(),
        mobile: mobile.trim(),
        password: generateClientStrongPassword(),
        sponsorReferralCode: sponsorCode.trim() ? sponsorCode.trim().toUpperCase() : undefined,
        acceptTerms: agreeTerms,
      });

      await clearPendingReferralAttribution();

      navigation.replace('OTPVerify', {
        mobile: mobile.trim(),
        mode: 'SIGNUP',
        testOtp: res.data?.testOtp,
        requestId: res.data?.requestId,
        cooldownSeconds: res.data?.cooldownSeconds ?? 60,
      });
    } catch (err: any) {
      if (err.code === 'INVALID_REGISTRATION_TOKEN') {
        setErrors({
          general: 'Your verification session expired. Please verify your mobile number again.',
        });
      } else if (err.code === 'INVALID_SPONSOR') {
        if (isAutoAttributed) {
          await clearPendingReferralAttribution();
          setIsAutoAttributed(false);
          setSponsorNote('');
        }
        setErrors({
          sponsorCode: isAutoAttributed
            ? 'The captured referral link is invalid or expired. You may clear it or enter another code.'
            : 'Referral code was not found. Please check the code or leave it blank.',
        });
      } else if (err.code === 'MOBILE_EXISTS') {
        setErrors({
          general: 'This mobile number is already registered or unavailable. Please sign in again.',
        });
      } else if (
        err.code === 'OTP_COOLDOWN_ACTIVE' ||
        err.code === 'OTP_RATE_LIMIT_EXCEEDED' ||
        err.code === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
        err.code === 'OTP_DAILY_LIMIT_EXCEEDED'
      ) {
        setErrors({
          general: err.message || 'Please wait a moment before completing verification.',
        });
      } else {
        setErrors({
          general: err.message || 'Could not complete registration. Please try again.',
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const formattedMobile = mobile.startsWith('+91') ? mobile : `+91 ${mobile}`;

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <Header title="Complete Profile" onBack={() => navigation.replace('OTPLogin')} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            {mobile ? (
              <View style={styles.verifiedPill}>
                <CheckCircle2 size={14} color={THEME.colors.emerald} />
                <Text style={styles.verifiedPillText}>Verified {formattedMobile}</Text>
              </View>
            ) : null}

            <Text style={styles.subtitle}>
              Enter your details to finish setting up your ADPAYON account.
            </Text>
          </View>

          <Card variant="elevated" style={styles.card}>
            {errors.general ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{errors.general}</Text>
              </View>
            ) : null}

            <Input
              label={t('auth.fullName')}
              placeholder={t('auth.fullNamePlaceholder')}
              value={name}
              onChangeText={(text) => {
                setName(text);
                if (errors.name) setErrors({ ...errors, name: '' });
              }}
              error={errors.name}
              leftIcon={<User size={16} color={THEME.colors.primary} />}
            />

            <Input
              label="Referral Code (Optional)"
              placeholder="e.g. ADP1001"
              autoCapitalize="characters"
              value={sponsorCode}
              editable={!isAutoAttributed}
              onChangeText={isAutoAttributed ? undefined : handleSponsorChange}
              error={errors.sponsorCode}
              leftIcon={<Gift size={16} color={THEME.colors.goldAccent} />}
              helperText={
                isAutoAttributed
                  ? `Automatically linked: ${sponsorCode} (${sponsorNote})`
                  : sponsorNote || undefined
              }
            />

            {/* Explicit Terms & Privacy Consent */}
            <View style={styles.termsContainer}>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => {
                  setAgreeTerms(!agreeTerms);
                  if (errors.terms) setErrors({ ...errors, terms: '' });
                }}
                style={styles.checkboxHitArea}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: agreeTerms }}
              >
                <View style={[styles.checkbox, agreeTerms ? styles.checkboxActive : undefined]}>
                  {agreeTerms ? <Check size={13} color="#FFFFFF" strokeWidth={3} /> : null}
                </View>
              </TouchableOpacity>

              <Text style={styles.termsText}>
                I agree to the{' '}
                <Text
                  style={styles.legalLink}
                  onPress={() => navigation.navigate('TermsConditions')}
                >
                  Terms & Conditions
                </Text>{' '}
                and{' '}
                <Text
                  style={styles.legalLink}
                  onPress={() => navigation.navigate('PrivacyPolicy')}
                >
                  Privacy Policy
                </Text>
                .
              </Text>
            </View>
            {errors.terms ? <Text style={styles.termsError}>{errors.terms}</Text> : null}

            <Button
              title="Complete Registration"
              onPress={handleCompleteRegistration}
              variant="primary"
              size="lg"
              isLoading={isLoading}
              style={styles.submitBtn}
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
    paddingBottom: 32,
    flexGrow: 1,
  },
  header: {
    marginBottom: 16,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: THEME.colors.emeraldSubtle,
    borderWidth: 1,
    borderColor: THEME.colors.emerald,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: THEME.borderRadius.full,
    marginBottom: 8,
  },
  verifiedPillText: {
    color: THEME.colors.emeraldDark,
    fontSize: 12,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 13.5,
    color: THEME.colors.textSecondary,
    lineHeight: 19,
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
  termsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
    marginTop: 4,
  },
  checkboxHitArea: {
    paddingRight: 10,
    paddingTop: 1,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: THEME.colors.primary,
    backgroundColor: THEME.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: THEME.colors.primary,
    borderColor: THEME.colors.primary,
  },
  termsText: {
    color: THEME.colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    flex: 1,
  },
  legalLink: {
    color: THEME.colors.primary,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  termsError: {
    color: THEME.colors.danger,
    fontSize: 12,
    marginTop: -8,
    marginBottom: 14,
    fontWeight: '500',
  },
  submitBtn: {
    marginTop: 4,
  },
});
