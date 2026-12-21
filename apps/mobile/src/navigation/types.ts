import { NavigatorScreenParams } from '@react-navigation/native';

export type MainTabParamList = {
  Dashboard: undefined;
  Offers: { categoryId?: string; categorySlug?: string } | undefined;
  Earn: undefined;
  Team: undefined;
  Wallet: undefined;
};

export type RootStackParamList = {
  Splash: undefined;
  Intro: undefined;
  OTPLogin: undefined;
  Signup: undefined;
  OTPVerify: {
    mobile: string;
    mode: 'SIGNUP' | 'LOGIN' | 'RESET';
    testOtp?: string;
    requestId?: string;
    cooldownSeconds?: number;
  };
  ForgotPassword: undefined;
  OnboardingChallenges: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList>;
  MyAccount: undefined;
  EditProfile: undefined;
  KycUpload: undefined;
  Withdraw: undefined;
  ChangePassword: undefined;
  HelpSupport: undefined;
  AboutUs: undefined;
  ContactUs: undefined;
  TermsConditions: undefined;
  PrivacyPolicy: undefined;
  OfferDetails: { offerId: string; slug?: string; refCode?: string };
  CampaignDetail: { bannerId: string; initialBanner?: any };
  ReferralInvite: undefined;
  QuizLeaderboard: undefined;
  DailyQuiz: undefined;
  SpinWheel: undefined;
  ScratchEarn: undefined;
  ScratchWin: undefined;
  FreePuzzle: undefined;
  GameZone: undefined;
  BubbleShooter: undefined;
  RankRewards: undefined;
  IncomePlan: undefined;
  MyRank: undefined;
  RewardsAchievements: undefined;
  DailyStreak: undefined;
  PlayAndEarn: undefined;
  VideoWall: undefined;
  NewsTasks: undefined;
  MobileRecharge: undefined;
  ShoppingCashback: undefined;
  LiveMeetings: undefined;
  VideoWatchTask: { taskId: string; assignmentId?: string };
  YouTubeLearningTask: { taskId: string; assignmentId?: string };
  ArticleReadTask: { taskId: string; assignmentId?: string };
  AppInstallTask: { taskId: string; assignmentId?: string };
  Notifications: undefined;
};

