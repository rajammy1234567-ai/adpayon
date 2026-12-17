export type RankKey =
  | 'SILVER'
  | 'GOLD'
  | 'PLATINUM'
  | 'DIAMOND'
  | 'CROWN_DIAMOND'
  | 'AMBASSADOR'
  | 'ROYAL_AMBASSADOR'
  | 'CHAMPION';

export type PolicyApprovalStatus = 'PENDING_POLICY_APPROVAL' | 'APPROVED' | 'DISABLED';

export interface ProposedIncomeLevel {
  level: number;
  percentage: number;
  status: PolicyApprovalStatus;
}

export const PROPOSED_INCOME_LEVELS: readonly ProposedIncomeLevel[] = [
  { level: 1, percentage: 20, status: 'PENDING_POLICY_APPROVAL' },
  { level: 2, percentage: 10, status: 'PENDING_POLICY_APPROVAL' },
  { level: 3, percentage: 8, status: 'PENDING_POLICY_APPROVAL' },
  { level: 4, percentage: 6, status: 'PENDING_POLICY_APPROVAL' },
  { level: 5, percentage: 5, status: 'PENDING_POLICY_APPROVAL' },
  { level: 6, percentage: 4, status: 'PENDING_POLICY_APPROVAL' },
  { level: 7, percentage: 3, status: 'PENDING_POLICY_APPROVAL' },
  { level: 8, percentage: 4, status: 'PENDING_POLICY_APPROVAL' },
] as const;

export const PROPOSED_INCOME_TOTAL_PERCENTAGE = 60;

export const RANK_POLICY_AMBIGUITIES: readonly string[] = [
  'The Income Tiers document does not explicitly define the currency or calculation basis of Total Income.',
  'The column titled Fix Income Per Month contains team-rank requirements rather than monetary amounts.',
  'The Rewards document contains proposed monthly USD amounts and notes that some transcribed values may require verification.',
  'The Crown Diamond reward combination (Thar + iPhone / MacBook) is ambiguous.',
];

export interface RankTierDefinition {
  order: number;
  key: RankKey;
  name: string;
  totalIncomeThreshold: number;
  directJoiningRequired: number;
  totalTeamRequired: number;
  teamRankRequirements: Partial<Record<RankKey, number>>;
  proposedReward: string;
  proposedMonthlyUsd: number;
  policyStatus: PolicyApprovalStatus;
  badgeColor: string;
}

export const RANK_TIERS: readonly RankTierDefinition[] = [
  {
    order: 1,
    key: 'SILVER',
    name: 'Silver',
    totalIncomeThreshold: 20_000,
    directJoiningRequired: 100,
    totalTeamRequired: 500,
    teamRankRequirements: {},
    proposedReward: 'Android Mobile',
    proposedMonthlyUsd: 50,
    policyStatus: 'PENDING_POLICY_APPROVAL',
    badgeColor: '#94A3B8',
  },
  {
    order: 2,
    key: 'GOLD',
    name: 'Gold',
    totalIncomeThreshold: 150_000,
    directJoiningRequired: 150,
    totalTeamRequired: 2_000,
    teamRankRequirements: { SILVER: 2 },
    proposedReward: 'MacBook',
    proposedMonthlyUsd: 150,
    policyStatus: 'PENDING_POLICY_APPROVAL',
    badgeColor: '#F59E0B',
  },
  {
    order: 3,
    key: 'PLATINUM',
    name: 'Platinum',
    totalIncomeThreshold: 500_000,
    directJoiningRequired: 200,
    totalTeamRequired: 10_000,
    teamRankRequirements: { SILVER: 10, GOLD: 4 },
    proposedReward: 'Alto Car',
    proposedMonthlyUsd: 750,
    policyStatus: 'PENDING_POLICY_APPROVAL',
    badgeColor: '#38BDF8',
  },
  {
    order: 4,
    key: 'DIAMOND',
    name: 'Diamond',
    totalIncomeThreshold: 1_000_000,
    directJoiningRequired: 250,
    totalTeamRequired: 100_000,
    teamRankRequirements: { SILVER: 100, GOLD: 50, PLATINUM: 5 },
    proposedReward: 'Maruti Dzire + MacBook',
    proposedMonthlyUsd: 2_000,
    policyStatus: 'PENDING_POLICY_APPROVAL',
    badgeColor: '#60A5FA',
  },
  {
    order: 5,
    key: 'CROWN_DIAMOND',
    name: 'Crown Diamond',
    totalIncomeThreshold: 2_500_000,
    directJoiningRequired: 300,
    totalTeamRequired: 250_000,
    teamRankRequirements: { SILVER: 200, GOLD: 100, PLATINUM: 10, DIAMOND: 2 },
    proposedReward: 'Thar + iPhone / MacBook',
    proposedMonthlyUsd: 3_500,
    policyStatus: 'PENDING_POLICY_APPROVAL',
    badgeColor: '#A78BFA',
  },
  {
    order: 6,
    key: 'AMBASSADOR',
    name: 'Ambassador',
    totalIncomeThreshold: 5_000_000,
    directJoiningRequired: 350,
    totalTeamRequired: 500_000,
    teamRankRequirements: {
      SILVER: 500,
      GOLD: 200,
      PLATINUM: 20,
      DIAMOND: 4,
      CROWN_DIAMOND: 1,
    },
    proposedReward: 'Fortuner Car',
    proposedMonthlyUsd: 6_000,
    policyStatus: 'PENDING_POLICY_APPROVAL',
    badgeColor: '#F472B6',
  },
  {
    order: 7,
    key: 'ROYAL_AMBASSADOR',
    name: 'Royal Ambassador',
    totalIncomeThreshold: 10_000_000,
    directJoiningRequired: 400,
    totalTeamRequired: 1_000_000,
    teamRankRequirements: {
      SILVER: 1_000,
      GOLD: 400,
      PLATINUM: 40,
      DIAMOND: 8,
      CROWN_DIAMOND: 2,
      AMBASSADOR: 1,
    },
    proposedReward: 'Defender SUV',
    proposedMonthlyUsd: 9_000,
    policyStatus: 'PENDING_POLICY_APPROVAL',
    badgeColor: '#FB7185',
  },
  {
    order: 8,
    key: 'CHAMPION',
    name: 'Champion',
    totalIncomeThreshold: 20_000_000,
    directJoiningRequired: 500,
    totalTeamRequired: 2_000_000,
    teamRankRequirements: {
      SILVER: 2_000,
      GOLD: 800,
      PLATINUM: 80,
      DIAMOND: 16,
      CROWN_DIAMOND: 4,
      AMBASSADOR: 2,
      ROYAL_AMBASSADOR: 1,
    },
    proposedReward: 'Defender SUV + Villa',
    proposedMonthlyUsd: 15_000,
    policyStatus: 'PENDING_POLICY_APPROVAL',
    badgeColor: '#FACC15',
  },
] as const;

export interface RankEvaluationInput {
  directCount: number;
  totalTeamCount: number;
  totalIncome: number | null;
  incomeBasisApproved: boolean;
  teamRankCounts: Partial<Record<RankKey, number>>;
}

export interface RankTierEvaluation {
  key: RankKey;
  name: string;
  order: number;
  directMet: boolean;
  directRemaining: number;
  teamMet: boolean;
  teamRemaining: number;
  incomeMet: boolean | null;
  incomeRemaining: number | null;
  teamRankRequirementsMet: boolean;
  teamRankDetails: Array<{
    rankKey: RankKey;
    required: number;
    actual: number;
    met: boolean;
    remaining: number;
  }>;
  allRequirementsMet: boolean;
}

export function evaluateRankTier(
  tier: RankTierDefinition,
  input: RankEvaluationInput
): RankTierEvaluation {
  const directMet = input.directCount >= tier.directJoiningRequired;
  const directRemaining = Math.max(0, tier.directJoiningRequired - input.directCount);

  const teamMet = input.totalTeamCount >= tier.totalTeamRequired;
  const teamRemaining = Math.max(0, tier.totalTeamRequired - input.totalTeamCount);

  const incomeMet =
    input.incomeBasisApproved && input.totalIncome !== null
      ? input.totalIncome >= tier.totalIncomeThreshold
      : null;
  const incomeRemaining =
    input.incomeBasisApproved && input.totalIncome !== null
      ? Math.max(0, tier.totalIncomeThreshold - input.totalIncome)
      : null;

  const teamRankDetails = (Object.entries(tier.teamRankRequirements || {}) as Array<[RankKey, number]>).map(
    ([rankKey, required]) => {
      const actual = input.teamRankCounts[rankKey] ?? 0;
      return {
        rankKey,
        required,
        actual,
        met: actual >= required,
        remaining: Math.max(0, required - actual),
      };
    }
  );

  const teamRankRequirementsMet = teamRankDetails.every((d) => d.met);
  const allRequirementsMet =
    directMet &&
    teamMet &&
    teamRankRequirementsMet &&
    (incomeMet === null ? true : incomeMet);

  return {
    key: tier.key,
    name: tier.name,
    order: tier.order,
    directMet,
    directRemaining,
    teamMet,
    teamRemaining,
    incomeMet,
    incomeRemaining,
    teamRankRequirementsMet,
    teamRankDetails,
    allRequirementsMet,
  };
}

export function evaluateAllRanks(
  input: RankEvaluationInput,
  tiers: readonly RankTierDefinition[] = RANK_TIERS
): {
  highestQualifiedRank: RankKey | null;
  nextRank: RankKey | null;
  evaluations: RankTierEvaluation[];
} {
  const evaluations = tiers.map((tier) => evaluateRankTier(tier, input));
  let highestQualifiedRank: RankKey | null = null;
  for (const ev of evaluations) {
    if (ev.allRequirementsMet) {
      highestQualifiedRank = ev.key;
    } else {
      break;
    }
  }
  const nextEval = evaluations.find((ev) => !ev.allRequirementsMet) ?? null;
  return {
    highestQualifiedRank,
    nextRank: nextEval ? nextEval.key : null,
    evaluations,
  };
}
