import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { NativeModules, Platform } from 'react-native';
import {
  DEFAULT_SAFE_AD_CONFIG,
  PublicAdConfig,
  fetchPublicAdConfig,
} from '../../services/ads/AdConfigurationService';
import { AdConsentManager, ConsentState } from '../../services/ads/AdConsentManager';
import { AdFrequencyController } from '../../services/ads/AdFrequencyController';
import { InterstitialAdManager } from '../../services/ads/InterstitialAdManager';

interface AdContextValue {
  config: PublicAdConfig;
  consent: ConsentState;
  isExpoGo: boolean;
  isNativeSdkReady: boolean;
  frequency: AdFrequencyController;
  interstitial: InterstitialAdManager;
  refreshAdConfig: () => Promise<void>;
  grantConsent: (personalized: boolean) => void;
  withdrawConsent: () => void;
}

const AdContext = createContext<AdContextValue | null>(null);

function detectNativeGoogleMobileAds(): boolean {
  if (Platform.OS === 'web') return false;
  // Never import react-native-google-mobile-ads in Expo Go; probe NativeModules safely
  return Boolean((NativeModules as any)?.RNGoogleMobileAdsModule);
}

export const AdProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<PublicAdConfig>(DEFAULT_SAFE_AD_CONFIG);
  const [consent, setConsent] = useState<ConsentState>(() => AdConsentManager.getState());

  const isNativeSdkReady = useMemo(() => detectNativeGoogleMobileAds(), []);
  const isExpoGo = !isNativeSdkReady;

  const frequencyRef = useRef<AdFrequencyController | null>(null);
  if (!frequencyRef.current) {
    frequencyRef.current = new AdFrequencyController();
  }
  const interstitialRef = useRef<InterstitialAdManager | null>(null);
  if (!interstitialRef.current) {
    interstitialRef.current = new InterstitialAdManager(frequencyRef.current);
  }

  const refreshAdConfig = async () => {
    const nextConfig = await fetchPublicAdConfig();
    setConfig(nextConfig);
    const nextConsent = await AdConsentManager.refreshConsentInfo(isNativeSdkReady);
    setConsent(nextConsent);
  };

  useEffect(() => {
    refreshAdConfig();
  }, []);

  const value = useMemo<AdContextValue>(
    () => ({
      config,
      consent,
      isExpoGo,
      isNativeSdkReady,
      frequency: frequencyRef.current!,
      interstitial: interstitialRef.current!,
      refreshAdConfig,
      grantConsent: (personalized: boolean) => {
        setConsent(AdConsentManager.grantConsentForSession(personalized));
      },
      withdrawConsent: () => {
        setConsent(AdConsentManager.denyOrWithdrawConsent());
      },
    }),
    [config, consent, isExpoGo, isNativeSdkReady]
  );

  return <AdContext.Provider value={value}>{children}</AdContext.Provider>;
};

export function useAds(): AdContextValue {
  const ctx = useContext(AdContext);
  if (!ctx) {
    throw new Error('useAds must be used inside AdProvider');
  }
  return ctx;
}
