// ============================================================================
// AdPayOn Shared Domain Types (Strict Integer Paise & PII Protection)
// ============================================================================

export type LegPosition = 'LEFT' | 'RIGHT';

export type UserRole = 'USER' | 'ADMIN' | 'SUPPORT';

export type UserStatus = 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'BANNED';

export type RankTier =
  | 'NONE'
  | 'SILVER'
  | 'GOLD'
  | 'PLATINUM'
  | 'DIAMOND'
  | 'CROWN_DIAMOND'
  | 'AMBASSADOR'
  | 'ROYAL_AMBASSADOR'
  | 'CHAMPION';

export type LedgerAccountType =
  | 'USER_MAIN_WALLET'
  | 'USER_BONUS_WALLET'
  | 'COMPANY_COMMISSION_POOL'
  | 'WITHDRAWAL_ESCROW';

export type LedgerEntryType = 'DEBIT' | 'CREDIT';

export type LedgerStatus = 'PENDING' | 'VERIFIED' | 'CREDITED' | 'REJECTED';

export type TransactionType =
  | 'SIGNUP_BONUS'
  | 'LEVEL_COMMISSION'
  | 'BINARY_MATCHING'
  | 'RANK_REWARD'
  | 'CHALLENGE_REWARD'
  | 'AD_VIEW'
  | 'QUIZ_REWARD'
  | 'DAILY_ATTENDANCE'
  | 'DAILY_CHECKIN'
  | 'SCRATCH_CARD'
  | 'WITHDRAWAL_REQUEST'
  | 'WITHDRAWAL_PAYOUT'
  | 'WITHDRAWAL_REFUND'
  | 'MOBILE_RECHARGE'
  | 'CASHBACK';

export type SourceCategory =
  | 'ALL'
  | 'ADS'
  | 'REFERRALS'
  | 'CHALLENGES'
  | 'ENGAGEMENT'
  | 'DAILY_ATTENDANCE'
  | 'SYSTEM'
  | 'WITHDRAWAL';

export interface BinaryStats {
  leftCount: number;
  rightCount: number;
  leftVolumeUnits: number;
  rightVolumeUnits: number;
  leftCarryForwardUnits: number;
  rightCarryForwardUnits: number;
  lifetimeMatchedVolumeUnits: number;
}

export interface UserKycDetails {
  panMasked?: string;
  aadhaarLast4?: string; // Strictly last 4 digits only! Full Aadhaar is NEVER stored.
  bankAccountMasked?: string;
  ifsc?: string;
  upiIdMasked?: string;
  accountHolderName?: string;
  status: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  verifiedAt?: string;
  rejectionReason?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  mobile: string;
  countryCode: string;
  role: UserRole;
  status: UserStatus;
  isActive: boolean;
  referralCode: string;
  sponsorId: string | null;
  sponsorName?: string;
  sponsorReferralCode?: string;
  parentId: string | null;
  leg?: LegPosition | null; // Deprecated binary artifact
  materializedPath: string;
  depth: number;
  binaryStats?: BinaryStats; // Deprecated binary artifact
  directReferralsCount: number;
  totalDownlineCount?: number;
  currentRank: RankTier;
  rankAchievedAt?: string;
  deviceId: string;
  signupBonusClaimed: boolean;
  dashboardUnlocked: boolean;
  streakCount: number;
  lastCheckInDate?: string;
  isKycVerified: boolean;
  kycDetails?: UserKycDetails;
  createdAt: string;
}

export interface WalletSummary {
  // All monetary values strictly in integer paise (1 INR = 100 paise)
  mainBalancePaise: number;
  bonusBalancePaise: number;
  escrowBalancePaise: number;
  todayEarningsPaise: number;
  yesterdayEarningsPaise: number;
  lifetimeEarningsPaise: number;
  earningsBreakdownPaise: {
    adsPaise: number;
    referralsPaise: number;
    challengesPaise: number;
    binaryPaise: number;
    rankRewardsPaise: number;
    gamificationPaise: number;
  };
}

export interface LedgerTransactionItem {
  displayPoints?: number;
  id: string;
  idempotencyKey: string;
  type: TransactionType;
  sourceCategory: SourceCategory;
  // Strictly integer paise
  amountPaise: number;
  description: string;
  referenceId?: string;
  status: LedgerStatus;
  createdAt: string;
  attendanceDate?: string;
  dayOfCycle?: number;
  currentStreak?: number;
  rewardKind?: 'CASH' | 'PROMOTIONAL_POINTS';
}

export type ChallengeTaskType =
  | 'APP_INSTALL'
  | 'PARTNER_REGISTER'
  | 'SURVEY'
  | 'VIDEO_WATCH'
  | 'SUBSCRIBE';

export type ChallengeValidationMethod =
  | 'SERVER_POSTBACK'
  | 'SCREENSHOT_CONFIRM'
  | 'AUTO_TIMER';

export interface ChallengeItem {
  id: string;
  title: string;
  description: string;
  icon: string;
  taskType: ChallengeTaskType;
  partnerName: string;
  partnerUrl: string;
  deepLink?: string;
  // Strictly integer paise
  rewardAmountPaise: number;
  validationMethod: ChallengeValidationMethod;
  timerSeconds: number;
  isRequiredForDashboard: boolean;
  order: number;
  status: 'ACTIVE' | 'INACTIVE';
  userStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED' | 'VERIFIED' | 'REJECTED';
}

export interface TeamMemberNode {
  id: string;
  name: string;
  referralCode: string;
  mobileMasked: string;
  level: number;
  leg?: LegPosition | null; // Deprecated binary artifact
  parentId?: string | null;
  sponsorName: string;
  status: UserStatus;
  isActive: boolean;
  currentRank: RankTier;
  directReferralsCount: number;
  totalDownlineCount?: number;
  leftCount?: number; // Deprecated binary artifact
  rightCount?: number; // Deprecated binary artifact
  joinedAt: string;
  hasChildren: boolean;
  children?: TeamMemberNode[];
}

export interface ReferralSummaryResponse {
  directCount: number;
  activeDirectCount: number;
  totalDownlineCount: number;
  activeDownlineCount: number;
  referralCode: string;
  sponsor: {
    name: string;
    referralCode: string;
    mobileMasked?: string;
  } | null;
}

export interface ReferralTreeNode {
  id: string;
  name: string;
  referralCode: string;
  mobileMasked: string;
  level: number;
  status: UserStatus;
  isActive: boolean;
  directReferralsCount: number;
  totalDownlineCount: number;
  rank?: string | null;
  rankLabel?: string;
  joinedAt: string;
  hasChildren: boolean;
  children?: ReferralTreeNode[];
  earningsPaise?: number;
  earningsRupees?: string;
}

// ============================================================================
// Categories and Offers Domain Types
// ============================================================================

export type CategoryStatus = 'DRAFT' | 'PUBLISHED' | 'PAUSED';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  bannerUrl?: string;
  displayOrder: number;
  status: CategoryStatus;
  offersCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type OfferStatus = 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'EXPIRED';

export interface OfferContent {
  logoUrl?: string;
  benefits?: string[];
  eligibility?: string[];
  documents?: string[];
  terms?: string[];
  trackingNotes?: string[];
  payoutNotes?: string[];
  marketingMessage?: string;
  marketingBanners?: { title: string; imageUrl: string }[];
}

export interface OfferTrainingLink {
  title: string;
  url: string;
  description?: string;
  thumbnailUrl?: string;
}

export interface OfferFaq {
  question: string;
  answer: string;
}

export type OfferActionType =
  | 'EXTERNAL_LINK'
  | 'APP_INSTALL'
  | 'LEAD_SUBMISSION'
  | 'ARTICLE_READ'
  | 'VIDEO_WATCH'
  | 'FIRST_PARTY_ACTION'
  | 'SIGNUP_SUBMIT'
  | 'LINK_VISIT'
  | 'FORM_FILL'
  | 'PURCHASE'
  | 'CUSTOM';

export interface OfferCompletionConditions {
  dwellTimeSeconds?: number;
  actionType: OfferActionType;
  targetUrl?: string;
  conditionDescription?: string;
  requiresProof?: boolean;
  proofInstructions?: string;
  completionCodeRequired?: boolean;
}

export type OfferVerificationMode = 'MANUAL_PROOF' | 'OFFER18_TRACKED';

export interface Offer18Config {
  offerId?: string;
  campaignId?: string;
  trackingUrlTemplate?: string;
  clickParamName?: string;
  expectedEvent?: string;
  advertiserPayout?: number;
  advertiserCurrency?: string;
  isIncentivizedAuthorized?: boolean;
  allowedCountries?: string[];
  allowedDevices?: string[];
  dailyCap?: number;
  totalCap?: number;
  status?: string;
  importedAt?: string;
}

export interface Offer {
  content?: OfferContent;
  verificationMode?: OfferVerificationMode;
  offer18?: Offer18Config;
  personalStats?: { earningsPaise: number; totalLeads: number; totalSales: number };
  submission?: { id: string; status: string; reviewNotes?: string };
  id: string;
  title: string;
  slug: string;
  categoryId: string;
  categoryName?: string;
  categorySlug?: string;
  description: string;
  rewardPoints: number;
  status: OfferStatus;
  displayOrder: number;
  expiresAt?: string;
  bannerUrl?: string;
  images?: string[];
  instructions?: string[];
  additionalNotes?: string;
  trainingLinks?: OfferTrainingLink[];
  faqs?: OfferFaq[];
  completionConditions: OfferCompletionConditions;
  completionsCount?: number;
  shareableLink?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LevelSlabConfig {
  level: number;
  percentage: number;
}

export interface BinarySlabConfig {
  leftUnits: number;
  rightUnits: number;
  percentage: number;
}

export interface RankMilestoneConfig {
  rank: RankTier;
  title: string;
  directReferralsRequired: number;
  leftCountRequired: number;
  rightCountRequired: number;
  rewardAmountPaise: number;
  badgeIcon: string;
  achievedCount?: number;
}

export interface CommissionConfigData {
  version: number;
  isActive: boolean;
  levelIncome: {
    poolBudgetPercentage: number;
    slabs: LevelSlabConfig[];
  };
  binaryIncome: {
    poolBudgetPercentage: number;
    matchingSlabs: BinarySlabConfig[];
    dailyCappingPaise: number;
  };
  rankRewards: {
    poolBudgetPercentage: number;
    ranks: RankMilestoneConfig[];
  };
  signupBonusPaise: number;
  withdrawalLimits: {
    minWithdrawalPaise: number;
    maxDailyWithdrawalPaise: number;
    kycMandatory: boolean;
  };
}

export interface DailyStreakItem {
  day: number;
  rewardAmountPaise: number;
  isClaimed: boolean;
  isToday: boolean;
  isLocked: boolean;
}

export interface QuizQuestionItem {
  id: string;
  question: string;
  options: string[];
  correctIndex?: number; // only provided on reveal/eval
  category: string;
  timeLimitSec: number;
}

export interface QuizLeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  score: number;
  timeTakenSec: number;
  rewardPaise: number;
}

export interface ScratchCardItem {
  id: string;
  title: string;
  source: string;
  isScratched: boolean;
  rewardAmountPaise: number;
  revealedAt?: string;
}

export interface RechargePlan {
  id: string;
  operator: string;
  circle: string;
  planType: 'TOPUP' | 'UNLIMITED' | 'DATA' | 'ENTERTAINMENT';
  amountPaise: number;
  validity: string;
  talktime?: string;
  data?: string;
  description: string;
}

export interface ShoppingStoreItem {
  id: string;
  name: string;
  logo: string;
  category: string;
  cashbackRate: string;
  affiliateUrl: string;
  badge?: string;
}

// ============================================================================
// Advertiser Task Engine Types (Backward-Compatible Phase 10.2 Foundation)
// ============================================================================

export type TaskCategory =
  | 'IN_APP_ACTION'
  | 'PARTNER_WEBHOOK'
  | 'SURVEY'
  | 'MANUAL_VERIFY'
  | 'APP_INSTALL'
  | 'APP_TESTING'
  | 'VIDEO_WATCH'
  | 'YOUTUBE_LEARNING'
  | 'ARTICLE_READ';

export type VerificationMethod =
  | 'FIRST_PARTY_ACTION'
  | 'AUTHENTICATED_WEBHOOK'
  | 'MANUAL_REVIEW';

export type AppInstallPlatform = 'ANDROID' | 'IOS' | 'CROSS_PLATFORM';
export type AppInstallAttributionMethod = 'SIGNED_POSTBACK' | 'MANUAL_REVIEW' | 'IN_APP_FEEDBACK' | 'PARTNER_CALLBACK' | 'USAGE_STATS' | 'CLIENT_PACKAGE_PRESENCE';
export type AppInstallConversionEvent = 'INSTALL' | 'FIRST_OPEN' | 'REGISTER' | 'IN_APP_PURCHASE' | 'INSTALL_ONLY';

export interface AppInstallConfig {
  appName: string;
  packageName: string;
  platform?: AppInstallPlatform;
  storeUrl?: string;
  attributionMethod: AppInstallAttributionMethod;
  conversionEvent?: AppInstallConversionEvent;
  testingSteps?: string;
  feedbackQuestion?: string;
  requiredTestingSeconds?: number;
  completionCode?: string;
}

export type AppTestingConfig = AppInstallConfig;

export type VideoCompletionPolicy = 'FULL_VIDEO' | 'MINIMUM_DURATION';

export interface VideoWatchConfig {
  videoUrl: string;
  videoDurationSeconds: number;
  requiredWatchSeconds: number;
  allowSeeking: boolean;
  sessionTimeoutSeconds: number;
  completionPolicy?: VideoCompletionPolicy;
  comprehensionQuiz?: {
    question: string;
    options: string[];
    correctOptionIndex?: number;
  };
}

export interface YouTubeLearningConfig {
  youtubeUrl: string;
  videoId: string;
  sessionDurationSeconds: number;
  instructions?: string;
  comprehensionQuiz?: {
    question: string;
    options: string[];
    correctOptionIndex?: number;
  };
}

export interface TaskTargeting {
  minAncestryDepth?: number;
  kycRequired?: boolean;
  allowedStates?: string[];
  assignedUserIds?: string[];
  userGroups?: string[];
}

export type TaskCompletionStatus = 'VERIFIED' | 'REJECTED' | 'FLAGGED' | 'PENDING_REVIEW';

export interface ArticleReadComprehensionQuizAdmin {
  question: string;
  options: string[];
  correctOptionIndex: number;
}

export interface ArticleReadComprehensionQuizClient {
  question: string;
  options: string[];
}

export interface ArticleReadConfigAdmin {
  articleTitle: string;
  articleContent: string;
  sourceUrl?: string;
  minReadDurationSeconds: number;
  minScrollPercentage: number;
  comprehensionQuiz?: ArticleReadComprehensionQuizAdmin;
}

export interface ArticleReadConfigClient {
  articleTitle: string;
  articleContent: string;
  sourceUrl?: string;
  minReadDurationSeconds: number;
  minScrollPercentage: number;
  comprehensionQuiz?: ArticleReadComprehensionQuizClient;
}

export type VideoSessionStatus = 'ACTIVE' | 'COMPLETED' | 'EXPIRED' | 'REJECTED';

export interface VideoSessionData {
  sessionId: string;
  taskId: string;
  assignmentId: string;
  videoUrl: string;
  videoDuration: number;
  requiredWatchSeconds: number;
  allowSeeking: boolean;
  completionPolicy?: VideoCompletionPolicy;
  accumulatedWatchSeconds: number;
  timelineCoverageSeconds?: number;
  playbackEnded?: boolean;
  lastPlaybackPositionSeconds?: number;
  remainingWatchSeconds: number;
  status: VideoSessionStatus;
  expiresAt: string | Date;
  isQualified?: boolean;
  hasQuiz?: boolean;
  comprehensionQuiz?: {
    question: string;
    options: string[];
  };
  quizAnswerCorrect?: boolean;
  quizAttempts?: number;
}

export interface VideoSessionProgressPayload {
  sessionId: string;
  playbackPositionSeconds: number;
  isPlaying: boolean;
  isBuffering?: boolean;
  playbackEnded?: boolean;
  bufferedSeconds?: number;
  appState?: 'active' | 'background' | 'inactive';
}

export interface VideoSessionProgressResponse {
  sessionId: string;
  accumulatedWatchSeconds: number;
  timelineCoverageSeconds?: number;
  playbackEnded?: boolean;
  completionPolicy?: VideoCompletionPolicy;
  requiredWatchSeconds: number;
  remainingWatchSeconds: number;
  isQualified: boolean;
  status: VideoSessionStatus;
}

export type ArticleSessionStatus = 'ACTIVE' | 'COMPLETED' | 'EXPIRED' | 'REJECTED';

export interface ArticleSessionData {
  sessionId: string;
  taskId: string;
  assignmentId: string;
  articleTitle: string;
  articleContent: string;
  sourceUrl?: string;
  minReadDurationSeconds: number;
  minScrollPercentage: number;
  accumulatedReadSeconds: number;
  maxScrollPercentage: number;
  remainingReadSeconds: number;
  status: ArticleSessionStatus;
  hasQuiz: boolean;
  quizQuestion?: string;
  quizOptions?: string[];
  quizAnswered: boolean;
  quizAnswerCorrect: boolean;
  quizAttempts: number;
  quizMaxAttempts: number;
  isQualified: boolean;
  expiresAt: string | Date;
  isCompleted?: boolean;
  rewardGranted?: boolean;
}

export interface ArticleSessionProgressPayload {
  sessionId: string;
  scrollPercentage: number;
  appState?: 'active' | 'background' | 'inactive';
  readingDeltaSeconds?: number;
}

export interface ArticleSessionProgressResponse {
  sessionId: string;
  accumulatedReadSeconds: number;
  maxScrollPercentage: number;
  remainingReadSeconds: number;
  isQualified: boolean;
  quizRequired: boolean;
  quizAnswered: boolean;
  quizAnswerCorrect: boolean;
  status: ArticleSessionStatus;
}

export interface ArticleQuizAnswerPayload {
  sessionId: string;
  selectedOptionIndex: number;
}

export interface ArticleQuizAnswerResponse {
  success: boolean;
  correct: boolean;
  message: string;
  remainingAttempts?: number;
  isQualified: boolean;
}

// ============================================================================
// Phase 10.5 App Install / Acquisition Attribution Contract
// ============================================================================

export type AttributionProvider =
  | 'ADVERTISER_DIRECT'
  | 'APPSFLYER'
  | 'ADJUST'
  | 'SINGULAR'
  | 'BRANCH';

export interface AppInstallConversionPostbackPayload {
  clickId: string;
  externalTransactionId: string;
  event: AppInstallConversionEvent;
  packageName: string;
  timestamp: number | string;
  attributionProvider?: AttributionProvider;
}

export interface AppInstallConversionPostbackResponse {
  success: boolean;
  message: string;
  data: {
    completionId: string;
    rewardPoints: number;
    completedAt: string;
    idempotent?: boolean;
  };
}

export interface AppInstallVerificationContext {
  task: {
    id: string;
    campaignId: string;
    category: TaskCategory;
    verificationMethod: VerificationMethod;
    rewardPoints: number;
    totalCap: number;
    completionsCount: number;
    status: string;
    appInstallConfig?: AppInstallConfig;
  };
  assignment: {
    id: string;
    taskId: string;
    userId: string;
    clickId: string;
    status: string;
    assignedAt: Date | string;
    expiresAt: Date | string;
  };
  campaign: {
    id: string;
    status: string;
    webhookSecret?: string;
  };
}

// ============================================================================
// Attendance & Daily Streak Types
// ============================================================================

export interface DailyAttendanceDay {
  day: number;
  points: number;
  usdValue: number;
  isClaimed: boolean;
  isToday: boolean;
  isLocked: boolean;
}

export interface AttendanceStatusResponse {
  enabled?: boolean;
  currentStreak: number;
  claimedToday: boolean;
  dayOfCycle: number;
  cycleDays: DailyAttendanceDay[];
  todayPoints: number;
  todayUsd: number;
  totalCycleReward?: number;
  canClaim: boolean;
  serverDateIst?: string;
  nextResetAtIst?: string;
}

// ============================================================================
// Sponsored Banners
// ============================================================================

export type BannerPlacement = 'HOME_CAROUSEL' | 'HOME_SPONSORED' | 'OFFERS_BANNER';
export type BannerMediaType = 'IMAGE' | 'VIDEO';
export type BannerDestinationType =
  | 'NONE'
  | 'OFFER'
  | 'CATEGORY'
  | 'INTERNAL_SCREEN'
  | 'EXTERNAL_URL'
  | 'CAMPAIGN_DETAIL';
export type BannerStatus = 'DRAFT' | 'PUBLISHED' | 'PAUSED';
export type BannerCropFocus = 'center' | 'top' | 'bottom';

export interface SponsoredBannerItem {
  id: string;
  title: string;
  campaignName?: string;
  companyName?: string;
  sponsorName: string;
  imageUrl: string;
  mediaUrl?: string;
  mediaType?: BannerMediaType;
  logoUrl?: string;
  headline?: string;
  description?: string;
  hideOverlayText?: boolean;
  cropFocus?: BannerCropFocus;
  isVerifiedPartner?: boolean;
  placements?: BannerPlacement[];
  destinationType?: BannerDestinationType;
  targetOfferId?: string;
  targetCategory?: string;
  targetScreen?: string;
  destinationUrl?: string;
  detailPhotoUrl?: string;
  detailDescription?: string;
  detailCtaText?: string;
  ctaText?: string;
  status?: BannerStatus;
  active: boolean;
  displayOrder: number;
  startDate?: string;
  endDate?: string;
  clicksCount?: number;
  impressionsCount?: number;
  createdAt: string;
}

// ============================================================================
// Play & Earn Activities (Spin, Scratch, Puzzle, Quiz)
// ============================================================================

export type PlayEarnActivityType = 'SPIN_WHEEL' | 'SCRATCH_CARD' | 'NUMBER_PUZZLE' | 'QUIZ';

export interface PlayEarnActivityInfo {
  activityType: PlayEarnActivityType;
  title: string;
  description: string;
  icon: string;
  dailyLimit: number;
  attemptsUsedToday: number;
  attemptsRemainingToday: number;
  minPoints: number;
  maxPoints: number;
  enabled: boolean;
  spinSegments?: number[];
  latestAttempt?: {
    pointsAwarded: number;
    usdValue: number;
    status: string;
    metadata?: Record<string, any>;
    createdAt: string | Date;
  } | null;
}

export interface PlayEarnSpinResult {
  segmentIndex: number;
  pointsAwarded: number;
  usdValue: number;
  message: string;
  remainingAttempts: number;
}

export interface PlayEarnScratchCard {
  cardId: string;
  revealedPoints: number;
  usdValue: number;
  isRevealed: boolean;
  remainingAttempts: number;
}

export interface SlidingPuzzleQuestion {
  initialBoard: number[]; // 3x3 tiles, 0 = empty space
  targetBoard: number[]; // [1, 2, 3, 4, 5, 6, 7, 8, 0]
  timeLimitSeconds: number;
  rewardPoints: number;
}

export interface PlayEarnQuizQuestion {
  id: string;
  question: string;
  options: string[];
  rewardPoints: number;
}

// ============================================================================
// Video Wall & Content Types
// ============================================================================

export interface VideoContentItem {
  id: string;
  title: string;
  thumbnailUrl: string;
  videoUrl: string;
  category: string;
  durationSeconds: number;
  instructions: string[];
  rewardPoints: number;
  usdValue: number;
  isRewardBearing: boolean;
  isPublished: boolean;
  displayOrder: number;
  createdAt: string;
}

// ============================================================================
// Shopping Cashback & Merchant Types
// ============================================================================

export interface ShoppingMerchantItem {
  id: string;
  name: string;
  logoUrl: string;
  description: string;
  destinationUrl: string;
  cashbackTerms: string;
  featuredBadge?: string;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
}

export type CashbackClaimStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface CashbackClaimItem {
  id: string;
  userId: string;
  merchantId: string;
  merchantName: string;
  merchantLogo?: string;
  orderId: string;
  orderAmount: number;
  currency: string;
  claimedPoints: number;
  approvedPoints?: number;
  proofFileId?: string;
  proofUrl?: string;
  notes?: string;
  status: CashbackClaimStatus;
  rejectionReason?: string;
  adminReviewNotes?: string;
  reviewedAt?: string;
  createdAt: string;
}

// ============================================================================
// Privacy-Masked Leaderboard Types
// ============================================================================

export interface ReferralLeaderboardEntry {
  rank: number;
  maskedName: string;
  maskedIdentifier: string;
  directReferralsCount: number;
  totalEarnedPoints: number;
  totalEarnedUsd: number;
}


