import React, { useState } from 'react';
import { AdPlacementKey } from '../../services/ads/AdConfigurationService';
import { AdSlot } from './AdSlot';
import { AdPreviewPlaceholder } from './AdPreviewPlaceholder';

interface NativeFeedAdProps {
  screenName: string;
  placement: AdPlacementKey;
}

export const NativeFeedAd: React.FC<NativeFeedAdProps> = ({
  screenName,
  placement,
}) => {
  const [hasFailed, setHasFailed] = useState(false);

  return (
    <AdSlot
      screenName={screenName}
      placement={placement}
      format="native"
      hasFailed={hasFailed}
    >
      {(mode) => {
        if (mode === 'mock') {
          return <AdPreviewPlaceholder variant="native" placement={placement} />;
        }
        if (!hasFailed) setHasFailed(true);
        return null;
      }}
    </AdSlot>
  );
};
