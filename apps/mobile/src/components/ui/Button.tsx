import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TextStyle,
  ViewStyle,
} from 'react-native';
import { THEME } from '../../constants/theme';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { MOTION } from '../../utils/motion';

export type ButtonVariant = 'primary' | 'secondary' | 'gold' | 'outline' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  disabled?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: ViewStyle;
  textStyle?: TextStyle;
}

export const Button: React.FC<ButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  style,
  textStyle,
}) => {
  const getContainerStyle = (): ViewStyle => {
    const sizeStyle: ViewStyle =
      size === 'sm'
        ? { paddingVertical: 8, paddingHorizontal: 14, minHeight: 40 }
        : size === 'lg'
        ? { paddingVertical: 16, paddingHorizontal: 24, minHeight: 48 }
        : { paddingVertical: 12, paddingHorizontal: 18, minHeight: 48 };

    const base: ViewStyle = {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      opacity: disabled || isLoading ? 0.6 : 1,
      ...sizeStyle,
    };

    // Variant with 3D tactile bottom lip
    switch (variant) {
      case 'primary':
        return {
          ...base,
          backgroundColor: THEME.colors.primary,
          borderTopWidth: 1,
          borderTopColor: '#9F67FF',
          borderBottomWidth: 3.5,
          borderBottomColor: '#4C1D95',
          shadowColor: THEME.colors.primary,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.28,
          shadowRadius: 8,
          elevation: 4,
        };
      case 'gold':
        return {
          ...base,
          backgroundColor: THEME.colors.goldLight,
          borderTopWidth: 1,
          borderTopColor: '#FEF08A',
          borderBottomWidth: 3.5,
          borderBottomColor: '#CA8A04',
          shadowColor: THEME.colors.gold,
          shadowOffset: { width: 0, height: 4 },
          shadowOpacity: 0.24,
          shadowRadius: 8,
          elevation: 4,
        };
      case 'secondary':
        return {
          ...base,
          backgroundColor: THEME.colors.surfaceSubtle,
          borderWidth: 1,
          borderTopColor: '#FFFFFF',
          borderColor: THEME.colors.border,
          borderBottomWidth: 3,
          borderBottomColor: '#D4CCE6',
        };
      case 'outline':
        return {
          ...base,
          backgroundColor: '#FFFFFF',
          borderWidth: 1.5,
          borderBottomWidth: 3,
          borderColor: THEME.colors.primary,
        };
      case 'danger':
        return {
          ...base,
          backgroundColor: THEME.colors.danger,
          borderBottomWidth: 3.5,
          borderBottomColor: '#B91C1C',
        };
      case 'ghost':
        return {
          ...base,
          backgroundColor: 'transparent',
        };
    }
  };

  const getTextStyle = (): TextStyle => {
    const fontSize = size === 'sm' ? 13 : size === 'lg' ? 16 : 14;
    const base: TextStyle = {
      fontWeight: '700',
      letterSpacing: 0.3,
      fontSize,
    };

    switch (variant) {
      case 'primary':
      case 'danger':
        return { ...base, color: '#FFFFFF' };
      case 'gold':
        return { ...base, color: THEME.colors.textPrimary };
      case 'outline':
        return { ...base, color: THEME.colors.primary };
      case 'ghost':
      case 'secondary':
      default:
        return { ...base, color: THEME.colors.textPrimary };
    }
  };

  const reducedMotion = useReducedMotion();
  const pressAnim = useRef(new Animated.Value(0)).current;
  const handlePressIn = () => {
    if (reducedMotion) {
      pressAnim.setValue(1);
      return;
    }
    Animated.timing(pressAnim, {
      toValue: 1,
      duration: MOTION.tapMs,
      easing: MOTION.easeOut,
      useNativeDriver: true,
    }).start();
  };
  const handlePressOut = () => {
    if (reducedMotion) {
      pressAnim.setValue(0);
      return;
    }
    Animated.spring(pressAnim, {
      toValue: 0,
      ...MOTION.springSnappy,
    }).start();
  };
  const animatedTransform = reducedMotion
    ? { opacity: pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.85] }) }
    : {
        transform: [
          { scaleX: pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] }) },
          { scaleY: pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.955] }) },
          { translateY: pressAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 1.5] }) },
        ],
      };

  return (
    <Animated.View style={animatedTransform}>
      <Pressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled || isLoading}
        style={[getContainerStyle(), style]}
      >
        {isLoading ? (
          <ActivityIndicator
            size="small"
            color={variant === 'primary' || variant === 'danger' ? '#FFFFFF' : THEME.colors.textPrimary}
          />
        ) : (
          <>
            {leftIcon ? <>{leftIcon}</> : null}
            <Text
              style={[
                getTextStyle(),
                leftIcon ? { marginLeft: 8 } : undefined,
                rightIcon ? { marginRight: 8 } : undefined,
                textStyle,
              ]}
            >
              {title}
            </Text>
            {rightIcon ? <>{rightIcon}</> : null}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
};
