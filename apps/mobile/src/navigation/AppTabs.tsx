import React from 'react';
import { Pressable, StyleSheet, Text, View, Platform } from 'react-native';
import {
  BottomTabBarProps,
  createBottomTabNavigator,
} from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, Gift, Sparkles, Users, Wallet } from 'lucide-react-native';
import { THEME } from '../constants/theme';
import { useReduceTransparency } from '../hooks/useReduceTransparency';
import { DashboardScreen } from '../screens/dashboard/DashboardScreen';
import { CategoriesScreen } from '../screens/categories/CategoriesScreen';
import { EarnHubScreen } from '../screens/earn/EarnHubScreen';
import { MyTeamScreen } from '../screens/team/MyTeamScreen';
import { WalletScreen } from '../screens/wallet/WalletScreen';
import { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

interface TabConfig {
  label: string;
  Icon: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
  isCenter?: boolean;
}

const TAB_CONFIG: Record<keyof MainTabParamList, TabConfig> = {
  Dashboard: {
    label: 'Home',
    Icon: Home,
  },
  Offers: {
    label: 'Offers',
    Icon: Gift,
  },
  Earn: {
    label: 'Earn',
    Icon: Sparkles,
    isCenter: true,
  },
  Team: {
    label: 'Team',
    Icon: Users,
  },
  Wallet: {
    label: 'Wallet',
    Icon: Wallet,
  },
};

const CustomTabBar: React.FC<BottomTabBarProps> = ({ state, descriptors, navigation }) => {
  const insets = useSafeAreaInsets();
  const reduceTransparency = useReduceTransparency();
  const bottomPadding = Math.max(insets.bottom, 6);

  if (typeof window !== 'undefined') {
    (window as any).__tabNavigation = navigation;
  }

  return (
    <View
      style={[
        styles.tabBarWrapper,
        {
          paddingBottom: bottomPadding,
          backgroundColor: reduceTransparency ? '#FFFFFF' : 'rgba(255, 255, 255, 0.90)',
        },
      ]}
    >
      <View style={styles.tabBarContainer}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const config = TAB_CONFIG[route.name as keyof MainTabParamList];
          const label = config?.label ?? route.name;
          const Icon = config?.Icon ?? Home;
          const isCenter = config?.isCenter ?? false;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          if (isCenter) {
            return (
              <Pressable
                key={route.key}
                accessibilityRole="button"
                accessibilityState={isFocused ? { selected: true } : {}}
                accessibilityLabel={label}
                onPress={onPress}
                onLongPress={onLongPress}
                style={({ pressed }) => [
                  styles.centerTabButton,
                  pressed && { transform: [{ scale: 0.94 }] },
                ]}
              >
                <View style={[styles.centerCircle, isFocused ? styles.centerCircleActive : null]}>
                  <Sparkles size={24} color="#FFFFFF" strokeWidth={2.2} />
                </View>
                <Text style={[styles.centerLabel, isFocused && styles.centerLabelActive]}>
                  {label}
                </Text>
              </Pressable>
            );
          }

          const activeColor = THEME.colors.primary;
          const inactiveColor = '#94A3B8';

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={({ pressed }) => [
                styles.tabButton,
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <View style={styles.iconWrapper}>
                <Icon
                  size={22}
                  color={isFocused ? activeColor : inactiveColor}
                  strokeWidth={isFocused ? 2.4 : 1.8}
                />
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.tabLabel,
                  isFocused ? styles.tabLabelActive : styles.tabLabelInactive,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

export const AppTabs: React.FC = () => {
  return (
    <Tab.Navigator
      tabBar={(props) => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tab.Screen name="Dashboard" component={DashboardScreen} />
      <Tab.Screen name="Offers" component={CategoriesScreen} />
      <Tab.Screen name="Earn" component={EarnHubScreen} />
      <Tab.Screen name="Team" component={MyTeamScreen} />
      <Tab.Screen name="Wallet" component={WalletScreen} />
    </Tab.Navigator>
  );
};

const styles = StyleSheet.create({
  tabBarWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderTopWidth: 1.5,
    borderTopColor: THEME.glass.borderStrong,
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: -5 },
    shadowOpacity: 0.09,
    shadowRadius: 16,
    elevation: 10,
    zIndex: 100,
  },
  tabBarContainer: {
    flexDirection: 'row',
    height: 58,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
  },
  tabButton: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  iconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 26,
  },
  tabLabel: {
    fontSize: 11,
    marginTop: 3,
    fontWeight: '500',
  },
  tabLabelActive: {
    color: THEME.colors.primary,
    fontWeight: '700',
  },
  tabLabelInactive: {
    color: '#94A3B8',
  },
  centerTabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    top: -12,
  },
  centerCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: THEME.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    borderBottomWidth: 4,
    borderBottomColor: '#4C1D95',
    shadowColor: '#5B21B6',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.38,
    shadowRadius: 10,
    elevation: 10,
  },
  centerCircleActive: {
    backgroundColor: '#5B21B6',
    borderColor: '#FEF9C3',
    borderBottomColor: '#3B0764',
    transform: [{ scale: 1.05 }],
  },
  centerLabel: {
    fontSize: 11,
    marginTop: 2,
    fontWeight: '600',
    color: '#94A3B8',
  },
  centerLabelActive: {
    color: THEME.colors.primary,
    fontWeight: '700',
  },
});
