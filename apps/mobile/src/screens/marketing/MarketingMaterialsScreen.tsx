import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Download, FileText, Image as ImageIcon, Share2, Video } from 'lucide-react-native';
import { Header } from '../../components/ui/Header';
import { ReferralQrSvg } from '../../components/common/ReferralQrSvg';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';
import {
  listMarketingMaterialsApi,
  resolveMobileMediaUrl,
  trackMarketingMaterialApi,
} from '../../services/api/newFeatures.api';
import { appAlert } from '../../utils/feedback';

export const MarketingMaterialsScreen: React.FC = () => {
  const bottomSpacing = useScreenBottomSpacing(56);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [category, setCategory] = useState('ALL');
  const [referralCode, setReferralCode] = useState('');
  const [referralLink, setReferralLink] = useState('');
  const [materials, setMaterials] = useState<any[]>([]);

  const loadData = async (cat = category) => {
    try {
      const data = await listMarketingMaterialsApi(cat);
      setReferralCode(data?.referralCode || '');
      setReferralLink(data?.referralLink || '');
      setMaterials(data?.materials || []);
    } catch (err: any) {
      appAlert('Marketing Materials', err?.message || 'Unable to load marketing kit.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadData(category);
    }, [category])
  );

  const handleDownload = async (m: any) => {
    if (!m.fileUrl) {
      appAlert('Template Only', 'Use Share Caption below to copy or share this promotional template.');
      return;
    }
    try {
      await trackMarketingMaterialApi(m.id, 'DOWNLOAD').catch(() => {});
      await Linking.openURL(resolveMobileMediaUrl(m.fileUrl));
      loadData(category);
    } catch {
      appAlert('Error', 'Unable to open downloadable asset.');
    }
  };

  const handleShare = async (m: any) => {
    try {
      const msg = m.personalizedCaption || `Join ADPAYON using code ${referralCode}: ${referralLink}`;
      await Share.share({
        message: m.fileUrl ? `${msg}\n\nAsset: ${resolveMobileMediaUrl(m.fileUrl)}` : msg,
      });
      await trackMarketingMaterialApi(m.id, 'SHARE').catch(() => {});
      loadData(category);
    } catch {
      // user cancelled share sheet
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header title="Marketing Materials" subtitle="Posters, videos, PDFs & Referral QR kit" />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpacing }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData(category);
            }}
            tintColor="#7C3AED"
          />
        }
      >
        {referralLink ? (
          <View style={styles.qrCard}>
            <ReferralQrSvg value={referralLink} size={132} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.qrTitle}>Your Referral QR & Code</Text>
              <Text style={styles.qrCode}>{referralCode}</Text>
              <Text style={styles.qrLink} numberOfLines={2}>
                {referralLink}
              </Text>
              <TouchableOpacity
                style={styles.qrShareBtn}
                onPress={() =>
                  Share.share({
                    message: `Join me on ADPAYON with referral code ${referralCode}! ${referralLink}`,
                  })
                }
              >
                <Share2 size={14} color="#211A35" />
                <Text style={styles.qrShareText}>Share Referral Link</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {['ALL', 'POSTER', 'VIDEO', 'PDF', 'CAPTION_TEMPLATE'].map((c) => (
            <TouchableOpacity
              key={c}
              style={[styles.filterChip, category === c && styles.filterChipActive]}
              onPress={() => setCategory(c)}
            >
              <Text style={[styles.filterText, category === c && styles.filterTextActive]}>
                {c.replace('_', ' ')}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {loading ? (
          <ActivityIndicator size="large" color="#7C3AED" style={{ marginVertical: 24 }} />
        ) : materials.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No published marketing assets in this category yet.</Text>
          </View>
        ) : (
          materials.map((m) => (
            <View key={m.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <View style={styles.catChip}>
                  {m.category === 'VIDEO' ? (
                    <Video size={13} color="#7C3AED" />
                  ) : m.category === 'PDF' ? (
                    <FileText size={13} color="#7C3AED" />
                  ) : (
                    <ImageIcon size={13} color="#7C3AED" />
                  )}
                  <Text style={styles.catText}>{m.category}</Text>
                </View>
                <Text style={styles.statsTxt}>
                  {m.downloadCount} downloads • {m.shareCount} shares
                </Text>
              </View>
              <Text style={styles.title}>{m.title}</Text>
              {m.description ? <Text style={styles.desc}>{m.description}</Text> : null}
              <View style={styles.captionBox}>
                <Text style={styles.captionText}>{m.personalizedCaption}</Text>
              </View>
              <View style={styles.actions}>
                {m.fileUrl ? (
                  <TouchableOpacity style={styles.dlBtn} onPress={() => handleDownload(m)}>
                    <Download size={14} color="#7C3AED" />
                    <Text style={styles.dlText}>Download / View</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity style={styles.shareBtn} onPress={() => handleShare(m)}>
                  <Share2 size={14} color="#FFFFFF" />
                  <Text style={styles.shareText}>Share with Referral</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
        <NativeFeedAd screenName="MarketingMaterials" placement="marketingMaterialsNative" />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  scroll: { padding: 16, gap: 14 },
  qrCard: {
    backgroundColor: '#5B21B6',
    borderRadius: 20,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  qrTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  qrCode: { color: '#FACC15', fontSize: 20, fontWeight: '900', letterSpacing: 1 },
  qrLink: { color: '#DDD6FE', fontSize: 11 },
  qrShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FACC15',
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    marginTop: 4,
  },
  qrShareText: { color: '#211A35', fontWeight: '800', fontSize: 12 },
  filterRow: { gap: 8 },
  filterChip: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  filterChipActive: { backgroundColor: '#7C3AED', borderColor: '#7C3AED' },
  filterText: { color: '#475569', fontSize: 12, fontWeight: '700' },
  filterTextActive: { color: '#FFFFFF' },
  emptyCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 24, alignItems: 'center' },
  emptyText: { color: '#64748B', fontSize: 13 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 15,
    gap: 8,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#F3E8FF', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  catText: { color: '#7C3AED', fontSize: 11, fontWeight: '800' },
  statsTxt: { fontSize: 11, color: '#64748B' },
  title: { fontSize: 15.5, fontWeight: '800', color: '#211A35' },
  desc: { fontSize: 12.5, color: '#475569' },
  captionBox: { backgroundColor: '#FAF5FF', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#EDE9FE' },
  captionText: { fontSize: 12, color: '#4C1D95' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  dlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  dlText: { color: '#7C3AED', fontWeight: '700', fontSize: 12.5 },
  shareBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#7C3AED',
    paddingVertical: 9,
    borderRadius: 10,
  },
  shareText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12.5 },
});
