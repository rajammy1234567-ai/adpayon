import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  PlaySquare,
  BookOpen,
  Brain,
  Disc3,
  Ticket,
  Puzzle,
  Gamepad2,
  Gift,
  Users,
  ShoppingBag,
  Smartphone,
  Video,
  Share2,
  GraduationCap,
  FolderKanban,
  Briefcase,
  Landmark,
  ChevronRight,
  ArrowLeft,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';
import { useAds } from '../../components/ads/AdProvider';
import { useWalletStore } from '../../store/walletStore';

interface EarnZoneItem {
  id: string;
  title: string;
  actionText: string;
  description: string;
  bgColor: string;
  iconColor: string;
  Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  hasHotBadge?: boolean;
  onPress: (nav: NativeStackNavigationProp<RootStackParamList>) => void;
}

export const EarnHubScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;
  const { availablePoints } = useWalletStore();
  const { config, isNativeSdkReady, interstitial } = useAds();

  const earnItems: EarnZoneItem[] = [
    {
      id: 'video',
      title: 'Watch Video',
      actionText: 'वीडियो देखें',
      description: 'Video dekho, 20 Points pao',
      bgColor: '#FEE2E2',
      iconColor: '#EF4444',
      Icon: PlaySquare,
      onPress: (nav) => nav.navigate('VideoWall'),
    },
    {
      id: 'news',
      title: 'Read News',
      actionText: 'समाचार पढ़ें',
      description: '30 second padho, Points kamao',
      bgColor: '#DBEAFE',
      iconColor: '#3B82F6',
      Icon: BookOpen,
      onPress: (nav) => nav.navigate('NewsTasks'),
    },
    {
      id: 'quiz',
      title: 'Daily Quiz',
      actionText: 'क्विज़ खेलें',
      description: 'Har sahi jawab par 10 Points',
      bgColor: '#F3E8FF',
      iconColor: '#8B5CF6',
      Icon: Brain,
      onPress: (nav) => nav.navigate('DailyQuiz'),
    },
    {
      id: 'spin',
      title: 'Spin Wheel',
      actionText: 'Spin करें',
      description: 'Roz 1 spin, 100 Points tak',
      bgColor: '#FFEDD5',
      iconColor: '#F97316',
      Icon: Disc3,
      onPress: (nav) => nav.navigate('SpinWheel'),
    },
    {
      id: 'scratch',
      title: 'Scratch & Win',
      actionText: 'खुरचो, जीतो',
      description: 'Roz 3 cards, 50 Points tak',
      bgColor: '#D1FAE5',
      iconColor: '#10B981',
      Icon: Ticket,
      onPress: (nav) => nav.navigate('ScratchWin'),
    },
    {
      id: 'puzzle',
      title: 'Free Puzzle',
      actionText: 'पहेली सुलझाओ',
      description: 'Puzzle solve karo, 20 Points',
      bgColor: '#FCE7F3',
      iconColor: '#EC4899',
      Icon: Puzzle,
      onPress: (nav) => nav.navigate('FreePuzzle'),
    },
    {
      id: 'game',
      title: 'Game Zone',
      actionText: 'खेलें, कमाएं',
      description: 'Bubble, 2048, Memory, Word',
      bgColor: '#E0E7FF',
      iconColor: '#6366F1',
      Icon: Gamepad2,
      onPress: (nav) => nav.navigate('GameZone'),
    },
    {
      id: 'offer',
      title: 'Offer Wall',
      actionText: 'बड़े Rewards',
      description: 'Demat, UPI, Cards • High PTS Rewards',
      bgColor: '#EDE9FE',
      iconColor: '#7C3AED',
      hasHotBadge: true,
      Icon: Gift,
      onPress: (nav) => nav.navigate('MainTabs', { screen: 'Offers' }),
    },
    {
      id: 'refer',
      title: 'Refer & Earn',
      actionText: 'टीम बनाएं',
      description: '8-Level Referral Network',
      bgColor: '#FEF3C7',
      iconColor: '#FACC15',
      Icon: Users,
      onPress: (nav) => nav.navigate('ReferralInvite'),
    },
    {
      id: 'shopping',
      title: 'Shopping',
      actionText: 'ऑफ़र देखें',
      description: 'Verified affiliate rewards',
      bgColor: '#E0F2FE',
      iconColor: '#0284C7',
      Icon: ShoppingBag,
      onPress: (nav) => nav.navigate('ShoppingCashback'),
    },
    {
      id: 'recharge',
      title: 'Recharge',
      actionText: 'रिचार्ज करें',
      description: 'Redeem PTS for mobile plans',
      bgColor: '#DCFCE7',
      iconColor: '#16A34A',
      Icon: Smartphone,
      onPress: (nav) => nav.navigate('MobileRecharge'),
    },
    {
      id: 'meetings',
      title: 'Live Meetings & Training',
      actionText: 'ट्रेनिंग जुड़ें',
      description: 'Join scheduled Google Meet & Zoom sessions',
      bgColor: '#F3E8FF',
      iconColor: '#7C3AED',
      Icon: Video,
      onPress: (nav) => nav.navigate('LiveMeetings'),
    },
    {
      id: 'social',
      title: 'Social Media Dept',
      actionText: 'कैंपेन पूरा करें',
      description: 'Verified social growth tasks, streaks & badges',
      bgColor: '#FCE7F3',
      iconColor: '#DB2777',
      Icon: Share2,
      onPress: (nav) => nav.navigate('SocialMedia'),
    },
    {
      id: 'academy',
      title: 'ADPAYON Academy',
      actionText: 'सीखें और सर्टिफिकेट पाएं',
      description: 'Courses, quizzes & verified skill rewards',
      bgColor: '#EDE9FE',
      iconColor: '#6D28D9',
      Icon: GraduationCap,
      onPress: (nav) => nav.navigate('Academy'),
    },
    {
      id: 'materials',
      title: 'Marketing Kit & QR',
      actionText: 'शेयर करें',
      description: 'Posters, videos, PDFs & personalized QR referral kit',
      bgColor: '#FEF3C7',
      iconColor: '#D97706',
      Icon: FolderKanban,
      onPress: (nav) => nav.navigate('MarketingMaterials'),
    },
    {
      id: 'business',
      title: 'Promote Business',
      actionText: 'विज्ञापन चलाएं',
      description: 'Create verified business promotion campaigns',
      bgColor: '#E0E7FF',
      iconColor: '#4F46E5',
      Icon: Briefcase,
      onPress: (nav) => nav.navigate('BusinessPromotion'),
    },
    {
      id: 'financial',
      title: 'Financial Catalogue',
      actionText: 'Preview & Inquiries',
      description: 'Preview products & lead inquiries (ops pending compliance)',
      bgColor: '#FEF9C3',
      iconColor: '#B45309',
      Icon: Landmark,
      onPress: (nav) => nav.navigate('FinancialCatalogue'),
    },
  ];

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigation.navigate('MainTabs', { screen: 'Dashboard' })}
            style={styles.backButton}
          >
            <ArrowLeft size={20} color="#211A35" />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Earn Zone</Text>
            <Text style={styles.headerSubtitle}>सभी earning tasks एक जगह</Text>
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

      {/* List of Earn Zone Cards */}
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        showsVerticalScrollIndicator={false}
      >
        {earnItems.map((item) => {
          const { Icon } = item;
          return (
            <TouchableOpacity
              key={item.id}
              activeOpacity={0.88}
              onPress={() => {
                interstitial
                  .showAtNaturalBreak(config, isNativeSdkReady, Date.now(), 'earnHubInterstitial')
                  .catch(() => {});
                item.onPress(navigation);
              }}
              style={styles.card}
            >
              <View style={[styles.iconBox, { backgroundColor: item.bgColor }]}>
                {item.hasHotBadge && (
                  <View style={styles.hotBadge}>
                    <Text style={styles.hotBadgeText}>HOT</Text>
                  </View>
                )}
                <Icon size={26} color={item.iconColor} strokeWidth={2.2} />
              </View>

              <View style={styles.infoCol}>
                <View style={styles.titleRow}>
                  <Text style={styles.cardTitle}>{item.title}</Text>
                  <Text style={styles.cardActionText}>• {item.actionText}</Text>
                </View>
                <Text style={styles.cardDesc}>{item.description}</Text>
              </View>

              <View style={styles.chevronBox}>
                <ChevronRight size={20} color="#94A3B8" />
              </View>
            </TouchableOpacity>
          );
        })}
        <NativeFeedAd screenName="EarnHub" placement="earnHubNative" />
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
    gap: 12,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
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
    gap: 14,
  },
  iconBox: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  hotBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#EF4444',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  hotBadgeText: {
    color: '#FFFFFF',
    fontSize: 7.5,
    fontWeight: '900',
  },
  infoCol: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#211A35',
  },
  cardActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#716A80',
  },
  cardDesc: {
    fontSize: 12,
    color: '#716A80',
    marginTop: 3,
  },
  chevronBox: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
