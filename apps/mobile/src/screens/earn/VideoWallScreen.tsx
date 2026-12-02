import React, { useEffect, useState } from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft, Clock, Play } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { useWalletStore } from '../../store/walletStore';
import { getPublishedVideosApi } from '../../services/api/features.api';
import { useAds } from '../../components/ads/AdProvider';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';

interface VideoItem {
  id: string;
  title: string;
  rewardCoins: number;
  durationSeconds: number;
  thumbnailUrl: string;
  videoUrl: string;
  isCompleted?: boolean;
}

function resolveYoutubeThumbnail(url: string): string {
  try {
    const u = new URL((url || '').trim());
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    let id = '';
    if (host === 'youtu.be') {
      id = u.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      if (u.pathname === '/watch') {
        id = u.searchParams.get('v') || '';
      } else {
        const parts = u.pathname.split('/').filter(Boolean);
        if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
          id = parts[1];
        }
      }
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : '';
  } catch {
    return '';
  }
}

export const VideoWallScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;
  const { availablePoints } = useWalletStore();
  const { config, frequency } = useAds();
  const [refreshing, setRefreshing] = useState(false);
  const [videoList, setVideoList] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});

  const loadVideos = async () => {
    try {
      const items = await getPublishedVideosApi();
      setFailedThumbs({});
      setVideoList(
        (items || []).map((v: any) => {
          const videoUrl = v.videoUrl || '';
          const resolved = resolveYoutubeThumbnail(videoUrl) || v.thumbnailUrl || '';
          return {
            id: v.id || v._id,
            title: v.title,
            rewardCoins: v.rewardPoints || 20,
            durationSeconds: v.durationSeconds || 60,
            thumbnailUrl: resolved,
            videoUrl,
          };
        })
      );
    } catch {
      setVideoList([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadVideos();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    loadVideos();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigation.goBack()}
            style={styles.backButton}
          >
            <ArrowLeft size={20} color="#211A35" />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Watch Video</Text>
            <Text style={styles.headerSubtitle}>पूरा देखो, Points पाओ</Text>
          </View>
        </View>

        {/* Coin Balance Chip */}
        <View style={styles.coinChip}>
          <View style={styles.coinIconBadge}>
            <Text style={styles.coinIconText}>A</Text>
          </View>
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#7C3AED" />}
        showsVerticalScrollIndicator={false}
      >
        {/* Sponsored Banner */}
        <View style={styles.sponsoredBanner}>
          <View style={styles.sponsoredBadge}>
            <Text style={styles.sponsoredText}>SPONSORED • TRAVEL INDIA (DEMO)</Text>
          </View>
          <Image
            source={{
              uri: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1000&q=80',
            }}
            style={styles.sponsoredImage}
            resizeMode="cover"
          />
        </View>

        {/* Video Cards */}
        {videoList.map((video, idx) => (
          <React.Fragment key={video.id}>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() =>
                navigation.navigate('VideoWatchTask', {
                  taskId: video.id,
                })
              }
              style={styles.videoCard}
            >
              <View style={styles.thumbnailWrapper}>
                {video.thumbnailUrl && !failedThumbs[video.id] ? (
                  <Image
                    source={{ uri: video.thumbnailUrl }}
                    style={styles.thumbnail}
                    resizeMode="cover"
                    onError={() => setFailedThumbs((prev) => ({ ...prev, [video.id]: true }))}
                  />
                ) : (
                  <View style={[styles.thumbnail, { backgroundColor: '#1E1633', alignItems: 'center', justifyContent: 'center' }]}>
                    <Play size={34} color="#A78BFA" />
                  </View>
                )}
                <View style={styles.playOverlay}>
                  <View style={styles.playCircle}>
                    <Play size={20} color="#FFFFFF" fill="#FFFFFF" />
                  </View>
                </View>
              </View>

              <View style={styles.cardFooter}>
                <Text style={styles.videoTitle} numberOfLines={1}>
                  {video.title}
                </Text>
                <View style={styles.footerRight}>
                  <View style={styles.rewardPill}>
                    <Text style={styles.rewardPlus}>+{video.rewardCoins}</Text>
                    <View style={styles.coinTiny}>
                      <Text style={styles.coinTinyText}>A</Text>
                    </View>
                  </View>
                  <View style={styles.durationRow}>
                    <Clock size={11} color="#716A80" />
                    <Text style={styles.durationText}>{video.durationSeconds}s</Text>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
            {frequency.shouldRenderNativeAfterIndex(idx, config.nativeInterval) && (
              <NativeFeedAd screenName="VideoWall" placement="videoWallNative" />
            )}
          </React.Fragment>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F7FC',
  },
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
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#211A35',
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: '#716A80',
    fontWeight: '500',
    marginTop: 1,
  },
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
  coinIconBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinIconText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  coinAmount: {
    fontSize: 14,
    fontWeight: '800',
    color: '#211A35',
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  sponsoredBanner: {
    height: 120,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  sponsoredBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    zIndex: 10,
  },
  sponsoredText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  sponsoredImage: {
    width: '100%',
    height: '100%',
  },
  videoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#ECE8F3',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  thumbnailWrapper: {
    width: '100%',
    height: 170,
    position: 'relative',
    backgroundColor: '#211A35',
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  playOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  playCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(124, 58, 237, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  videoTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
    color: '#211A35',
    paddingRight: 10,
  },
  footerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rewardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEFCE8',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
    gap: 4,
  },
  rewardPlus: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D97706',
  },
  coinTiny: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinTinyText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '900',
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  durationText: {
    fontSize: 11,
    color: '#716A80',
    fontWeight: '600',
  },
});
