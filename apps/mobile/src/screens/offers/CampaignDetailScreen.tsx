import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft, ExternalLink, ImageOff, ShieldCheck } from 'lucide-react-native';
import { SponsoredBannerItem } from '@adpayon/shared';
import { RootStackParamList } from '../../navigation/types';
import { getBannerDetailApi } from '../../services/api/features.api';
import { THEME } from '../../constants/theme';
import { useWalletStore } from '../../store/walletStore';
import { PointsCoin } from '../../components/ui/PointsCoin';

export const CampaignDetailScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'CampaignDetail'>>();
  const { bannerId, initialBanner } = route.params;
  const { availablePoints } = useWalletStore();

  const [banner, setBanner] = useState<SponsoredBannerItem | null>(initialBanner || null);
  const [loading, setLoading] = useState(!initialBanner);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    getBannerDetailApi(bannerId)
      .then((fresh) => {
        if (mounted) {
          setBanner(fresh);
          setError(null);
        }
      })
      .catch((err: any) => {
        if (mounted && !initialBanner) {
          setError(err?.message || 'Campaign is no longer active.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [bannerId, initialBanner]);

  const photoUri = banner?.detailPhotoUrl || banner?.imageUrl || '';
  const company = banner?.companyName || banner?.sponsorName || 'Partner';

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity activeOpacity={0.75} onPress={() => navigation.goBack()} style={styles.backBtn}>
            <ArrowLeft size={20} color={THEME.colors.textPrimary} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {banner?.campaignName || banner?.title || 'Campaign Details'}
            </Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              Sponsored · {company}
            </Text>
          </View>
        </View>
        <View style={styles.pointsChip}>
          <PointsCoin size={20} />
          <Text style={styles.pointsText}>{availablePoints.toLocaleString()}</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={THEME.colors.primary} />
        </View>
      ) : error || !banner ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorText}>{error || 'Campaign unavailable'}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {photoUri ? (
            <View style={styles.heroWrap}>
              <Image source={{ uri: photoUri }} style={styles.heroImage} resizeMode="cover" />
            </View>
          ) : null}

          <View style={styles.card}>
            <View style={styles.brandRow}>
              {banner.logoUrl ? (
                <Image source={{ uri: banner.logoUrl }} style={styles.logo} resizeMode="contain" />
              ) : null}
              <View style={{ flex: 1 }}>
                <Text style={styles.sponsoredLabel}>Sponsored · {company}</Text>
                <Text style={styles.title}>{banner.headline || banner.campaignName || banner.title}</Text>
              </View>
            </View>

            {banner.isVerifiedPartner && (
              <View style={styles.verifiedBadge}>
                <ShieldCheck size={14} color={THEME.colors.primary} />
                <Text style={styles.verifiedText}>Verified Partner</Text>
              </View>
            )}

            <Text style={styles.description}>
              {banner.detailDescription || banner.description || 'Explore this partner campaign.'}
            </Text>

            {banner.destinationUrl && banner.destinationUrl.startsWith('https://') ? (
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => Linking.openURL(banner.destinationUrl!).catch(() => {})}
                style={styles.ctaBtn}
              >
                <Text style={styles.ctaBtnText}>
                  {banner.detailCtaText || banner.ctaText || 'Learn More'}
                </Text>
                <ExternalLink size={16} color="#FFFFFF" />
              </TouchableOpacity>
            ) : null}
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: THEME.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.borderSubtle,
    gap: 10,
  },
  headerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: THEME.colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 17, fontWeight: '900', color: THEME.colors.textPrimary },
  headerSub: { fontSize: 11.5, color: THEME.colors.textMuted, fontWeight: '600', marginTop: 1 },
  pointsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.colors.goldSubtle,
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 8,
    gap: 6,
  },
  pointsBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: THEME.colors.goldLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointsBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  pointsText: { fontSize: 14, fontWeight: '800', color: THEME.colors.goldDark },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  errorText: { fontSize: 14, fontWeight: '700', color: THEME.colors.danger, textAlign: 'center' },
  scrollContent: { padding: 16, gap: 16, paddingBottom: 32 },
  heroWrap: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#ECE8F3',
    aspectRatio: 2,
    width: '100%',
    ...THEME.shadows.card,
  },
  heroImage: { width: '100%', height: '100%' },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    gap: 12,
    ...THEME.shadows.card,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 44, height: 44, borderRadius: 10, backgroundColor: THEME.colors.surfaceSubtle },
  sponsoredLabel: { fontSize: 12, fontWeight: '800', color: THEME.colors.goldDark },
  title: { fontSize: 20, fontWeight: '900', color: THEME.colors.textPrimary, marginTop: 2 },
  verifiedBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.colors.primarySubtle,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  verifiedText: { fontSize: 11.5, fontWeight: '800', color: THEME.colors.primary },
  description: { fontSize: 14, color: THEME.colors.textSecondary, lineHeight: 21 },
  ctaBtn: {
    marginTop: 6,
    height: 48,
    borderRadius: 14,
    backgroundColor: THEME.colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
