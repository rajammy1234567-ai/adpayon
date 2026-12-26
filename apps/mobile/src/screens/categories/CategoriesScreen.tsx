import React, { useState, useEffect, useCallback } from 'react';
import { appAlert } from '../../utils/feedback';
import {
  Dimensions,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Linking,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  Gift,
  ExternalLink,
  UploadCloud,
  Clock,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react-native';
import { Category, Offer, SponsoredBannerItem } from '@adpayon/shared';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { getCategoriesApi } from '../../services/api/category.api';
import { getOffersApi, startOffer18ClickApi } from '../../services/api/offer.api';
import { getSponsoredBannersApi, resolveBannerMediaUrl } from '../../services/api/features.api';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';
import { openBannerDestination } from '../../utils/bannerNavigation';
import { PhotoBannerCard } from '../../components/home/PhotoBannerCard';
import { RootStackParamList, MainTabParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

export const CategoriesScreen: React.FC = () => {
  const navigation = useNavigation<NavigationProp>();
  const route = useRoute<RouteProp<MainTabParamList, 'Offers'>>();
  const bottomSpacing = useBottomTabSpacing() + 30;
  const { availablePoints } = useWalletStore();

  const [categories, setCategories] = useState<Category[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [banners, setBanners] = useState<SponsoredBannerItem[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [clickingOfferId, setClickingOfferId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [catRes, offersRes] = await Promise.all([
        getCategoriesApi(),
        getOffersApi(),
      ]);
      if (catRes.success && Array.isArray(catRes.data)) setCategories(catRes.data);
      if (offersRes.success && Array.isArray(offersRes.data)) {
        setOffers(offersRes.data);
      } else {
        setOffers([]);
      }
      setBanners([]);
    } catch (err: any) {
      setError(err.message || 'Unable to load offers from server.');
      setOffers([]);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (route.params?.categoryId) {
      setSelectedCategoryId(route.params.categoryId);
    }
  }, [route.params?.categoryId]);

  const filteredOffers = selectedCategoryId === 'ALL'
    ? offers
    : offers.filter((o) => o.categoryId === selectedCategoryId || o.categorySlug === selectedCategoryId);

  const handleOpenOfferLink = async (offer: Offer) => {
    if (offer.verificationMode === 'OFFER18_TRACKED') {
      try {
        setClickingOfferId(offer.id);
        const res = await startOffer18ClickApi(offer.id);
        if (res.success && res.data?.trackingUrl) {
          await Linking.openURL(res.data.trackingUrl);
        } else {
          appAlert('Tracking Error', 'Unable to generate Offer18 tracking URL.');
        }
      } catch (err: any) {
        appAlert('Offer18 Tracking', err.message || 'Could not launch Offer18 link.');
      } finally {
        setClickingOfferId(null);
      }
      return;
    }

    const url = offer.completionConditions?.targetUrl;
    if (!url || !/^https?:\/\//i.test(url)) {
      navigation.navigate('OfferDetails', { offerId: offer.id });
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      appAlert('Notice', 'Cannot open link directly.');
    }
  };

  const topBanner = banners[0];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Offers & Tasks</Text>
          <Text style={styles.headerSubtitle}>Verified brands • बड़े rewards कमाएं</Text>
        </View>

        <View style={styles.coinChip}>
          <View style={styles.coinIconBadge}>
            <Text style={styles.coinIconText}>A</Text>
          </View>
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} tintColor="#7C3AED" />
        }
      >
        {/* Dynamic Offers Photo Banner */}
        {topBanner && (
          <View style={{ marginHorizontal: 16, marginTop: 12 }}>
            <PhotoBannerCard
              banner={topBanner}
              width={Dimensions.get('window').width - 32}
              aspectRatio={2}
              onPress={() => openBannerDestination(navigation, topBanner)}
            />
          </View>
        )}

        {/* Purple Promotional Card */}
        <View style={styles.purpleBanner}>
          <View style={styles.purpleBannerContent}>
            <Text style={styles.purpleBannerTitle}>Offers से बड़े Rewards कमाएं</Text>
            <Text style={styles.purpleBannerDesc}>
              Verified brands · Points कमाएं
            </Text>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => loadData()}
            style={styles.myOffersButton}
          >
            <Text style={styles.myOffersButtonText}>↻ Refresh</Text>
          </TouchableOpacity>
        </View>

        {/* Dynamic Category Filter Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setSelectedCategoryId('ALL')}
            style={[styles.filterPill, selectedCategoryId === 'ALL' && styles.filterPillActive]}
          >
            <Text style={[styles.filterPillText, selectedCategoryId === 'ALL' && styles.filterPillTextActive]}>
              All
            </Text>
          </TouchableOpacity>
          {categories.map((cat) => {
            const isSelected = selectedCategoryId === cat.id || selectedCategoryId === cat.slug;
            return (
              <TouchableOpacity
                key={cat.id}
                activeOpacity={0.8}
                onPress={() => setSelectedCategoryId(cat.id)}
                style={[styles.filterPill, isSelected && styles.filterPillActive]}
              >
                <Text style={[styles.filterPillText, isSelected && styles.filterPillTextActive]}>
                  {cat.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Offers List */}
        <View style={styles.offersContainer}>
          {isLoading ? (
            <ActivityIndicator size="small" color="#7C3AED" style={{ marginVertical: 30 }} />
          ) : error ? (
            <View style={styles.emptyBox}>
              <AlertCircle size={24} color="#EF4444" />
              <Text style={styles.emptyTitle}>Offers load नहीं हो सके</Text>
              <Text style={styles.emptyDesc}>{error}</Text>
            </View>
          ) : filteredOffers.length === 0 ? (
            <View style={styles.emptyBox}>
              <Gift size={28} color="#94A3B8" />
              <Text style={styles.emptyTitle}>कोई Published Offer उपलब्ध नहीं है</Text>
              <Text style={styles.emptyDesc}>Admin द्वारा publish किए गए offers यहाँ दिखेंगे।</Text>
            </View>
          ) : (
            filteredOffers.map((item) => {
              const pts = item.rewardPoints || 0;
              const isOffer18 = item.verificationMode === 'OFFER18_TRACKED';
              const logoUri = resolveBannerMediaUrl(item.content?.logoUrl || item.bannerUrl || item.images?.[0]);

              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.9}
                  onPress={() => navigation.navigate('OfferDetails', { offerId: item.id })}
                  style={styles.offerCard}
                >
                  <View style={styles.cardTopRow}>
                    {logoUri ? (
                      <Image source={{ uri: logoUri }} style={styles.offerLogo} />
                    ) : (
                      <View style={[styles.offerLogo, { alignItems: 'center', justifyContent: 'center' }]}>
                        <Gift size={20} color="#7C3AED" />
                      </View>
                    )}
                    <View style={styles.offerHeaderInfo}>
                      <View style={styles.titleBadgeRow}>
                        <Text style={styles.offerTitle} numberOfLines={2}>
                          {item.title}
                        </Text>
                        <View style={[styles.modeTag, isOffer18 ? styles.modeTagO18 : styles.modeTagManual]}>
                          <Text style={[styles.modeTagText, isOffer18 ? styles.modeTagTextO18 : styles.modeTagTextManual]}>
                            {isOffer18 ? 'AUTO TRACKED' : 'MANUAL PROOF'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.offerShortDesc} numberOfLines={2}>
                        {item.description}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.rewardStrip}>
                    <View style={styles.rewardCol}>
                      <Text style={styles.rewardAmountText}>{pts.toLocaleString()} Points</Text>
                    </View>
                    <View style={styles.timeBadge}>
                      <Clock size={12} color="#716A80" />
                      <Text style={styles.timeText}>
                        {isOffer18 ? 'S2S Auto Verify' : 'Admin Review'}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.actionsRow}>
                    <TouchableOpacity
                      activeOpacity={0.85}
                      disabled={clickingOfferId === item.id}
                      onPress={() => handleOpenOfferLink(item)}
                      style={styles.startOfferBtn}
                    >
                      <Text style={styles.startOfferBtnText}>
                        {clickingOfferId === item.id ? 'Opening...' : 'Offer शुरू करें'}
                      </Text>
                      <ExternalLink size={14} color="#7C3AED" />
                    </TouchableOpacity>

                    <TouchableOpacity
                      activeOpacity={0.88}
                      onPress={() => navigation.navigate('OfferDetails', { offerId: item.id })}
                      style={styles.uploadProofBtn}
                    >
                      {isOffer18 ? (
                        <>
                          <ShieldCheck size={14} color="#FFFFFF" />
                          <Text style={styles.uploadProofBtnText}>Details & Status</Text>
                        </>
                      ) : (
                        <>
                          <UploadCloud size={14} color="#FFFFFF" />
                          <Text style={styles.uploadProofBtnText}>Upload Proof</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
          <NativeFeedAd screenName="Categories" placement="shoppingCategoriesNative" />
          <NativeFeedAd screenName="Categories" placement="offersListingNative" />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerTitle: { fontSize: 18, fontWeight: '900', color: '#211A35' },
  headerSubtitle: { fontSize: 11.5, color: '#716A80', fontWeight: '500', marginTop: 1 },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEFCE8',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 8,
    gap: 6,
  },
  coinIconBadge: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FACC15', alignItems: 'center', justifyContent: 'center' },
  coinIconText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  coinAmount: { fontSize: 14, fontWeight: '800', color: '#211A35' },
  scrollContent: { padding: 16, gap: 14 },
  sponsoredCard: { backgroundColor: '#F3E8FF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#DDD6FE' },
  sponsoredTag: { backgroundColor: '#7C3AED', alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, marginBottom: 6 },
  sponsoredTagText: { color: '#FFFFFF', fontSize: 8.5, fontWeight: '900', letterSpacing: 0.5 },
  sponsoredTitle: { fontSize: 15, fontWeight: '800', color: '#1E1B4B' },
  sponsoredSubtitle: { fontSize: 11.5, color: '#6B21A8', marginTop: 2 },
  purpleBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#7C3AED', borderRadius: 16, padding: 14 },
  purpleBannerContent: { flex: 1 },
  purpleBannerTitle: { fontSize: 15, fontWeight: '900', color: '#FFFFFF' },
  purpleBannerDesc: { fontSize: 11, color: '#E9D5FF', marginTop: 2 },
  myOffersButton: { backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, marginLeft: 10 },
  myOffersButtonText: { fontSize: 12, fontWeight: '800', color: '#7C3AED' },
  filterRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  filterPill: { backgroundColor: '#FFFFFF', paddingVertical: 7, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: '#ECE8F3' },
  filterPillActive: { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
  filterPillText: { fontSize: 12.5, fontWeight: '600', color: '#716A80' },
  filterPillTextActive: { color: '#FFFFFF', fontWeight: '800' },
  offersContainer: { gap: 12 },
  emptyBox: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 28, alignItems: 'center', borderWidth: 1, borderColor: '#ECE8F3', gap: 6 },
  emptyTitle: { fontSize: 14, fontWeight: '800', color: '#211A35' },
  emptyDesc: { fontSize: 12, color: '#716A80', textAlign: 'center' },
  offerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
    gap: 12,
  },
  cardTopRow: { flexDirection: 'row', gap: 12 },
  offerLogo: { width: 46, height: 46, borderRadius: 12, backgroundColor: '#F1F5F9' },
  offerHeaderInfo: { flex: 1 },
  titleBadgeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  offerTitle: { flex: 1, fontSize: 14.5, fontWeight: '800', color: '#211A35' },
  modeTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  modeTagO18: { backgroundColor: '#E0E7FF' },
  modeTagManual: { backgroundColor: '#FEF3C7' },
  modeTagText: { fontSize: 8.5, fontWeight: '900' },
  modeTagTextO18: { color: '#4338CA' },
  modeTagTextManual: { color: '#211A35' },
  offerShortDesc: { fontSize: 11.5, color: '#716A80', marginTop: 3, lineHeight: 16 },
  rewardStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F8F7FC', borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12 },
  rewardCol: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  rewardAmountText: { fontSize: 16, fontWeight: '900', color: '#059669' },
  rewardPointsText: { fontSize: 12, fontWeight: '700', color: '#10B981' },
  timeBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  timeText: { fontSize: 11, color: '#716A80', fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: 10 },
  startOfferBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingVertical: 10,
    borderRadius: 12,
  },
  startOfferBtnText: { color: '#7C3AED', fontSize: 12.5, fontWeight: '800' },
  uploadProofBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#7C3AED',
    paddingVertical: 10,
    borderRadius: 12,
  },
  uploadProofBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
});
