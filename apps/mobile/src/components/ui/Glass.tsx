import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { THEME } from '../../constants/theme';
import { useReduceTransparency } from '../../hooks/useReduceTransparency';

interface GlassContainerProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'neutral' | 'violet' | 'gold';
}

/**
 * Frosted translucent card surface with 3D specular top edge and restrained violet shadow.
 * Automatically falls back to opaque surfaces when OS Reduce Transparency is enabled.
 */
export const GlassCard: React.FC<GlassContainerProps> = ({
  children,
  style,
  tone = 'neutral',
}) => {
  const reduceTransparency = useReduceTransparency();
  const bg = reduceTransparency
    ? tone === 'violet'
      ? THEME.colors.surfaceSubtle
      : tone === 'gold'
      ? THEME.colors.goldSubtle
      : THEME.colors.surface
    : tone === 'violet'
    ? THEME.glass.surfaceViolet
    : tone === 'gold'
    ? THEME.glass.surfaceGold
    : THEME.glass.surface;

  return (
    <View style={[styles.glassCard, { backgroundColor: bg }, style]}>
      {children}
    </View>
  );
};

/**
 * Shared frosted glass header bar surface.
 */
export const GlassHeader: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle> }> = ({
  children,
  style,
}) => {
  const reduceTransparency = useReduceTransparency();
  return (
    <View
      style={[
        styles.glassHeader,
        { backgroundColor: reduceTransparency ? THEME.colors.surface : THEME.glass.surfaceStrong },
        style,
      ]}
    >
      {children}
    </View>
  );
};

/**
 * Shared frosted glass dialog / modal container with 3D rim and crisp contrast.
 */
export const GlassDialog: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle> }> = ({
  children,
  style,
}) => {
  const reduceTransparency = useReduceTransparency();
  return (
    <View
      style={[
        styles.glassDialog,
        { backgroundColor: reduceTransparency ? THEME.colors.surface : THEME.glass.surfaceStrong },
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  glassCard: {
    borderRadius: THEME.borderRadius.lg,
    padding: THEME.spacing.lg,
    borderWidth: 1,
    borderColor: THEME.glass.border,
    borderTopColor: THEME.glass.highlightTop,
    borderBottomWidth: 2.5,
    borderBottomColor: THEME.glass.lipBottom,
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  glassHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: THEME.glass.border,
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  glassDialog: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: THEME.glass.borderStrong,
    borderTopColor: THEME.glass.highlightTop,
    borderBottomWidth: 4,
    borderBottomColor: THEME.glass.lipBottom,
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 12,
  },
});
