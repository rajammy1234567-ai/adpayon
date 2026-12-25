import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { MotionPress } from '../ui/MotionPrimitives';

interface ActivityItem {
  id: string;
  title: string;
  subtitle: string;
  bgColor: string;
  iconColor: string;
  Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  hasHotBadge?: boolean;
  onPress: (nav: NativeStackNavigationProp<RootStackParamList>) => void;
}

export const EarnActivityGrid: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const activities: ActivityItem[] = [
    {
      id: 'video',
      title: 'Watch Video',
      subtitle: 'वीडियो देखें',
      bgColor: '#FEE2E2',
      iconColor: '#EF4444',
      Icon: PlaySquare,
      onPress: (nav) => nav.navigate('VideoWall'),
    },
    {
      id: 'news',
      title: 'Read News',
      subtitle: 'समाचार पढ़ें',
      bgColor: '#DBEAFE',
      iconColor: '#3B82F6',
      Icon: BookOpen,
      onPress: (nav) => nav.navigate('NewsTasks'),
    },
    {
      id: 'quiz',
      title: 'Daily Quiz',
      subtitle: 'क्विज़ खेलें',
      bgColor: '#F3E8FF',
      iconColor: '#8B5CF6',
      Icon: Brain,
      onPress: (nav) => nav.navigate('DailyQuiz'),
    },
    {
      id: 'spin',
      title: 'Spin Wheel',
      subtitle: 'Spin करें',
      bgColor: '#FFEDD5',
      iconColor: '#F97316',
      Icon: Disc3,
      onPress: (nav) => nav.navigate('SpinWheel'),
    },
    {
      id: 'scratch',
      title: 'Scratch & Win',
      subtitle: 'खुरचो, जीतो',
      bgColor: '#D1FAE5',
      iconColor: '#10B981',
      Icon: Ticket,
      onPress: (nav) => nav.navigate('ScratchWin'),
    },
    {
      id: 'puzzle',
      title: 'Free Puzzle',
      subtitle: 'पहेली सुलझाओ',
      bgColor: '#FCE7F3',
      iconColor: '#EC4899',
      Icon: Puzzle,
      onPress: (nav) => nav.navigate('FreePuzzle'),
    },
    {
      id: 'game',
      title: 'Game Zone',
      subtitle: 'खेलें, कमाएं',
      bgColor: '#E0E7FF',
      iconColor: '#6366F1',
      Icon: Gamepad2,
      onPress: (nav) => nav.navigate('GameZone'),
    },
    {
      id: 'offer',
      title: 'Offer Wall',
      subtitle: 'बड़े Rewards',
      bgColor: '#EDE9FE',
      iconColor: '#7C3AED',
      hasHotBadge: true,
      Icon: Gift,
      onPress: (nav) => nav.navigate('MainTabs', { screen: 'Offers' }),
    },
    {
      id: 'refer',
      title: 'Refer & Earn',
      subtitle: 'टीम बनाएं',
      bgColor: '#FEF3C7',
      iconColor: '#FACC15',
      Icon: Users,
      onPress: (nav) => nav.navigate('ReferralInvite'),
    },
    {
      id: 'shopping',
      title: 'Shopping',
      subtitle: 'कैशबैक पाएं',
      bgColor: '#E0F2FE',
      iconColor: '#0284C7',
      Icon: ShoppingBag,
      onPress: (nav) => nav.navigate('ShoppingCashback'),
    },
    {
      id: 'recharge',
      title: 'Recharge',
      subtitle: 'मोबाइल रिचार्ज',
      bgColor: '#DCFCE7',
      iconColor: '#16A34A',
      Icon: Smartphone,
      onPress: (nav) => nav.navigate('MobileRecharge'),
    },
    {
      id: 'meetings',
      title: 'Live Meetings',
      subtitle: 'ट्रेनिंग जुड़ें',
      bgColor: '#F3E8FF',
      iconColor: '#7C3AED',
      Icon: Video,
      onPress: (nav) => nav.navigate('LiveMeetings'),
    },
    {
      id: 'social',
      title: 'Social Tasks',
      subtitle: 'सोशल मीडिया',
      bgColor: '#FCE7F3',
      iconColor: '#DB2777',
      Icon: Share2,
      onPress: (nav) => nav.navigate('SocialMedia'),
    },
    {
      id: 'academy',
      title: 'Academy',
      subtitle: 'सीखें और बढ़ें',
      bgColor: '#EDE9FE',
      iconColor: '#6D28D9',
      Icon: GraduationCap,
      onPress: (nav) => nav.navigate('Academy'),
    },
    {
      id: 'materials',
      title: 'Promo Kit',
      subtitle: 'मार्केटिंग किट',
      bgColor: '#FEF3C7',
      iconColor: '#D97706',
      Icon: FolderKanban,
      onPress: (nav) => nav.navigate('MarketingMaterials'),
    },
    {
      id: 'business',
      title: 'Promote Biz',
      subtitle: 'बिज़नेस प्रमोशन',
      bgColor: '#E0E7FF',
      iconColor: '#4F46E5',
      Icon: Briefcase,
      onPress: (nav) => nav.navigate('BusinessPromotion'),
    },
  ];

  return (
    <View style={styles.container}>
      {/* Section Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.sectionTitle}>Earn करें</Text>
          <Text style={styles.sectionSubtitle}>रोज़ के tasks पूरे करें, Points कमाएं</Text>
        </View>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => navigation.navigate('MainTabs', { screen: 'Earn' })}
        >
          <Text style={styles.viewAllText}>सभी देखें</Text>
        </TouchableOpacity>
      </View>

      {/* 4-column Activity Grid */}
      <View style={styles.grid}>
        {activities.map((item) => {
          const { Icon } = item;
          return (
            <View key={item.id} style={styles.cardItem}>
              <MotionPress
                onPress={() => item.onPress(navigation)}
                style={{ alignItems: 'center', width: '100%' }}
              >
                <View
                  style={[
                    styles.iconBox,
                    {
                      backgroundColor: item.bgColor,
                      borderBottomColor: item.iconColor,
                    },
                  ]}
                >
                  <View style={styles.iconSheen} />
                  {item.hasHotBadge && (
                    <View style={styles.hotBadge}>
                      <Text style={styles.hotBadgeText}>HOT</Text>
                    </View>
                  )}
                  <Icon size={24} color={item.iconColor} strokeWidth={2.3} />
                </View>
                <Text numberOfLines={1} style={styles.cardTitle}>
                  {item.title}
                </Text>
                <Text numberOfLines={1} style={styles.cardSubtitle}>
                  {item.subtitle}
                </Text>
              </MotionPress>
            </View>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginVertical: 12,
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  cardItem: {
    width: '25%',
    alignItems: 'center',
    paddingHorizontal: 4,
    marginBottom: 14,
  },
  iconBox: {
    width: 62,
    height: 62,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.9)',
    borderColor: 'rgba(255,255,255,0.7)',
    borderBottomWidth: 3.5,
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 4,
  },
  iconSheen: {
    position: 'absolute',
    top: 4,
    left: 10,
    right: 10,
    height: 6,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  hotBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: '#EF4444',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 8,
    zIndex: 10,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  hotBadgeText: {
    color: '#FFFFFF',
    fontSize: 8,
    fontWeight: '900',
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#211A35',
    marginTop: 6,
    textAlign: 'center',
  },
  cardSubtitle: {
    fontSize: 9.5,
    color: '#94A3B8',
    marginTop: 1,
    textAlign: 'center',
    fontWeight: '500',
  },
});
