import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Header } from '../../components/ui/Header';
import { BusinessPromotionSection } from '../../components/business/BusinessPromotionSection';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';

export const BusinessPromotionScreen: React.FC = () => {
  const bottomSpacing = useScreenBottomSpacing(56);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  return (
    <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.container}>
      <Header title="Business Promotion" subtitle="Promote your brand via ADPAYON Advertiser Network" />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpacing }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              setRefreshKey((k) => k + 1);
            }}
            tintColor="#7C3AED"
          />
        }
      >
        <BusinessPromotionSection
          key={refreshKey}
          mode="ALL"
          onLoaded={() => setRefreshing(false)}
        />
        <AdaptiveBannerAd screenName="BusinessPromotion" placement="businessPromotionBanner" />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  scroll: { padding: 16, gap: 14 },
});
