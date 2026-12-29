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
  OTPLogin: undefined;
  Signup:
    | {
        mobile: string;
        registrationToken?: string;
        existingName?: string;
        legacyRegistration?: boolean;
      }
    | undefined;
  OTPVerify: {
    mobile: string;
    mode: 'AUTH' | 'SIGNUP' | 'LOGIN' | 'RESET';
    testOtp?: string;
    requestId?: string;
    cooldownSeconds?: number;
  };
  StagingReviewer: undefined;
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
  DeleteAccount: undefined;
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
  SocialMedia: undefined;
  BusinessPromotion: undefined;
  Academy: undefined;
  AcademyCourse: { courseId: string };
  MarketingMaterials: undefined;
  FinancialCatalogue: undefined;
  VideoWatchTask: { taskId: string; assignmentId?: string };
  YouTubeLearningTask: { taskId: string; assignmentId?: string };
  ArticleReadTask: { taskId: string; assignmentId?: string };
  AppInstallTask: { taskId: string; assignmentId?: string };
  Notifications: undefined;
};

