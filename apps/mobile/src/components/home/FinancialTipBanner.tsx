import React from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../navigation/types';

export const FinancialTipBanner: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={() => navigation.navigate('NewsTasks')}
      style={styles.card}
    >
      <Image
        source={{
          uri: 'https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=240&q=80',
        }}
        style={styles.thumbnail}
      />
      <View style={styles.textCol}>
        <View style={styles.badgeRow}>
          <Text style={styles.badgeText}>आज की FINANCIAL TIP</Text>
          <Text style={styles.bullet}>•</Text>
          <Text style={styles.rewardText}>+10 POINTS</Text>
        </View>
        <Text style={styles.headline} numberOfLines={2}>
          Food prices surge up to 100% in one year: Can your 10% salary hike keep pace?
        </Text>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginVertical: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  thumbnail: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  textCol: {
    flex: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#D97706',
    letterSpacing: 0.3,
  },
  bullet: {
    color: '#D97706',
    fontWeight: '800',
  },
  rewardText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#059669',
  },
  headline: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#211A35',
    lineHeight: 17,
  },
});
