import React from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { THEME } from '../../constants/theme';
import { useReduceTransparency } from '../../hooks/useReduceTransparency';

export type CardVariant = 'default' | 'elevated' | 'glass' | 'gold' | 'emerald';

interface CardProps {
  children: React.ReactNode;
  variant?: CardVariant;
  style?: ViewStyle;
}

export const Card: React.FC<CardProps> = ({ children, variant = 'default', style }) => {
  const reduceTransparency = useReduceTransparency();
  const getStyle = (): ViewStyle => {
    switch (variant) {
      case 'elevated':
        return {
          ...styles.elevated,
          backgroundColor: reduceTransparency ? THEME.colors.surface : THEME.glass.surfaceStrong,
        };
      case 'glass':
        return {
          ...styles.glass,
          backgroundColor: reduceTransparency ? THEME.colors.surface : THEME.glass.surface,
        };
      case 'gold':
        return {
          ...styles.gold,
          backgroundColor: reduceTransparency ? THEME.colors.goldSubtle : THEME.glass.surfaceGold,
        };
      case 'emerald':
        return styles.emerald;
      case 'default':
      default:
        return {
          ...styles.default,
          backgroundColor: reduceTransparency ? THEME.colors.surface : THEME.glass.surface,
        };
    }
  };

  return <View style={[styles.base, getStyle(), style]}>{children}</View>;
};

const styles = StyleSheet.create({
  base: {
    borderRadius: THEME.borderRadius.lg,
    padding: THEME.spacing.lg,
    backgroundColor: THEME.glass.surface,
    borderWidth: 1,
    borderTopColor: THEME.glass.highlightTop,
    borderColor: THEME.glass.border,
    borderBottomWidth: 2.5,
    borderBottomColor: THEME.glass.lipBottom,
  },
  default: {
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    elevation: 2,
  },
  elevated: {
    borderColor: THEME.glass.borderStrong,
    borderBottomWidth: 3,
    borderBottomColor: THEME.glass.lipBottom,
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.11,
    shadowRadius: 14,
    elevation: 5,
  },
  glass: {
    borderColor: THEME.glass.borderStrong,
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  gold: {
    backgroundColor: THEME.colors.goldSubtle,
    borderColor: '#FDE68A',
    borderBottomWidth: 2.5,
    borderBottomColor: '#F59E0B',
    borderWidth: 1,
  },
  emerald: {
    backgroundColor: THEME.colors.emeraldSubtle,
    borderColor: '#BBF7D0',
    borderBottomWidth: 2.5,
    borderBottomColor: '#86EFAC',
    borderWidth: 1,
  },
});
