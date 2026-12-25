import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SponsoredBannerItem } from '@adpayon/shared';
import { RootStackParamList } from '../../navigation/types';
import { getSponsoredBannersApi } from '../../services/api/features.api';
import { openBannerDestination } from '../../utils/bannerNavigation';
import { BannerCarousel } from './BannerCarousel';

export const PromotionalCarousel: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [heroBanners, setHeroBanners] = useState<SponsoredBannerItem[]>([]);
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      getSponsoredBannersApi('HOME_CAROUSEL')
        .then((list) => {
          if (mounted) setHeroBanners(list || []);
        })
        .catch(() => {
          if (mounted) setHeroBanners([]);
        })
        .finally(() => {
          if (mounted) setLoaded(true);
        });
      return () => {
        mounted = false;
      };
    }, [])
  );

  if (!loaded || heroBanners.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <BannerCarousel
        banners={heroBanners}
        isSponsored={false}
        onPressBanner={(banner) => openBannerDestination(navigation, banner)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 10,
  },
});
