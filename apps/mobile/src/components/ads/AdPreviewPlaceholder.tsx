import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface AdPreviewPlaceholderProps {
  variant: 'banner' | 'native';
  placement: string;
}

/**
 * Clean, premium, non-clickable Advertisement Space placeholder.
 * Works identically in Expo Go and standalone APK without native ad SDKs.
 */
export const AdPreviewPlaceholder: React.FC<AdPreviewPlaceholderProps> = ({
  variant,
  placement,
}) => {
  const isBanner = variant === 'banner';

  return (
    <View
      pointerEvents="none"
      accessibilityLabel={`Advertisement Space ${placement}`}
      style={isBanner ? styles.bannerContainer : styles.nativeContainer}
    >
      <View style={styles.pill}>
        <Text style={styles.title}>Advertisement Space</Text>
      </View>
      <Text style={styles.subtitle}>Coming Soon</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  bannerContainer: {
    marginHorizontal: 16,
    marginVertical: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.18)',
    paddingHorizontal: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    shadowColor: '#4C1D95',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  nativeContainer: {
    marginVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.28)',
    paddingHorizontal: 18,
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#4C1D95',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  pill: {
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  title: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#5B21B6',
    letterSpacing: 0.3,
  },
  subtitle: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#716A80',
  },
});
