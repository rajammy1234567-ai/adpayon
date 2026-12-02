import React, { useEffect, useState } from 'react';
import { AdPlacementKey } from '../../services/ads/AdConfigurationService';
import { useAds } from './AdProvider';
import { AdSlot } from './AdSlot';
import { AdPreviewPlaceholder } from './AdPreviewPlaceholder';

interface AdaptiveBannerAdProps {
  screenName: string;
  placement: AdPlacementKey;
  activeTimerBlocking?: boolean;
}

export const AdaptiveBannerAd: React.FC<AdaptiveBannerAdProps> = ({
  screenName,
  placement,
  activeTimerBlocking = false,
}) => {
  const { frequency } = useAds();
  const [slotClaimed, setSlotClaimed] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  useEffect(() => {
    const claimed = frequency.claimBannerSlot(placement);
    setSlotClaimed(claimed);
    return () => {
      if (claimed) {
        frequency.releaseBannerSlot(placement);
      }
    };
  }, [frequency, placement]);

  if (!slotClaimed) return null;

  return (
    <AdSlot
      screenName={screenName}
      placement={placement}
      format="banner"
      activeTimerBlocking={activeTimerBlocking}
      hasFailed={hasFailed}
    >
      {(mode) => {
        if (mode === 'mock') {
          return <AdPreviewPlaceholder variant="banner" placement={placement} />;
        }
        // Native adaptive banner component will mount here when dev-client native SDK is linked
        if (!hasFailed) setHasFailed(true);
        return null;
      }}
    </AdSlot>
  );
};
