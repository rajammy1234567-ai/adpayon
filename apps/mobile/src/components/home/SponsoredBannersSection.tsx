import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { SponsoredBannerItem } from '@adpayon/shared';
import { getSponsoredBannersApi } from '../../services/api/features.api';
import { openBannerDestination } from '../../utils/bannerNavigation';
import { THEME } from '../../constants/theme';
import { BannerCarousel } from './BannerCarousel';

export const SponsoredBannersSection: React.FC = () => {
  const navigation = useNavigation<any>();
  const [banners, setBanners] = useState<SponsoredBannerItem[]>([]);

  useFocusEffect(
    useCallback(() => {
      let mounted = true;
      getSponsoredBannersApi('HOME_SPONSORED')
        .then((data) => {
          if (mounted) setBanners(data || []);
        })
        .catch(() => {
          if (mounted) setBanners([]);
        });
      return () => {
        mounted = false;
      };
    }, [])
  );

  if (!banners || banners.length === 0) {
    return null;
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Sponsored Partners</Text>
      </View>

      <BannerCarousel
        banners={banners}
        isSponsored
        onPressBanner={(banner) => openBannerDestination(navigation, banner)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  section: { marginTop: 18 },
  sectionHeader: { paddingHorizontal: 16, marginBottom: 10 },
  sectionTitle: { fontSize: 16, fontWeight: '900', color: THEME.colors.textPrimary },
});
