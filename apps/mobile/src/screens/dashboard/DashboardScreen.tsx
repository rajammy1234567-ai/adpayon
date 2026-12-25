
import React, { useCallback, useEffect, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { HomeTopHeader } from '../../components/home/HomeTopHeader';
import { PromotionalCarousel } from '../../components/home/PromotionalCarousel';
import { HomeDailyAttendanceCard } from '../../components/home/HomeDailyAttendanceCard';
import { PurpleBalanceCard } from '../../components/home/PurpleBalanceCard';
import { FinancialTipBanner } from '../../components/home/FinancialTipBanner';
import { EarnActivityGrid } from '../../components/home/EarnActivityGrid';
import { SponsoredBannersSection } from '../../components/home/SponsoredBannersSection';
import { HomeRecentCoursesSection } from '../../components/home/HomeRecentCoursesSection';
import { HomeOffersSection } from '../../components/home/HomeOffersSection';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';

export const DashboardScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { fetchSummary } = useWalletStore();
  const bottomSpacing = useBottomTabSpacing() + 30;
  const [refreshing, setRefreshing] = useState(false);
  const [attendanceRefreshSignal, setAttendanceRefreshSignal] = useState(0);

  useEffect(() => {
    fetchSummary().catch(() => {});
  }, [fetchSummary]);

  useFocusEffect(
    useCallback(() => {
      fetchSummary().catch(() => {});
      setAttendanceRefreshSignal((n) => n + 1);
    }, [fetchSummary])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    setAttendanceRefreshSignal((n) => n + 1);
    try {
      await fetchSummary();
    } catch { }
    setTimeout(() => {
      setRefreshing(false);
    }, 600);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Subtle violet & gold ambient orbs for frosted glass depth */}
      <View pointerEvents="none" style={styles.ambientTopOrb} />
      <View pointerEvents="none" style={styles.ambientGoldOrb} />
      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpacing }]}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#7C3AED"
          />
        }
      >
        {/* 1. COMPACT HEADER */}
        <HomeTopHeader />

        {/* 2. PROMOTIONAL CAROUSEL */}
        <PromotionalCarousel />

        {/* 3. SEVEN-DAY DAILY ATTENDANCE CARD */}
        <HomeDailyAttendanceCard refreshSignal={attendanceRefreshSignal} />

        {/* 4. PURPLE TOTAL BALANCE CARD */}
        <PurpleBalanceCard />

        {/* 5. FINANCIAL TIP / NEWS STRIP */}
        <FinancialTipBanner />

        {/* 6. EARN ACTIVITY GRID (4 columns, 9 cards) */}
        <EarnActivityGrid />

        {/* 7. SPONSORED BANNER CAROUSEL */}
        <SponsoredBannersSection />

        {/* 7a. RECENT ACADEMY COURSES */}
        <HomeRecentCoursesSection />

        {/* 7b. ADMOB ADAPTIVE BANNER (OFF by default; safe preview in Expo Go) */}
        <AdaptiveBannerAd screenName="Dashboard" placement="homeBanner" />

        {/* 8. TOP OFFERS SECTION */}
        <HomeOffersSection />

        {/* 8b. OPTIONAL NATIVE FEED AD FURTHER DOWN */}
        <NativeFeedAd screenName="Dashboard" placement="homeNative" />

        {/* 9. FOOTER LINKS & VERSION */}
        <View style={styles.footerContainer}>
          <View style={styles.footerLinksRow}>
            <TouchableOpacity onPress={() => navigation.navigate('AboutUs')}>
              <Text style={styles.footerLink}>About</Text>
            </TouchableOpacity>
            <Text style={styles.footerDot}>•</Text>
            <TouchableOpacity onPress={() => navigation.navigate('ContactUs')}>
              <Text style={styles.footerLink}>Contact</Text>
            </TouchableOpacity>
            <Text style={styles.footerDot}>•</Text>
            <TouchableOpacity onPress={() => navigation.navigate('PrivacyPolicy')}>
              <Text style={styles.footerLink}>Privacy</Text>
            </TouchableOpacity>
            <Text style={styles.footerDot}>•</Text>
            <TouchableOpacity onPress={() => navigation.navigate('TermsConditions')}>
              <Text style={styles.footerLink}>Terms</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.footerCopyright}>
            Adpayon • Earn like a champion • v1.0
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F7FC',
  },
  ambientTopOrb: {
    position: 'absolute',
    top: -40,
    left: -50,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
  },
  ambientGoldOrb: {
    position: 'absolute',
    top: 120,
    right: -60,
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: 'rgba(250, 204, 21, 0.11)',
  },
  scroll: {
    flexGrow: 1,
  },
  footerContainer: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
    marginTop: 10,
  },
  footerLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  footerLink: {
    fontSize: 12,
    color: '#716A80',
    fontWeight: '600',
  },
  footerDot: {
    color: '#CBD5E1',
    fontSize: 12,
  },
  footerCopyright: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '500',
  },
});
