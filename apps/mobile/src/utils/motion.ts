import { Easing } from 'react-native';

/**
 * Shared ADPAYON Motion Presets
 * - Tap response: 80–120ms
 * - Small transitions: 160–240ms
 * - Dialog / card transitions: 220–320ms
 */
export const MOTION = {
  tapMs: 90,
  smallMs: 200,
  dialogMs: 260,
  windupMs: 130,
  easeOut: Easing.out(Easing.cubic),
  easeInOut: Easing.inOut(Easing.cubic),
  springSnappy: {
    friction: 7,
    tension: 190,
    useNativeDriver: true,
  },
  springSettle: {
    friction: 6,
    tension: 140,
    useNativeDriver: true,
  },
} as const;
