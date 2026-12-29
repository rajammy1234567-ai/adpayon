import React, { useCallback, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { THEME } from '../../constants/theme';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';

type Props = NativeStackScreenProps<RootStackParamList, 'Splash'>;

const OFFICIAL_LOGO = require('../../../assets/logo-full.png');

export const SplashScreen: React.FC<Props> = () => {
  const { initializeAuth, sessionRestoreError, isLoading, logout } = useAuthStore();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;

  const handleLayoutRoot = useCallback(() => {
    if (Platform.OS !== 'web') {
      ExpoSplashScreen.hideAsync().catch(() => {});
    }
  }, []);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 240,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 8,
        useNativeDriver: true,
      }),
    ]).start();

    initializeAuth();
  }, [fadeAnim, scaleAnim, initializeAuth]);

  return (
    <View style={styles.container} onLayout={handleLayoutRoot}>
      <Animated.View
        style={[
          styles.content,
          { opacity: fadeAnim, transform: [{ scale: scaleAnim }] },
        ]}
      >
        <Image
          source={OFFICIAL_LOGO}
          style={styles.logoImage}
          resizeMode="contain"
          accessibilityLabel="AdPayOn - Earn With Every Referral"
        />

        {sessionRestoreError ? (
          <View style={styles.retryCard}>
            <Text style={styles.retryTitle}>Connection Issue</Text>
            <Text style={styles.retryBody}>{sessionRestoreError}</Text>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={isLoading}
              onPress={() => initializeAuth()}
              style={styles.retryButton}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.retryButtonText}>Retry Connection</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.75}
              disabled={isLoading}
              onPress={() => logout()}
              style={styles.switchAccountBtn}
            >
              <Text style={styles.switchAccountText}>Sign in with another number</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </Animated.View>

      <View style={styles.footer}>
        {!sessionRestoreError ? (
          <ActivityIndicator size="small" color={THEME.colors.primary} />
        ) : null}
        <Text style={styles.versionText}>AdPayOn</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    padding: THEME.spacing.xl,
  },
  content: {
    alignItems: 'center',
    width: '100%',
  },
  logoImage: {
    width: 240,
    height: 260,
  },
  retryCard: {
    marginTop: 28,
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#F8F7FC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5DFF2',
    padding: 18,
    alignItems: 'center',
  },
  retryTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#211A35',
  },
  retryBody: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    color: '#5B536E',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 14,
    width: '100%',
    height: 44,
    borderRadius: 12,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  switchAccountBtn: {
    marginTop: 12,
    paddingVertical: 6,
  },
  switchAccountText: {
    color: '#7C3AED',
    fontSize: 13,
    fontWeight: '700',
  },
  footer: {
    position: 'absolute',
    bottom: 40,
    alignItems: 'center',
  },
  versionText: {
    color: THEME.colors.textMuted,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 10,
  },
});
