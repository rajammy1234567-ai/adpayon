import React from 'react';
import { appAlert } from '../../utils/feedback';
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
  ArrowLeft,
  User,
  ShieldCheck,
  ArrowUpRight,
  KeyRound,
  HelpCircle,
  Info,
  Phone,
  FileText,
  Shield,
  LogOut,
  Trash2,
  ChevronRight,
  Award,
  GraduationCap,
  FolderKanban,
  Briefcase,
  Landmark,
} from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { useDemoStore } from '../../store/demoStore';
import { useWalletStore } from '../../store/walletStore';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';

interface MenuItem {
  id: string;
  label: string;
  Icon: any;
  onPress: () => void;
  badge?: string;
  isDanger?: boolean;
}

interface MenuSection {
  id: string;
  items: MenuItem[];
}

export const ProfileSettingsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, logout } = useAuthStore();
  const { totalEarnedPoints } = useWalletStore();
  const bottomSpacing = useBottomTabSpacing() + 30;

  const handleLogout = () => {
    appAlert('Log Out', 'क्या आप Adpayon से log out करना चाहते हैं?', [
      { text: 'रद्द करें', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: async () => {
          useDemoStore.getState().exitDemoMode();
          await logout();
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    appAlert(
      'Delete Account',
      'क्या आप अपना account और सारा data स्थायी रूप से delete करना चाहते हैं? यह क्रिया वापस नहीं की जा सकती।',
      [
        { text: 'रद्द करें', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            useDemoStore.getState().exitDemoMode();
            await logout();
          },
        },
      ]
    );
  };

  const menuSections: MenuSection[] = [
    {
      id: 'acc',
      items: [
        { id: 'edit', label: 'Edit Profile', Icon: User, onPress: () => navigation.navigate('EditProfile') },
        { id: 'kyc', label: 'KYC Verification', Icon: ShieldCheck, badge: user?.isKycVerified ? 'VERIFIED' : 'PENDING', onPress: () => navigation.navigate('KycUpload') },
        { id: 'withdraw', label: 'Withdraw', Icon: ArrowUpRight, onPress: () => navigation.navigate('Withdraw') },
        { id: 'password', label: 'Change Password', Icon: KeyRound, onPress: () => navigation.navigate('ChangePassword') },
      ],
    },
    {
      id: 'growth',
      items: [
        { id: 'academy', label: 'ADPAYON Academy', Icon: GraduationCap, onPress: () => navigation.navigate('Academy') },
        { id: 'materials', label: 'Marketing Kit & QR', Icon: FolderKanban, onPress: () => navigation.navigate('MarketingMaterials') },
        { id: 'business', label: 'Business Promotion', Icon: Briefcase, onPress: () => navigation.navigate('BusinessPromotion') },
        { id: 'financial', label: 'Financial Catalogue Preview', Icon: Landmark, badge: 'PREVIEW', onPress: () => navigation.navigate('FinancialCatalogue') },
      ],
    },
    {
      id: 'info',
      items: [
        { id: 'help', label: 'Help & Support', Icon: HelpCircle, onPress: () => navigation.navigate('HelpSupport') },
        { id: 'about', label: 'About Us', Icon: Info, onPress: () => navigation.navigate('AboutUs') },
        { id: 'contact', label: 'Contact Us', Icon: Phone, onPress: () => navigation.navigate('ContactUs') },
        { id: 'terms', label: 'Terms & Conditions', Icon: FileText, onPress: () => navigation.navigate('TermsConditions') },
        { id: 'privacy', label: 'Privacy Policy', Icon: Shield, onPress: () => navigation.navigate('PrivacyPolicy') },
      ],
    },
    {
      id: 'danger',
      items: [
        { id: 'logout', label: 'Log Out', Icon: LogOut, isDanger: false, onPress: handleLogout },
        { id: 'delete', label: 'Delete Account Permanently', Icon: Trash2, isDanger: true, onPress: handleDeleteAccount },
      ],
    },
  ];

  const initial = user?.name ? user.name[0].toUpperCase() : 'U';
  const name = user?.name || 'Member';
  const phone = user?.mobile || '';
  const refCode = user?.referralCode || '—';
  const joinedLabel = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })
    : 'Active';
  const earnedPointsLabel = `${totalEarnedPoints.toLocaleString()} Points`;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => navigation.goBack()}
          style={styles.backButton}
        >
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <View>
          <Text style={styles.headerTitle}>My Account</Text>
          <Text style={styles.headerSubtitle}>Profile & Settings</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Purple Member Profile Card matching owner's video */}
        <View style={styles.memberCard}>
          <View style={styles.memberTopRow}>
            <View style={styles.avatarCircle}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>

            <View style={styles.memberDetails}>
              <View style={styles.nameBadgeRow}>
                <Text style={styles.memberName}>{name}</Text>
                <View style={styles.tierBadge}>
                  <Award size={11} color="#211A35" />
                  <Text style={styles.tierBadgeText}>BRONZE MEMBER</Text>
                </View>
              </View>
              <Text style={styles.memberPhone}>+91 {phone}</Text>
            </View>
          </View>

          {/* 3 Stats Strip */}
          <View style={styles.memberStatsStrip}>
            <View style={styles.memberStatCol}>
              <Text style={styles.memberStatLabel}>REFERRAL</Text>
              <Text style={styles.memberStatValue}>{refCode}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.memberStatCol}>
              <Text style={styles.memberStatLabel}>JOINED</Text>
              <Text style={styles.memberStatValue}>{joinedLabel}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.memberStatCol}>
              <Text style={styles.memberStatLabel}>EARNED</Text>
              <Text style={styles.memberStatValue}>{earnedPointsLabel}</Text>
            </View>
          </View>
        </View>

        {/* Menu Sections */}
        <AdaptiveBannerAd screenName="ProfileSettings" placement="profileBanner" />
        {menuSections.map((sec) => (
          <View key={sec.id} style={styles.menuCard}>
            {sec.items.map((item, idx) => {
              const { Icon } = item;
              const isLast = idx === sec.items.length - 1;
              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.7}
                  onPress={item.onPress}
                  style={[styles.menuItem, !isLast && styles.menuItemBorder]}
                >
                  <View style={[styles.menuIconBox, item.isDanger && styles.menuIconBoxDanger]}>
                    <Icon size={18} color={item.isDanger ? '#EF4444' : '#716A80'} />
                  </View>
                  <Text style={[styles.menuItemLabel, item.isDanger && styles.menuItemLabelDanger]}>
                    {item.label}
                  </Text>
                  {item.badge && (
                    <View style={styles.kycStatusBadge}>
                      <Text style={styles.kycStatusBadgeText}>{item.badge}</Text>
                    </View>
                  )}
                  <ChevronRight size={18} color="#CBD5E1" />
                </TouchableOpacity>
              );
            })}
          </View>
        ))}

        {/* App Branding Footer */}
        <View style={styles.brandingFooter}>
          <Text style={styles.brandingText}>Adpayon • Earn like a champion • v1.0</Text>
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
    textAlign: 'center',
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: '#716A80',
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  memberCard: {
    backgroundColor: '#7C3AED',
    borderRadius: 22,
    padding: 18,
    gap: 16,
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  },
  memberTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '900',
    color: '#7C3AED',
  },
  memberDetails: {
    flex: 1,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  memberName: {
    fontSize: 17,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  tierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  tierBadgeText: {
    color: '#92400E',
    fontSize: 8.5,
    fontWeight: '900',
  },
  memberPhone: {
    fontSize: 12,
    color: '#DDD6FE',
    fontWeight: '600',
    marginTop: 2,
  },
  memberStatsStrip: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  memberStatCol: {
    alignItems: 'center',
  },
  memberStatLabel: {
    fontSize: 9.5,
    color: '#DDD6FE',
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  memberStatValue: {
    fontSize: 12.5,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    overflow: 'hidden',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  menuItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  menuIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#F8F7FC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuIconBoxDanger: {
    backgroundColor: '#FEE2E2',
  },
  menuItemLabel: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#334155',
  },
  menuItemLabelDanger: {
    color: '#EF4444',
  },
  kycStatusBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginRight: 4,
  },
  kycStatusBadgeText: {
    color: '#92400E',
    fontSize: 9,
    fontWeight: '800',
  },
  brandingFooter: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  brandingText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
  },
});
