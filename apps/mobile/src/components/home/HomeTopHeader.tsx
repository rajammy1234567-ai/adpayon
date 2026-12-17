import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Bell } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useAuthStore } from '../../store/authStore';
import { useWalletStore } from '../../store/walletStore';
import { fetchUnreadCountApi } from '../../services/api/notifications.api';
import { THEME } from '../../constants/theme';

export const HomeTopHeader: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user, isAuthenticated } = useAuthStore();
  const { availablePoints } = useWalletStore();
  const [unreadCount, setUnreadCount] = useState(0);

  useFocusEffect(
    React.useCallback(() => {
      if (!isAuthenticated) {
        setUnreadCount(0);
        return;
      }
      let active = true;
      fetchUnreadCountApi()
        .then((count) => {
          if (active) setUnreadCount(count);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [isAuthenticated])
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    const timer = setInterval(() => {
      fetchUnreadCountApi().then(setUnreadCount).catch(() => {});
    }, 60000);
    return () => clearInterval(timer);
  }, [isAuthenticated]);

  const userName = user?.name ? user.name.split(' ')[0] : 'Champion';
  const initial = (user?.name || 'K').trim().charAt(0).toUpperCase();

  return (
    <View style={styles.container}>
      <View style={styles.left}>
        <View style={styles.brandRow}>
          <Text style={styles.brandA}>Ad</Text>
          <Text style={styles.brandPayon}>payon</Text>
        </View>
        <Text style={styles.subtitle} numberOfLines={1}>
          नमस्ते, {userName} • Earn like a champion
        </Text>
      </View>

      <View style={styles.right}>
        {/* Coin Balance Chip */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => navigation.navigate('MainTabs', { screen: 'Wallet' })}
          style={styles.coinChip}
        >
          <View style={styles.coinIconBadge}>
            <Text style={styles.coinIconText}>A</Text>
          </View>
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()}</Text>
        </TouchableOpacity>

        {/* Notifications Bell with Live Backend Unread Badge */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => navigation.navigate('Notifications')}
          accessibilityLabel="Notifications"
          style={styles.bellButton}
        >
          <Bell size={18} color="#4C1D95" />
          {unreadCount > 0 ? (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>

        {/* User Avatar Shortcut to My Account */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => navigation.navigate('MyAccount')}
          accessibilityLabel="My Account"
          style={styles.avatarButton}
        >
          <Text style={styles.avatarText}>{initial}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
  },
  left: {
    flex: 1,
    paddingRight: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandA: {
    fontSize: 22,
    fontWeight: '900',
    color: '#7C3AED',
    letterSpacing: -0.5,
  },
  brandPayon: {
    fontSize: 22,
    fontWeight: '900',
    color: '#211A35',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 12,
    color: '#716A80',
    marginTop: 1,
    fontWeight: '500',
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
    borderWidth: 1.5,
    borderColor: '#D97706',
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
  avatarButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#F5F3FF',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  bellButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: -3,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
});
