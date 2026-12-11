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
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Header } from '../../components/ui/Header';
import { Input } from '../../components/ui/Input';
import { THEME } from '../../constants/theme';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { sendOtpApi, verifyOtpApi, resetPasswordApi } from '../../services/api/auth.api';

type Props = NativeStackScreenProps<RootStackParamList, 'OTPVerify'>;

export const OTPVerifyScreen: React.FC<Props> = ({ route, navigation }) => {
  const { t } = useTranslation();
  const { mobile, mode, testOtp, requestId: initialRequestId, cooldownSeconds } = route.params;
  const appEnv = process.env.EXPO_PUBLIC_APP_ENV || 'staging';
  const isProduction = appEnv === 'production';
  const isDevOtpEnv = __DEV__ && (appEnv === 'development' || appEnv === 'sandbox');
  const { setAuthSession } = useAuthStore();
  const inputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);

  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [requestId, setRequestId] = useState<string | undefined>(initialRequestId);
  const [currentTestOtp, setCurrentTestOtp] = useState<string | undefined>(
    isProduction ? undefined : testOtp
  );
  const [timer, setTimer] = useState(cooldownSeconds ?? 60);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>(
    'Verification code sent. Please check your SMS.'
  );
  const [error, setError] = useState('');

  useEffect(() => {
    const interval = setInterval(() => {
      setTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (isDevOtpEnv && !currentTestOtp && mobile) {
      const baseUrl = process.env.EXPO_PUBLIC_API_URL || 'http://127.0.0.1:5001/api';
      fetch(`${baseUrl}/dev/otp/${encodeURIComponent(mobile.trim())}`)
        .then((r) => r.json())
        .then((d) => {
          if (d.success && d.otp) {
            setCurrentTestOtp(d.otp);
          }
        })
        .catch(() => {});
    }
  }, [mobile, currentTestOtp, isDevOtpEnv]);

  const getPurpose = (): 'REGISTRATION' | 'LOGIN' | 'PASSWORD_RESET' => {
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
      return 'SMS provider is temporarily unavailable. Please try again shortly.';
    }
    return err?.message || fallback;
  };

  const handleVerify = async () => {
    if (otp.trim().length !== 6) {
      setError('Please enter all 6 digits of your verification code');
      return;
    }
    if (mode === 'RESET') {
      if (newPassword.length < 6) {
        setError('New password must be at least 6 characters');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('Passwords do not match');
        return;
      }
    }
    setIsLoading(true);
    setError('');
    setStatusMessage('');

    try {
      if (mode === 'RESET') {
        await resetPasswordApi({
          mobile: mobile.trim(),
          otp: otp.trim(),
          newPassword,
          requestId,
        });
        setStatusMessage('Verification successful! Password updated. Redirecting to login...');
        setTimeout(() => {
          navigation.replace('OTPLogin');
        }, 900);
        return;
      }

      const response = await verifyOtpApi({
        mobile: mobile.trim(),
        otp: otp.trim(),
        purpose: getPurpose(),
        requestId,
      });

      if (response.success && response.data?.tokens && response.data?.user) {
        setStatusMessage('Verification successful! Opening your dashboard...');
        await setAuthSession(response.data.user, response.data.tokens);
      }
    } catch (err: any) {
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
        const baseUrl = process.env.EXPO_PUBLIC_API_URL || 'http://127.0.0.1:5001/api';
        fetch(`${baseUrl}/dev/otp/${encodeURIComponent(mobile.trim())}`)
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
      setStatusMessage('A new verification code has been sent to your mobile.');
      inputRef.current?.focus();
    } catch (err: any) {
      setStatusMessage('');
      setError(mapOtpError(err, 'Failed to resend code. Please try again.'));
    } finally {
      setIsResending(false);
    }
  };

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
          <View style={styles.iconCircle}>
            <Text style={styles.iconEmoji}>📱</Text>
          </View>
          <Text style={styles.title}>{t('auth.verifyOtp')}</Text>
          <Text style={styles.subtitle}>
            {t('auth.otpSentTo')} +91 {mobile}
          </Text>

          {!isProduction && currentTestOtp ? (
            <View style={styles.stagingBanner}>
              <View style={styles.stagingBadge}>
                <Text style={styles.stagingBadgeText}>Staging test OTP — no SMS sent</Text>
              </View>
              <Text style={styles.stagingOtpCode}>{currentTestOtp}</Text>
              <Text style={styles.stagingWarning}>TEST OTP — NOT FOR PRODUCTION</Text>
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.stagingAutoFillBtn}
                onPress={() => {
                  setOtp(currentTestOtp);
                  setError('');
                }}
              >
                <Text style={styles.stagingAutoFillText}>⚡ Tap to Auto-fill Code</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <Card variant="elevated" style={styles.card}>
            <Text style={styles.otpLabel}>{t('auth.enterOtp')}</Text>

            {/* Clickable OTP Digit Box Area - Focusing input on tap */}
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
                    ]}
                  >
                    <Text style={styles.digitText}>{digit}</Text>
                  </View>
                );
              })}
            </Pressable>

            {/* Hidden Input to handle keyboard & platform SMS OTP autofill */}
            <TextInput
              ref={inputRef}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="sms-otp"
              maxLength={6}
              value={otp}
              onChangeText={(text) => {
                setOtp(text.replace(/\D/g, '').slice(0, 6));
                setError('');
              }}
              style={styles.hiddenInput}
              autoFocus
            />

            {mode === 'RESET' ? (
              <View style={styles.resetFields}>
                <Input
                  label="New Password"
                  placeholder="Minimum 6 characters"
                  secureTextEntry
                  value={newPassword}
                  onChangeText={(text) => {
                    setNewPassword(text);
                    setError('');
                  }}
                />
                <Input
                  label="Confirm New Password"
                  placeholder="Re-enter new password"
                  secureTextEntry
                  value={confirmPassword}
                  onChangeText={(text) => {
                    setConfirmPassword(text);
                    setError('');
                  }}
                />
              </View>
            ) : null}

            {statusMessage && !error ? (
              <Text style={styles.statusText}>{statusMessage}</Text>
            ) : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <Button
              title={mode === 'RESET' ? 'Verify & Reset Password' : 'Verify & Continue'}
              onPress={handleVerify}
              variant="primary"
              size="lg"
              isLoading={isLoading}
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

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => navigation.goBack()}
              style={styles.changeMobileBtn}
            >
              <Text style={styles.changeMobileText}>Change Mobile Number</Text>
            </TouchableOpacity>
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
    paddingBottom: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexGrow: 1,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: THEME.colors.primarySubtle,
    borderWidth: 1.5,
    borderColor: THEME.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconEmoji: {
    fontSize: 32,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: THEME.colors.textPrimary,
  },
  subtitle: {
    fontSize: 13,
    color: THEME.colors.textSecondary,
    marginTop: 6,
    marginBottom: 24,
    textAlign: 'center',
  },
  card: {
    width: '100%',
    padding: THEME.spacing.xl,
    alignItems: 'center',
    backgroundColor: THEME.colors.surface,
  },
  otpLabel: {
    color: THEME.colors.textMuted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 16,
  },
  otpBoxRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 20,
    gap: 8,
  },
  digitBox: {
    flex: 1,
    height: 52,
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
    borderColor: THEME.colors.primary,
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
    color: '#10B981',
    fontSize: 12,
    marginBottom: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  resetFields: {
    width: '100%',
    marginBottom: 8,
  },
  changeMobileBtn: {
    marginTop: 14,
    paddingVertical: 4,
  },
  changeMobileText: {
    color: THEME.colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  verifyBtn: {
    width: '100%',
    marginTop: 8,
  },
  resendRow: {
    marginTop: 20,
  },
  timerText: {
    color: THEME.colors.textMuted,
    fontSize: 13,
  },
  timerBold: {
    color: THEME.colors.primary,
    fontWeight: '700',
  },
  resendLink: {
    color: THEME.colors.primary,
    fontWeight: '800',
    fontSize: 14,
  },
  stagingBanner: {
    width: '100%',
    backgroundColor: THEME.colors.goldSubtle,
    borderWidth: 1.5,
    borderColor: THEME.colors.gold,
    borderRadius: THEME.borderRadius.lg,
    padding: THEME.spacing.md,
    alignItems: 'center',
    marginBottom: 20,
  },
  stagingBadge: {
    backgroundColor: THEME.colors.gold,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
    marginBottom: 6,
  },
  stagingBadgeText: {
    color: '#000000',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  stagingOtpCode: {
    fontSize: 28,
    fontWeight: '900',
    color: THEME.colors.gold,
    letterSpacing: 6,
    marginVertical: 4,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  stagingWarning: {
    color: THEME.colors.textSecondary,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  stagingAutoFillBtn: {
    backgroundColor: THEME.colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: THEME.borderRadius.sm,
    borderWidth: 1,
    borderColor: THEME.colors.gold,
    ...THEME.shadows.card,
  },
  stagingAutoFillText: {
    color: THEME.colors.gold,
    fontSize: 12,
    fontWeight: '700',
  },
});
