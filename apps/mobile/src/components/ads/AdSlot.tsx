import React from 'react';
import {
  AdPlacementKey,
  PROHIBITED_AD_SCREENS,
} from '../../services/ads/AdConfigurationService';
import { useAds } from './AdProvider';

interface AdSlotProps {
  screenName: string;
  placement: AdPlacementKey;
  format: 'banner' | 'native';
  activeTimerBlocking?: boolean;
  hasFailed?: boolean;
  children: (mode: 'mock' | 'native') => React.ReactNode;
}

/**
 * Policy & lifecycle gate for every advertisement placement.
 * Renders clean non-clickable placeholders in standalone APK & Expo Go when testPreviewMode is enabled,
 * while keeping real Google ads disabled unless explicitly activated with valid consent.
 */
export const AdSlot: React.FC<AdSlotProps> = ({
  screenName,
  placement,
  format,
  activeTimerBlocking = false,
  hasFailed = false,
  children,
}) => {
  const { config, consent, isNativeSdkReady } = useAds();

  if (PROHIBITED_AD_SCREENS.has(screenName)) return null;
  if (config.emergencyShutdown) return null;
  if (activeTimerBlocking || hasFailed) return null;
  if (!config.placements[placement]) return null;
  if (!config.formats[format]) return null;

  // Global kill switch: unless testPreviewMode is enabled, render nothing
  if (!config.adsEnabled && !config.testPreviewMode) {
    return null;
  }

  // Standalone & Expo Go placeholder mode when real ads are disabled
  if (!config.adsEnabled && config.testPreviewMode) {
    return <>{children('mock')}</>;
  }

  // Live native ad path (requires native SDK + obtained consent)
  if (config.adsEnabled && isNativeSdkReady) {
    if (!consent.canRequestAds) return null;
    return <>{children('native')}</>;
  }

  return null;
};
