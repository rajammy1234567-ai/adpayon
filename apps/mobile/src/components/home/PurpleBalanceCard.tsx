import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowUpRight, History } from 'lucide-react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { PointsCoin } from '../ui/PointsCoin';
import { AnimatedPointsCounter } from '../ui/MotionPrimitives';

export const PurpleBalanceCard: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { availablePoints } = useWalletStore();

  return (
    <View style={styles.cardContainer}>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="balBg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#8B5CF6" />
            <Stop offset="0.55" stopColor="#7C3AED" />
            <Stop offset="1" stopColor="#5B21B6" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#balBg)" />
        <Circle cx="15%" cy="10%" r="90" fill="#FFFFFF" opacity={0.08} />
        <Circle cx="92%" cy="85%" r="70" fill="#FACC15" opacity={0.1} />
      </Svg>

      <View style={styles.topRow}>
        <View style={styles.leftCol}>
          <Text style={styles.label}>POINTS BALANCE</Text>
          <View style={styles.balanceRow}>
            <PointsCoin size={30} />
            <AnimatedPointsCounter
              value={availablePoints}
              suffix=" Points"
              style={styles.coinsNumber}
            />
          </View>
          <Text style={styles.rupeeSubtext}>
            Points redemption coming soon.
          </Text>
        </View>

        <View style={styles.badgeIllustration}>
          <PointsCoin size={54} />
        </View>
      </View>

      {/* Action Buttons Row */}
      <View style={styles.actionsRow}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => navigation.navigate('Withdraw')}
          style={styles.pillButton}
        >
          <ArrowUpRight size={16} color="#7C3AED" strokeWidth={2.4} />
          <Text style={styles.pillButtonText}>Withdraw</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => navigation.navigate('MainTabs', { screen: 'Wallet' })}
          style={styles.pillButton}
        >
          <History size={16} color="#7C3AED" strokeWidth={2.4} />
          <Text style={styles.pillButtonText}>History</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    marginHorizontal: 16,
    marginVertical: 10,
    backgroundColor: '#7C3AED',
    borderRadius: 22,
    padding: 18,
    overflow: 'hidden',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.25)',
    borderBottomWidth: 4,
    borderBottomColor: '#4C1D95',
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.32,
    shadowRadius: 16,
    elevation: 9,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  leftCol: {
    flex: 1,
  },
  label: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  coinBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#D97706',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
  coinBadgeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  coinsNumber: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -0.5,
  },
  rupeeSubtext: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  rateHint: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 11.5,
    fontWeight: '500',
  },
  badgeIllustration: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  decorativeCoin: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FDE68A',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 5,
  },
  decorativeCoinText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '900',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
  },
  pillButton: {
    flex: 1,
    height: 42,
    backgroundColor: '#FFFFFF',
    borderRadius: 21,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  pillButtonText: {
    color: '#7C3AED',
    fontSize: 13.5,
    fontWeight: '800',
  },
});
