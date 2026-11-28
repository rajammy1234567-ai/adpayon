import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Respects OS "Reduce Transparency" accessibility preference where supported
 * (iOS / Android AccessibilityInfo), falling back to false on unsupported platforms.
 */
export function useReduceTransparency(): boolean {
  const [reduceTransparency, setReduceTransparency] = useState(false);

  useEffect(() => {
    let mounted = true;
    const api = AccessibilityInfo as typeof AccessibilityInfo & {
      isReduceTransparencyEnabled?: () => Promise<boolean>;
    };

    if (Platform.OS !== 'web' && typeof api.isReduceTransparencyEnabled === 'function') {
      api
        .isReduceTransparencyEnabled()
        .then((enabled) => {
          if (mounted) setReduceTransparency(Boolean(enabled));
        })
        .catch(() => {});
    }

    const sub = (AccessibilityInfo as any).addEventListener?.(
      'reduceTransparencyChanged',
      (enabled: boolean) => {
        if (mounted) setReduceTransparency(Boolean(enabled));
      }
    );

    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  return reduceTransparency;
}
