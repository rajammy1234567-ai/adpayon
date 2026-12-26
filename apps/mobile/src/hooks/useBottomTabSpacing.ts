import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const FLOATING_TAB_BAR_HEIGHT = 64;
export const FLOATING_TAB_BAR_BASE_OFFSET = 12;
export const FLOATING_TAB_BAR_RAISE_OFFSET = 8; // Raised by +8dp per layout specification

/**
 * Calculates dynamic bottom padding for screens inside AppTabs.
 * Ensures clearance above the docked bar, raised center button, and Android system nav bar.
 */
export function useBottomTabSpacing(extraPadding: number = 16): number {
  const insets = useSafeAreaInsets();
  const minInset = Platform.OS === 'android' ? 28 : 16;
  return Math.max(insets.bottom, minInset) + extraPadding + 28;
}

/**
 * Calculates dynamic bottom padding for standalone stack screens and scrollable modals.
 */
export function useScreenBottomSpacing(extraPadding: number = 24): number {
  const insets = useSafeAreaInsets();
  const minInset = Platform.OS === 'android' ? 32 : 20;
  return Math.max(insets.bottom, minInset) + extraPadding;
}
