import React, { useCallback, useState } from 'react';
import { appAlert } from '../../utils/feedback';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Clock, ExternalLink, Flame, Sparkles, UploadCloud } from 'lucide-react-native';
import { Offer } from '@adpayon/shared';
import { getOffersApi } from '../../services/api/offer.api';
import { RootStackParamList } from '../../navigation/types';

export const HomeOffersSection: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);

  // Fallback demo offers matching the video if backend offers are empty
  const defaultOffers: Partial<Offer>[] = [
    {
      id: 'demo-paytm',
      title: 'Paytm App Install + पहला UPI Payment',
      description: 'Paytm install करें और ₹1 का पहला UPI payment करें',
      rewardPoints: 5000,
      completionConditions: { targetUrl: 'https://paytm.com' } as any,
      content: { logoUrl: '' } as any,
    },
    {
      id: 'demo-phonepe',
      title: 'PhonePe पहला Transaction',
      description: 'PhonePe पर पहला UPI transaction करें, ₹30 पाएं',
      rewardPoints: 3000,
      completionConditions: { targetUrl: 'https://phonepe.com' } as any,
      content: { logoUrl: '' } as any,
    },
    {
      id: 'demo-dream11',
      title: 'Dream11 / MPL Install करें',
      description: 'App install करके register करें, ₹20 पाएं',
      rewardPoints: 2000,
      completionConditions: { targetUrl: 'https://dream11.com' } as any,
      content: { logoUrl: '' } as any,
    },
  ];

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getOffersApi()
        .then((r) => {
          if (active && r.success && Array.isArray(r.data) && r.data.length > 0) {
            setOffers(r.data.slice(0, 4));
          } else if (active) {
            setOffers(defaultOffers as Offer[]);
          }
        })
        .catch(() => {
          if (active) setOffers(defaultOffers as Offer[]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [])
  );

  const handleOpenOfferDetails = (offer: Offer) => {
    if (!offer?.id) return;
    navigation.navigate('OfferDetails', {
      offerId: offer.id,
      ...(offer.slug ? { slug: offer.slug } : {}),
    });
  };

  const handleOpenOffer = (offer: Offer) => {
    const url = offer.completionConditions?.targetUrl;
    if (!url || !/^https?:\/\//i.test(url)) {
      handleOpenOfferDetails(offer);
      return;
    }
    Linking.openURL(url).catch(() => {
      appAlert('Link Unavailable', 'Unable to open offer link.');
    });
  };

  const displayOffers = offers.length > 0 ? offers : (defaultOffers as Offer[]);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.sectionTitle}>Top Offers</Text>
          <Text style={styles.sectionSubtitle}>बड़े rewards, आसान steps</Text>
        </View>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => navigation.navigate('MainTabs', { screen: 'Offers' })}
        >
          <Text style={styles.viewAllText}>Offer Wall</Text>
        </TouchableOpacity>
      </View>

      {/* Offers Cards List */}
      <View style={styles.list}>
        {displayOffers.map((offer, idx) => {
          const pts = offer.rewardPoints || 0;
          const initial = offer.title.trim().charAt(0).toUpperCase();

          const badge = idx === 0 ? 'HOT' : idx === 1 ? 'TRENDING' : null;
          const badgeColor = idx === 0 ? '#EF4444' : '#6366F1';
          const badgeBg = idx === 0 ? '#FEE2E2' : '#EEF2FF';

          const daysToReward = idx === 0 ? '3 दिन में' : idx === 1 ? '3 दिन में' : '2 दिन में';

          const logoUri = offer.content?.logoUrl || offer.bannerUrl || offer.images?.[0];

          return (
            <Pressable
              key={offer.id || idx}
              accessibilityRole="button"
              accessibilityLabel={`${offer.title} offer details`}
              onPress={() => handleOpenOfferDetails(offer)}
              style={({ pressed }) => [
                styles.card,
                pressed && { transform: [{ scale: 0.985 }], opacity: 0.95 },
              ]}
            >
              <View style={styles.cardTop}>
                {/* Logo / Initial */}
                {logoUri ? (
                  <Image source={{ uri: logoUri }} style={styles.logoBox} resizeMode="cover" />
                ) : (
                  <View style={[styles.logoBox, { backgroundColor: idx === 0 ? '#0284C7' : idx === 1 ? '#7C3AED' : '#DC2626' }]}>
                    <Text style={styles.logoText}>{initial}</Text>
                  </View>
                )}

                {/* Info */}
                <View style={styles.infoCol}>
                  <View style={styles.metaRow}>
                    <Text style={styles.categoryTag}>App Install</Text>
                    {badge && (
                      <View style={[styles.badgePill, { backgroundColor: badgeBg }]}>
                        {idx === 0 ? (
                          <Flame size={10} color={badgeColor} style={{ marginRight: 2 }} />
                        ) : (
                          <Sparkles size={10} color={badgeColor} style={{ marginRight: 2 }} />
                        )}
                        <Text style={[styles.badgeText, { color: badgeColor }]}>{badge}</Text>
                      </View>
                    )}
                  </View>

                  <Text style={styles.offerTitle} numberOfLines={1}>
                    {offer.title}
                  </Text>
                  <Text style={styles.offerDesc} numberOfLines={1}>
                    {offer.description || 'Install karein aur reward paayein'}
                  </Text>
                </View>
              </View>

              {/* Reward & Duration Row */}
              <View style={styles.rewardRow}>
                <View style={styles.rewardCol}>
                  <Text style={styles.rewardLabel}>REWARD</Text>
                  <Text style={styles.rewardAmount}>{pts.toLocaleString()} Points</Text>
                </View>

                <View style={styles.timeBadge}>
                  <Clock size={13} color="#6366F1" />
                  <Text style={styles.timeText}>Reward {daysToReward}</Text>
                </View>
              </View>

              {/* Action Buttons */}
              <View style={styles.actionButtonsRow}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => handleOpenOffer(offer)}
                  style={styles.openOfferBtn}
                >
                  <Text style={styles.openOfferText}>Offer शुरू करें</Text>
                  <ExternalLink size={13} color="#211A35" />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => handleOpenOfferDetails(offer)}
                  style={styles.uploadProofBtn}
                >
                  <UploadCloud size={14} color="#FFFFFF" />
                  <Text style={styles.uploadProofText}>Upload Proof</Text>
                </TouchableOpacity>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginVertical: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#211A35',
  },
  sectionSubtitle: {
    fontSize: 11.5,
    color: '#716A80',
    marginTop: 2,
    fontWeight: '500',
  },
  viewAllText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#7C3AED',
  },
  list: {
    gap: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTop: {
    flexDirection: 'row',
    gap: 12,
  },
  logoBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
  },
  infoCol: {
    flex: 1,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  categoryTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#716A80',
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  offerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#211A35',
  },
  offerDesc: {
    fontSize: 11,
    color: '#716A80',
    marginTop: 2,
  },
  rewardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8F7FC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginVertical: 12,
  },
  rewardCol: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  rewardLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#716A80',
    letterSpacing: 0.4,
  },
  rewardAmount: {
    fontSize: 18,
    fontWeight: '900',
    color: '#16A34A',
  },
  rewardCoins: {
    fontSize: 11,
    color: '#716A80',
    fontWeight: '600',
  },
  timeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  timeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  openOfferBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#FACC15',
    backgroundColor: '#FEFCE8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  openOfferText: {
    color: '#211A35',
    fontSize: 12.5,
    fontWeight: '800',
  },
  uploadProofBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#7C3AED',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  uploadProofText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
});
