import React, { useEffect } from 'react';
import { Linking, Platform } from 'react-native';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { DefaultTheme, NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { THEME } from '../constants/theme';
import { OTPLoginScreen } from '../screens/auth/OTPLoginScreen';
import { OTPVerifyScreen } from '../screens/auth/OTPVerifyScreen';
import { SignupScreen } from '../screens/auth/SignupScreen';
import { SplashScreen } from '../screens/auth/SplashScreen';
import { StagingReviewerScreen } from '../screens/auth/StagingReviewerScreen';
import { DailyStreakScreen } from '../screens/gamification/DailyStreakScreen';
import { PlayAndEarnScreen } from '../screens/gamification/PlayAndEarnScreen';
import { VideoWallScreen } from '../screens/earn/VideoWallScreen';
import { NewsTasksScreen } from '../screens/earn/NewsTasksScreen';
import { RankRewardsScreen } from '../screens/gamification/RankRewardsScreen';
import { IncomePlanScreen } from '../screens/team/IncomePlanScreen';
import { MyRankScreen } from '../screens/team/MyRankScreen';
import { RewardsAchievementsScreen } from '../screens/team/RewardsAchievementsScreen';
import { ScratchEarnScreen } from '../screens/gamification/ScratchEarnScreen';
import { DailyQuizScreen } from '../screens/gamification/DailyQuizScreen';
import { SpinWheelScreen } from '../screens/gamification/SpinWheelScreen';
import { FreePuzzleScreen } from '../screens/gamification/FreePuzzleScreen';
import { GameZoneScreen } from '../screens/gamification/GameZoneScreen';
import { ChallengeListScreen } from '../screens/onboarding/ChallengeListScreen';
import { KycUploadScreen } from '../screens/profile/KycUploadScreen';
import { ProfileSettingsScreen } from '../screens/profile/ProfileSettingsScreen';
import { EditProfileScreen } from '../screens/profile/EditProfileScreen';
import { WithdrawScreen } from '../screens/profile/WithdrawScreen';
import { ChangePasswordScreen } from '../screens/profile/ChangePasswordScreen';
import { HelpSupportScreen } from '../screens/profile/HelpSupportScreen';
import { AboutUsScreen } from '../screens/profile/AboutUsScreen';
import { ContactUsScreen } from '../screens/profile/ContactUsScreen';
import { TermsConditionsScreen } from '../screens/profile/TermsConditionsScreen';
import { PrivacyPolicyScreen } from '../screens/profile/PrivacyPolicyScreen';
import { DeleteAccountScreen } from '../screens/profile/DeleteAccountScreen';
import { QuizLeaderboardScreen } from '../screens/quiz/QuizLeaderboardScreen';
import { ReferralInviteScreen } from '../screens/referral/ReferralInviteScreen';
import { MobileRechargeScreen } from '../screens/utility/MobileRechargeScreen';
import { ShoppingCashbackScreen } from '../screens/utility/ShoppingCashbackScreen';
import { LiveMeetingsScreen } from '../screens/meetings/LiveMeetingsScreen';
import { SocialMediaScreen } from '../screens/social/SocialMediaScreen';
import { BusinessPromotionScreen } from '../screens/business/BusinessPromotionScreen';
import { AcademyScreen } from '../screens/academy/AcademyScreen';
import { AcademyCourseScreen } from '../screens/academy/AcademyCourseScreen';
import { MarketingMaterialsScreen } from '../screens/marketing/MarketingMaterialsScreen';
import { FinancialCatalogueScreen } from '../screens/financial/FinancialCatalogueScreen';
import { VideoWatchTaskScreen } from '../screens/earn/VideoWatchTaskScreen';
import { YouTubeLearningTaskScreen } from '../screens/earn/YouTubeLearningTaskScreen';
import { ArticleReadTaskScreen } from '../screens/earn/ArticleReadTaskScreen';
import { AppInstallTaskScreen } from '../screens/earn/AppInstallTaskScreen';
import { OfferDetailsScreen } from '../screens/offers/OfferDetailsScreen';
import { CampaignDetailScreen } from '../screens/offers/CampaignDetailScreen';
import { NotificationsScreen } from '../screens/notifications/NotificationsScreen';
import { AppTabs } from './AppTabs';
import { RootStackParamList } from './types';
import { useAuthStore } from '../store/authStore';
import {
  captureInitialReferralAttribution,
  captureReferralFromUrl,
} from '../services/referralAttribution';
import {
  configureNotificationRuntime,
  navigateFromNotificationPayload,
  registerDeviceForPushNotifications,
  subscribeToNotificationResponses,
} from '../services/pushNotifications';

const Stack = createNativeStackNavigator<RootStackParamList>();
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

if (typeof window !== 'undefined') {
  (window as any).__navigationRef = navigationRef;
}

const AppNavTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: THEME.colors.primary,
    background: THEME.colors.background,
    card: THEME.colors.surface,
    text: THEME.colors.textPrimary,
    border: THEME.colors.border,
    notification: THEME.colors.primary,
  },
};

export const RootNavigator: React.FC = () => {
  const { isAuthenticated, isInitialized } = useAuthStore();
  const isProduction = process.env.EXPO_PUBLIC_APP_ENV === 'production';

  useEffect(() => {
    captureInitialReferralAttribution().catch(() => {});
    configureNotificationRuntime().catch(() => {});
    const sub = Linking.addEventListener('url', (event: { url: string }) => {
      if (event?.url) {
        captureReferralFromUrl(event.url, 'DEEP_LINK').catch(() => {});
      }
    });
    return () => {
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    registerDeviceForPushNotifications().catch(() => {});
    const unsubscribe = subscribeToNotificationResponses((deepLink) => {
      navigateFromNotificationPayload(navigationRef, deepLink);
    });
    return () => {
      unsubscribe();
    };
  }, [isAuthenticated]);

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={AppNavTheme}
      onReady={() => {
        if (Platform.OS !== 'web') {
          ExpoSplashScreen.hideAsync().catch(() => {});
        }
      }}
    >
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: THEME.colors.background },
        }}
      >
        {!isInitialized ? (
          // 1. App Launch & Session Rehydration Phase
          <Stack.Screen name="Splash" component={SplashScreen} />
        ) : !isAuthenticated ? (
          // 2. Unauthenticated OTP-First Auth Flow (Zero authenticated screens in memory or back stack)
          <Stack.Group>
            <Stack.Screen name="OTPLogin" component={OTPLoginScreen} />
            <Stack.Screen name="OTPVerify" component={OTPVerifyScreen} />
            <Stack.Screen name="Signup" component={SignupScreen} />
            <Stack.Screen name="TermsConditions" component={TermsConditionsScreen} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
            <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
            {!isProduction ? (
              <Stack.Screen name="StagingReviewer" component={StagingReviewerScreen} />
            ) : null}
          </Stack.Group>
        ) : (
          // 3. Authenticated App Flow (Direct to Home; zero mandatory onboarding gates)
          <Stack.Group>
            <Stack.Screen name="MainTabs" component={AppTabs} />
            <Stack.Screen name="OfferDetails" component={OfferDetailsScreen} />
            <Stack.Screen name="CampaignDetail" component={CampaignDetailScreen} />
            <Stack.Screen name="OnboardingChallenges" component={ChallengeListScreen} />
            <Stack.Screen name="MyAccount" component={ProfileSettingsScreen} />
            <Stack.Screen name="EditProfile" component={EditProfileScreen} />
            <Stack.Screen name="Withdraw" component={WithdrawScreen} />
            <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
            <Stack.Screen name="HelpSupport" component={HelpSupportScreen} />
            <Stack.Screen name="AboutUs" component={AboutUsScreen} />
            <Stack.Screen name="ContactUs" component={ContactUsScreen} />
            <Stack.Screen name="TermsConditions" component={TermsConditionsScreen} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
            <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
            <Stack.Screen name="ReferralInvite" component={ReferralInviteScreen} />
            <Stack.Screen name="QuizLeaderboard" component={QuizLeaderboardScreen} />
            <Stack.Screen name="DailyQuiz" component={DailyQuizScreen} />
            <Stack.Screen name="SpinWheel" component={SpinWheelScreen} />
            <Stack.Screen name="ScratchEarn" component={ScratchEarnScreen} />
            <Stack.Screen name="ScratchWin" component={ScratchEarnScreen} />
            <Stack.Screen name="FreePuzzle" component={FreePuzzleScreen} />
            <Stack.Screen name="GameZone" component={GameZoneScreen} />
            <Stack.Screen name="BubbleShooter" component={GameZoneScreen} />
            <Stack.Screen name="RankRewards" component={RankRewardsScreen} />
            <Stack.Screen name="IncomePlan" component={IncomePlanScreen} options={{ headerShown: true, title: '8-Level Income Plan' }} />
            <Stack.Screen name="MyRank" component={MyRankScreen} options={{ headerShown: true, title: 'My Rank' }} />
            <Stack.Screen name="RewardsAchievements" component={RewardsAchievementsScreen} options={{ headerShown: true, title: 'Rank Rewards' }} />
            <Stack.Screen name="DailyStreak" component={DailyStreakScreen} />
            <Stack.Screen name="PlayAndEarn" component={PlayAndEarnScreen} />
            <Stack.Screen name="VideoWall" component={VideoWallScreen} />
            <Stack.Screen name="NewsTasks" component={NewsTasksScreen} />
            <Stack.Screen name="MobileRecharge" component={MobileRechargeScreen} />
            <Stack.Screen name="ShoppingCashback" component={ShoppingCashbackScreen} />
            <Stack.Screen name="LiveMeetings" component={LiveMeetingsScreen} />
            <Stack.Screen name="SocialMedia" component={SocialMediaScreen} />
            <Stack.Screen name="BusinessPromotion" component={BusinessPromotionScreen} />
            <Stack.Screen name="Academy" component={AcademyScreen} />
            <Stack.Screen name="AcademyCourse" component={AcademyCourseScreen} />
            <Stack.Screen name="MarketingMaterials" component={MarketingMaterialsScreen} />
            <Stack.Screen name="FinancialCatalogue" component={FinancialCatalogueScreen} />
            <Stack.Screen name="KycUpload" component={KycUploadScreen} />
            <Stack.Screen name="VideoWatchTask" component={VideoWatchTaskScreen} />
            <Stack.Screen name="YouTubeLearningTask" component={YouTubeLearningTaskScreen} />
            <Stack.Screen name="ArticleReadTask" component={ArticleReadTaskScreen} />
            <Stack.Screen name="AppInstallTask" component={AppInstallTaskScreen} />
            <Stack.Screen name="Notifications" component={NotificationsScreen} />
          </Stack.Group>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};
