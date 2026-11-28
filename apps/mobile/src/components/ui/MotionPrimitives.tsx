import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { MOTION } from '../../utils/motion';

interface MotionPressProps {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  squash?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: 'button' | 'link' | 'none';
}

/**
 * Tactile press wrapper with subtle squash-and-stretch (80-120ms) and spring follow-through.
 */
export const MotionPress: React.FC<MotionPressProps> = ({
  children,
  onPress,
  disabled = false,
  style,
  squash = true,
  accessibilityLabel,
  accessibilityRole = 'button',
}) => {
  const reducedMotion = useReducedMotion();
  const anim = useRef(new Animated.Value(0)).current;

  const onPressIn = () => {
    if (disabled) return;
    if (reducedMotion) {
      anim.setValue(1);
      return;
    }
    Animated.timing(anim, {
      toValue: 1,
      duration: MOTION.tapMs,
      easing: MOTION.easeOut,
      useNativeDriver: true,
    }).start();
  };

  const onPressOut = () => {
    if (reducedMotion) {
      anim.setValue(0);
      return;
    }
    Animated.spring(anim, {
      toValue: 0,
      ...MOTION.springSnappy,
    }).start();
  };

  const animStyle = reducedMotion
    ? { opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.85] }) }
    : {
        transform: [
          {
            scaleX: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [1, squash ? 1.025 : 0.97],
            }),
          },
          {
            scaleY: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [1, squash ? 0.945 : 0.97],
            }),
          },
          {
            translateY: anim.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 1.5],
            }),
          },
        ],
      };

  return (
    <Animated.View style={[animStyle, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={accessibilityRole}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
};

/**
 * Counts up/down smoothly ONLY between actual server-confirmed old and new values.
 */
export const AnimatedPointsCounter: React.FC<{
  value: number;
  suffix?: string;
  style?: StyleProp<TextStyle>;
}> = ({ value, suffix = '', style }) => {
  const reducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = value;
    if (startVal === value || reducedMotion) {
      setDisplay(value);
      return;
    }

    const duration = 360;
    const startTime = Date.now();
    const tick = () => {
      const t = Math.min(1, (Date.now() - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(startVal + (value - startVal) * eased));
      if (t < 1) {
        frameRef.current = requestAnimationFrame(tick);
      }
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, [value, reducedMotion]);

  return (
    <Text style={style}>
      {display.toLocaleString()}
      {suffix}
    </Text>
  );
};

const ARC_PARTICLES = [
  { dx: -44, peakY: -36, endY: -12, color: '#FACC15', size: 8 },
  { dx: -22, peakY: -50, endY: -22, color: '#7C3AED', size: 7 },
  { dx: 0, peakY: -56, endY: -26, color: '#F59E0B', size: 9 },
  { dx: 24, peakY: -48, endY: -20, color: '#8B5CF6', size: 7 },
  { dx: 46, peakY: -34, endY: -10, color: '#FACC15', size: 8 },
];

/**
 * Short curved-arc celebration burst for confirmed reward wins.
 */
export const RewardBurst: React.FC<{ active: boolean }> = ({ active }) => {
  const reducedMotion = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active || reducedMotion) {
      progress.setValue(0);
      return;
    }
    progress.setValue(0);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 580,
      easing: MOTION.easeOut,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [active, reducedMotion, progress]);

  if (!active || reducedMotion) return null;

  return (
    <View pointerEvents="none" style={styles.burstWrap}>
      {ARC_PARTICLES.map((p, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.particle,
            {
              width: p.size,
              height: p.size,
              borderRadius: p.size / 2,
              backgroundColor: p.color,
              opacity: progress.interpolate({
                inputRange: [0, 0.2, 0.8, 1],
                outputRange: [0, 1, 0.9, 0],
              }),
              transform: [
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, p.dx],
                  }),
                },
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 0.45, 1],
                    outputRange: [0, p.peakY, p.endY],
                  }),
                },
                {
                  scale: progress.interpolate({
                    inputRange: [0, 0.35, 1],
                    outputRange: [0.4, 1.25, 0.6],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  burstWrap: {
    position: 'absolute',
    top: '45%',
    left: '50%',
    width: 1,
    height: 1,
    zIndex: 30,
  },
  particle: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});
