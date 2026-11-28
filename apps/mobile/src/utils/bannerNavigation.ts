import { Linking } from 'react-native';
import { SponsoredBannerItem } from '@adpayon/shared';
import { trackBannerClickApi } from '../services/api/features.api';

export function openBannerDestination(navigation: any, banner: SponsoredBannerItem) {
  const destType =
    banner.destinationType ||
    (banner.destinationUrl?.startsWith('https://') ? 'EXTERNAL_URL' : 'NONE');

  if (destType === 'NONE') {
    return;
  }

  if (banner.id && !banner.id.startsWith('default-')) {
    trackBannerClickApi(banner.id).catch(() => {});
  }

  switch (destType) {
    case 'OFFER':
      if (banner.targetOfferId) {
        navigation.navigate('OfferDetails', { offerId: banner.targetOfferId });
        return;
      }
      break;
    case 'INTERNAL_SCREEN':
      if (banner.targetScreen) {
        if (['Offers', 'Earn', 'Team', 'Wallet', 'Dashboard'].includes(banner.targetScreen)) {
          navigation.navigate('MainTabs', { screen: banner.targetScreen });
        } else {
          navigation.navigate(banner.targetScreen);
        }
        return;
      }
      break;
    case 'EXTERNAL_URL':
      if (banner.destinationUrl && banner.destinationUrl.startsWith('https://')) {
        Linking.openURL(banner.destinationUrl).catch(() => {});
        return;
      }
      break;
    case 'CAMPAIGN_DETAIL':
      navigation.navigate('CampaignDetail', { bannerId: banner.id, initialBanner: banner });
      return;
    case 'CATEGORY':
    default:
      break;
  }

  const targetCategory =
    banner.targetCategory && banner.targetCategory !== 'ALL' ? banner.targetCategory : undefined;
  navigation.navigate('MainTabs', {
    screen: 'Offers',
    params: targetCategory ? { categoryId: targetCategory } : undefined,
  });
}
