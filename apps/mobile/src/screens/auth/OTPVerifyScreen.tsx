import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Edit2 } from 'lucide-react-native';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Header } from '../../components/ui/Header';
import { THEME } from '../../constants/theme';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { API_BASE_URL } from '../../services/api/config';
import { sendOtpApi, verifyOtpApi } from '../../services/api/auth.api';

type Props = NativeStackScreenProps<RootStackParamList, 'OTPVerify'>;

export const OTPVerifyScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useTranslation();
  const { mobile, mode, testOtp, requestId: initialRequestId, cooldownSeconds } = route.params;
  const appEnv = (process.env.EXPO_PUBLIC_APP_ENV || 'client_staging').trim().toLowerCase();
  const isProduction = appEnv === 'production';
  const isDevOtpEnv = __DEV__ && (appEnv === 'development' || appEnv === 'sandbox');
  const { setAuthSession } = useAuthStore();
  const inputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);

  const [otp, setOtp] = useState('');
  const [requestId, setRequestId] = useState<string | undefined>(initialRequestId);
  const [currentTestOtp, setCurrentTestOtp] = useState<string | undefined>(
    isProduction ? undefined : testOtp
  );
  const [timer, setTimer] = useState(cooldownSeconds ?? 60);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [error, setError] = useState('');

  useEffect(() => {
    const interval = setInterval(() => {
      setTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (isDevOtpEnv && !currentTestOtp && mobile) {
      fetch(`${API_BASE_URL}/dev/otp/${encodeURIComponent(mobile.trim())}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.success && d.otp) {
            setCurrentTestOtp(d.otp);
          }
        })
        .catch(() => {});
    }
  }, [mobile, currentTestOtp, isDevOtpEnv]);

  const getPurpose = (): 'AUTH' | 'REGISTRATION' | 'LOGIN' | 'PASSWORD_RESET' => {
    if (mode === 'AUTH') return 'AUTH';
    if (mode === 'SIGNUP') return 'REGISTRATION';
    if (mode === 'LOGIN') return 'LOGIN';
    return 'PASSWORD_RESET';
  };

  const mapOtpError = (err: any, fallback: string): string => {
    if (!err?.code && /network|fetch|timeout|connect/i.test(err?.message || '')) {
      return 'Network unavailable. Please check your internet connection and try again.';
    }
    if (err.code === 'MAX_ATTEMPTS_EXCEEDED') {
      return 'Too many incorrect attempts. Please request a new verification code.';
    }
    if (err.code === 'INVALID_OTP') {
      return typeof err.attemptsRemaining === 'number'
        ? `Invalid verification code. ${err.attemptsRemaining} attempt(s) remaining.`
        : err.message || 'Invalid verification code entered.';
    }
    if (err.code === 'EXPIRED_OR_NOT_FOUND') {
      return 'Verification code expired or not found. Please request a new code.';
    }
    if (
      err.code === 'OTP_COOLDOWN_ACTIVE' ||
      err.code === 'OTP_HOURLY_LIMIT_EXCEEDED' ||
      err.code === 'OTP_DAILY_LIMIT_EXCEEDED' ||
      err.code === 'OTP_RATE_LIMIT_EXCEEDED' ||
      err.code === 'OTP_IN_FLIGHT'
    ) {
      return err.message || 'Too many OTP requests. Please wait before trying again.';
    }
    if (err.code === 'SMS_PROVIDER_UNAVAILABLE' || err.code === 'OTP_DISPATCH_FAILED') {
      return err.message || 'OTP service is temporarily unavailable. Please try again shortly.';
    }
    return err?.message || fallback;
  };

  const handleOtpChange = (text: string) => {
    const sanitized = text.replace(/\D/g, '').slice(0, 6);
    setOtp(sanitized);
    if (error) setError('');
  };

  const handleVerify = async () => {
    const trimmedOtp = otp.trim();
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setError('Please enter a valid 6-digit verification code');
      return;
    }

    setIsLoading(true);
    setError('');
    setStatusMessage('');

    try {
      const response = await verifyOtpApi({
        mobile: mobile.trim(),
        otp: trimmedOtp,
        purpose: getPurpose(),
        requestId,
      });

      if (response.success && response.data?.tokens && response.data?.user) {
        setStatusMessage('Verified! Opening Home...');
        await setAuthSession(response.data.user, response.data.tokens);
        return;
      }

      if (response.success && response.data?.isNewUser && response.data?.registrationToken) {
        navigation.replace('Signup', {
          mobile: response.data.mobile || mobile.trim(),
          registrationToken: response.data.registrationToken,
          existingName: response.data.existingName,
        });
        return;
      }

      setError('Unexpected verification response. Please try again.');
    } catch (err: any) {
      // On deployed pre-AUTH backend, LOGIN OTP verify succeeds OTP check and returns
      // ACCOUNT_NOT_ACTIVE when the mobile has no active account yet -> proceed to new-user registration.
      if (mode === 'LOGIN' && err.code === 'ACCOUNT_NOT_ACTIVE') {
        navigation.replace('Signup', {
          mobile: mobile.trim(),
          legacyRegistration: true,
        });
        return;
      }
      setError(mapOtpError(err, 'Verification failed. Please try again.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (timer > 0 || isResending) return;
    setIsResending(true);
    setError('');
    setStatusMessage('Sending new verification code...');

    try {
      const res = await sendOtpApi({
        mobile: mobile.trim(),
        purpose: getPurpose(),
      });
      if (res.data?.requestId) {
        setRequestId(res.data.requestId);
      }
      if (res.data?.testOtp && !isProduction) {
        setCurrentTestOtp(res.data.testOtp);
      } else if (isDevOtpEnv) {
        fetch(`${API_BASE_URL}/dev/otp/${encodeURIComponent(mobile.trim())}`)
          .then((r) => r.json())
          .then((d) => {
            if (d.success && d.otp) {
              setCurrentTestOtp(d.otp);
            }
          })
          .catch(() => {});
      }
      setTimer(res.data?.cooldownSeconds ?? 60);
      setOtp('');
      setStatusMessage('A new 6-digit code has been sent.');
      inputRef.current?.focus();
    } catch (err: any) {
      setStatusMessage('');
      setError(mapOtpError(err, 'Failed to resend code. Please try again.'));
    } finally {
      setIsResending(false);
    }
  };

  const formattedMobile = mobile.startsWith('+91') ? mobile : `+91 ${mobile}`;

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <Header title={t('auth.verifyOtp')} onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardView}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.mobileRow}>
            <Text style={styles.subtitle}>Enter the 6-digit code sent to {formattedMobile}</Text>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => navigation.goBack()}
              style={styles.editBadge}
            >
              <Edit2 size={12} color={THEME.colors.primary} />
              <Text style={styles.editBadgeText}>Edit</Text>
            </TouchableOpacity>
          </View>

          {!isProduction && currentTestOtp ? (
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.devOtpPill}
              onPress={() => {
                setOtp(currentTestOtp);
                setError('');
              }}
            >
              <Text style={styles.devOtpText}>
                Staging Test OTP: <Text style={styles.devOtpCode}>{currentTestOtp}</Text> (Tap to fill)
              </Text>
            </TouchableOpacity>
          ) : null}

          <Card variant="elevated" style={styles.card}>
            <Pressable
              onPress={() => inputRef.current?.focus()}
              style={styles.otpBoxRow}
              accessibilityRole="button"
              accessibilityLabel="Verification code input"
            >
              {Array.from({ length: 6 }).map((_, index) => {
                const digit = otp[index] || '';
                const isCurrent = otp.length === index;
                return (
                  <View
                    key={index}
                    style={[
                      styles.digitBox,
                      digit ? styles.digitBoxFilled : undefined,
                      isCurrent ? styles.digitBoxActive : undefined,
                      error ? styles.digitBoxError : undefined,
                    ]}
                  >
                    <Text style={styles.digitText}>{digit}</Text>
                  </View>
                );
              })}
            </Pressable>

            <TextInput
              ref={inputRef}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              maxLength={6}
              value={otp}
              onChangeText={handleOtpChange}
              style={styles.hiddenInput}
              autoFocus
            />

            {statusMessage && !error ? (
              <Text style={styles.statusText}>{statusMessage}</Text>
            ) : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Button
              title="Verify & Continue"
              onPress={handleVerify}
              variant="primary"
              size="lg"
              isLoading={isLoading}
              disabled={otp.length !== 6}
              style={styles.verifyBtn}
            />

            <View style={styles.resendRow}>
              {timer > 0 ? (
                <Text style={styles.timerText}>
                  Resend OTP in <Text style={styles.timerBold}>{timer}s</Text>
                </Text>
              ) : (
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={handleResend}
                  disabled={isResending}
                >
                  <Text style={styles.resendLink}>
                    {isResending ? 'Sending OTP...' : t('auth.resendOtp')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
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
  scrollContent: {
    padding: THEME.spacing.lg,
    paddingBottom: 32,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
  },
  mobileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 18,
    flexWrap: 'wrap',
  },
  subtitle: {
    fontSize: 13.5,
    color: THEME.colors.textSecondary,
    textAlign: 'center',
  },
  editBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.colors.primarySubtle,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: THEME.borderRadius.full,
    borderWidth: 1,
    borderColor: THEME.glass.border,
  },
  editBadgeText: {
    color: THEME.colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  devOtpPill: {
    backgroundColor: THEME.colors.goldSubtle,
    borderWidth: 1,
    borderColor: THEME.colors.goldAccent,
    borderRadius: THEME.borderRadius.full,
    paddingHorizontal: 14,
    paddingVertical: 6,
    marginBottom: 14,
  },
  devOtpText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.goldDark,
  },
  devOtpCode: {
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  card: {
    width: '100%',
    padding: THEME.spacing.xl,
    alignItems: 'center',
    borderRadius: THEME.borderRadius.xl,
    borderColor: THEME.glass.borderStrong,
  },
  otpBoxRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 18,
    gap: 8,
  },
  digitBox: {
    flex: 1,
    height: 54,
    borderRadius: THEME.borderRadius.md,
    backgroundColor: THEME.colors.surfaceSubtle,
    borderWidth: 1.5,
    borderColor: THEME.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  digitBoxFilled: {
    borderColor: THEME.colors.primary,
    backgroundColor: THEME.colors.primarySubtle,
  },
  digitBoxActive: {
    borderColor: THEME.colors.goldAccent,
    borderWidth: 2,
  },
  digitBoxError: {
    borderColor: THEME.colors.danger,
  },
  digitText: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
  },
  hiddenInput: {
    position: 'absolute',
    opacity: 0,
    width: 1,
    height: 1,
  },
  errorText: {
    color: THEME.colors.danger,
    fontSize: 13,
    marginBottom: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  statusText: {
    color: THEME.colors.textSecondary,
    fontSize: 12,
    marginBottom: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
  verifyBtn: {
    width: '100%',
    marginTop: 4,
  },
  resendRow: {
    marginTop: 16,
  },
  timerText: {
    color: THEME.colors.textMuted,
    fontSize: 13,
  },
  timerBold: {
    color: THEME.colors.primary,
    fontWeight: '800',
  },
  resendLink: {
    color: THEME.colors.primary,
    fontWeight: '800',
    fontSize: 14,
  },
});
