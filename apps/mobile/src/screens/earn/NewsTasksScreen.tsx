import React, { useState, useEffect } from 'react';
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
import { ArrowLeft, Clock } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { useWalletStore } from '../../store/walletStore';
import { fetchNewsFeedWithMetaApi, NewsFeedMeta } from '../../services/api/news.api';
import { useAds } from '../../components/ads/AdProvider';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';

function sanitizeNewsText(text?: string, fallback = 'Tap to read full article'): string {
  if (!text || /only available in paid plans/i.test(text)) return fallback;
  return text;
}

interface NewsItem {
  id: string;
  category: string;
  headline: string;
  source: string;
  timeAgo: string;
  rewardCoins: number;
  imageUrl: string;
  sourceUrl: string;
  isSponsored?: boolean;
}

export const NewsTasksScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;
  const { availablePoints } = useWalletStore();
  const { config, frequency } = useAds();

  const [selectedCategory, setSelectedCategory] = useState('सभी');
  const [refreshing, setRefreshing] = useState(false);
  const [allNews, setAllNews] = useState<NewsItem[]>([]);
  const [feedMeta, setFeedMeta] = useState<NewsFeedMeta | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const categories = ['सभी', 'Cricket', 'Market/Trading', 'Gold', 'Finance'];

  const loadNews = async () => {
    try {
      const { articles, meta } = await fetchNewsFeedWithMetaApi();
      setFeedMeta(meta);
      setFailedImages({});
      setAllNews(
        (articles || []).map((a: any) => ({
          id: a.id || a._id,
          category: a.category || 'general',
          headline: sanitizeNewsText(a.title, 'Latest News Update'),
          source: a.source || 'News Publisher',
          timeAgo: a.publishedAt ? new Date(a.publishedAt).toLocaleDateString('en-IN') : 'Today',
          rewardCoins: a.rewardPoints ?? 10,
          imageUrl: typeof a.imageUrl === 'string' && /^https?:\/\//i.test(a.imageUrl) ? a.imageUrl : '',
          sourceUrl: a.url || '',
        }))
      );
    } catch {
      setAllNews([]);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadNews();
  }, []);

  const filteredNews =
    selectedCategory === 'सभी'
      ? allNews
      : allNews.filter((n) => n.category.toLowerCase() === selectedCategory.toLowerCase());

  const onRefresh = () => {
    setRefreshing(true);
    loadNews();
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
            <Text style={styles.headerTitle}>Read News</Text>
            <Text style={styles.headerSubtitle}>ताज़ा हिंदी खबरें • 30 सेकंड पढ़ो, Points पाओ</Text>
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

      {/* Category Pills Horizontal Scroll */}
      <View style={styles.pillsContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsScroll}>
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat;
            return (
              <TouchableOpacity
                key={cat}
                activeOpacity={0.75}
                onPress={() => setSelectedCategory(cat)}
                style={[styles.pill, isSelected ? styles.pillSelected : styles.pillUnselected]}
              >
                <Text style={[styles.pillText, isSelected ? styles.pillTextSelected : styles.pillTextUnselected]}>
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* News Feed List */}
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#7C3AED" />}
        showsVerticalScrollIndicator={false}
      >
        {feedMeta?.isStale ? (
          <View style={{ backgroundColor: '#FEF3C7', borderRadius: 10, padding: 10, marginBottom: 10 }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#92400E' }}>
              Cached feed dikh rahi hai — news provider abhi unreachable hai.
            </Text>
          </View>
        ) : null}
        {filteredNews.map((news, idx) => (
          <React.Fragment key={news.id}>
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() =>
                navigation.navigate('ArticleReadTask', {
                  taskId: news.id,
                })
              }
              style={styles.newsCard}
            >
              {news.imageUrl && !failedImages[news.id] ? (
                <Image
                  source={{ uri: news.imageUrl }}
                  style={styles.thumbnail}
                  onError={() => setFailedImages((prev) => ({ ...prev, [news.id]: true }))}
                />
              ) : (
                <View style={[styles.thumbnail, { backgroundColor: '#EDE9FE', alignItems: 'center', justifyContent: 'center' }]}>
                  <Clock size={20} color="#7C3AED" />
                </View>
              )}

              <View style={styles.newsInfo}>
                <Text style={styles.headline} numberOfLines={2}>
                  {news.headline}
                </Text>
                <View style={styles.metaRow}>
                  <Text style={styles.sourceText}>{news.source}</Text>
                  <Text style={styles.dot}>•</Text>
                  <Text style={styles.timeText}>{news.timeAgo}</Text>
                </View>
              </View>

              <View style={styles.rewardPill}>
                <Text style={styles.rewardPlus}>+{news.rewardCoins}</Text>
                <View style={styles.coinTiny}>
                  <Text style={styles.coinTinyText}>A</Text>
                </View>
              </View>
            </TouchableOpacity>

            {/* Google AdMob Native Feed Ad strictly after every N (default 6) real articles */}
            {frequency.shouldRenderNativeAfterIndex(idx, config.nativeInterval) && (
              <NativeFeedAd screenName="NewsTasks" placement="newsFeedNative" />
            )}
          </React.Fragment>
        ))}
        <AdaptiveBannerAd screenName="NewsTasks" placement="newsDetailsBanner" />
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
  pillsContainer: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  pillsScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 20,
  },
  pillSelected: {
    backgroundColor: '#7C3AED',
  },
  pillUnselected: {
    backgroundColor: '#F1F5F9',
  },
  pillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  pillTextSelected: {
    color: '#FFFFFF',
  },
  pillTextUnselected: {
    color: '#716A80',
  },
  scrollContent: {
    padding: 16,
    gap: 12,
  },
  newsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
    gap: 12,
  },
  thumbnail: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: '#ECE8F3',
  },
  newsInfo: {
    flex: 1,
  },
  headline: {
    fontSize: 13,
    fontWeight: '700',
    color: '#211A35',
    lineHeight: 18,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  sourceText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#716A80',
  },
  dot: {
    color: '#94A3B8',
    fontSize: 10,
  },
  timeText: {
    fontSize: 10.5,
    color: '#94A3B8',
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
    gap: 3,
  },
  rewardPlus: {
    fontSize: 11,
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
  inFeedBanner: {
    height: 90,
    backgroundColor: '#1E1B4B',
    borderRadius: 16,
    padding: 14,
    justifyContent: 'center',
    marginVertical: 4,
  },
  sponsoredBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    marginBottom: 6,
  },
  sponsoredBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  inFeedBannerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
});
