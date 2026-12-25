import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { PointsCoin } from './PointsCoin';

interface AdpayonLogoProps {
  size?: 'md' | 'lg';
  showTagline?: boolean;
  tagline?: string;
  style?: ViewStyle;
}

/**
 * Official ADPAYON brand mark combining the dimensional gold 'A' emblem
 * and two-tone Adpayon wordmark from HomeTopHeader / PointsCoin.
 */
export const AdpayonLogo: React.FC<AdpayonLogoProps> = ({
  size = 'md',
  showTagline = false,
  tagline,
  style,
}) => {
  const coinSize = size === 'lg' ? 56 : 42;
  const fontSize = size === 'lg' ? 32 : 28;

  return (
    <View style={[styles.container, style]}>
      <PointsCoin size={coinSize} label="A" />
      <View style={styles.wordmarkRow}>
        <Text style={[styles.brandAd, { fontSize }]}>Ad</Text>
        <Text style={[styles.brandPayon, { fontSize }]}>payon</Text>
      </View>
      {showTagline && tagline ? (
        <Text style={styles.tagline}>{tagline}</Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  brandAd: {
    fontWeight: '900',
    color: '#7C3AED',
    letterSpacing: -0.6,
  },
  brandPayon: {
    fontWeight: '900',
    color: '#211A35',
    letterSpacing: -0.6,
  },
  tagline: {
    marginTop: 4,
    fontSize: 13,
    color: '#716A80',
    textAlign: 'center',
    fontWeight: '500',
  },
});
