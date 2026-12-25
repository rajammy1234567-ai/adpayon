import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const FLOATING_TAB_BAR_HEIGHT = 64;
export const FLOATING_TAB_BAR_BASE_OFFSET = 12;
export const FLOATING_TAB_BAR_RAISE_OFFSET = 8; // Raised by +8dp per layout specification

/**
 * Calculates dynamic bottom padding for screens inside AppTabs.
 * Since the tab bar is docked below the viewport, only clearance for the
 * slightly raised center Earn button plus visual breathing room is needed.
 */
export function useBottomTabSpacing(extraPadding: number = 16): number {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, 16) + extraPadding + 16;
}

/**
 * Calculates dynamic bottom padding for regular screens with fixed bottom action buttons or insets.
 */
export function useScreenBottomSpacing(extraPadding: number = 24): number {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, 20) + extraPadding;
}
