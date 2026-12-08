import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  RANK_TIERS,
  PROPOSED_INCOME_LEVELS,
  PROPOSED_INCOME_TOTAL_PERCENTAGE,
  evaluateRankTier,
  evaluateAllRanks,
  RankKey,
} from '@adpayon/shared';

describe('Rank Achievement System & Proposed 8-Level Income Plan', () => {
  it('1. Proposed 8-level income schedule sums to exactly 60% and is pending approval', () => {
    assert.equal(PROPOSED_INCOME_LEVELS.length, 8);
    const expected = [20, 10, 8, 6, 5, 4, 3, 4];
    PROPOSED_INCOME_LEVELS.forEach((lvl, idx) => {
      assert.equal(lvl.level, idx + 1);
      assert.equal(lvl.percentage, expected[idx]);
      assert.equal(lvl.status, 'PENDING_POLICY_APPROVAL');
    });
    const sum = PROPOSED_INCOME_LEVELS.reduce((acc, l) => acc + l.percentage, 0);
    assert.equal(sum, PROPOSED_INCOME_TOTAL_PERCENTAGE);
    assert.equal(sum, 60);
  });

  it('2. Boundary test: immediately below vs exactly at each of the 8 rank thresholds', () => {
    const fullTeamRanks: Partial<Record<RankKey, number>> = {
      SILVER: 2000,
      GOLD: 800,
      PLATINUM: 80,
      DIAMOND: 16,
      CROWN_DIAMOND: 4,
      AMBASSADOR: 2,
      ROYAL_AMBASSADOR: 1,
    };

    for (const tier of RANK_TIERS) {
      // Exactly at threshold
      const exactResult = evaluateRankTier(tier, {
        directCount: tier.directJoiningRequired,
        totalTeamCount: tier.totalTeamRequired,
        totalIncome: tier.totalIncomeThreshold,
        incomeBasisApproved: true,
        teamRankCounts: fullTeamRanks,
      });
      assert.equal(exactResult.allRequirementsMet, true, `${tier.key} should qualify at exact threshold`);

      // Immediately below direct joining threshold
      const belowDirect = evaluateRankTier(tier, {
        directCount: tier.directJoiningRequired - 1,
        totalTeamCount: tier.totalTeamRequired,
        totalIncome: tier.totalIncomeThreshold,
        incomeBasisApproved: true,
        teamRankCounts: fullTeamRanks,
      });
      assert.equal(belowDirect.directMet, false, `${tier.key} should fail 1 below direct threshold`);
      assert.equal(belowDirect.directRemaining, 1);
      assert.equal(belowDirect.allRequirementsMet, false);

      // Immediately below total team threshold
      const belowTeam = evaluateRankTier(tier, {
        directCount: tier.directJoiningRequired,
        totalTeamCount: tier.totalTeamRequired - 1,
        totalIncome: tier.totalIncomeThreshold,
        incomeBasisApproved: true,
        teamRankCounts: fullTeamRanks,
      });
      assert.equal(belowTeam.teamMet, false, `${tier.key} should fail 1 below team threshold`);
      assert.equal(belowTeam.teamRemaining, 1);
      assert.equal(belowTeam.allRequirementsMet, false);

      // Immediately below income threshold when income basis is approved
      const belowIncome = evaluateRankTier(tier, {
        directCount: tier.directJoiningRequired,
        totalTeamCount: tier.totalTeamRequired,
        totalIncome: tier.totalIncomeThreshold - 1,
        incomeBasisApproved: true,
        teamRankCounts: fullTeamRanks,
      });
      assert.equal(belowIncome.incomeMet, false, `${tier.key} should fail 1 below income threshold`);
      assert.equal(belowIncome.incomeRemaining, 1);
      assert.equal(belowIncome.allRequirementsMet, false);
    }
  });

  it('3. Income threshold stays null/pending when incomeBasisApproved is false', () => {
    const silver = RANK_TIERS[0];
    const res = evaluateRankTier(silver, {
      directCount: 100,
      totalTeamCount: 500,
      totalIncome: null,
      incomeBasisApproved: false,
      teamRankCounts: {},
    });
    assert.equal(res.incomeMet, null);
    assert.equal(res.incomeRemaining, null);
    assert.equal(res.directMet, true);
    assert.equal(res.teamMet, true);
  });

  it('4. Evaluates highestQualifiedRank and nextRank using controlled aggregate fixture (2M team)', () => {
    const res = evaluateAllRanks({
      directCount: 500,
      totalTeamCount: 2_000_000,
      totalIncome: 20_000_000,
      incomeBasisApproved: true,
      teamRankCounts: {
        SILVER: 2000,
        GOLD: 800,
        PLATINUM: 80,
        DIAMOND: 16,
        CROWN_DIAMOND: 4,
        AMBASSADOR: 2,
        ROYAL_AMBASSADOR: 1,
      },
    });
    assert.equal(res.highestQualifiedRank, 'CHAMPION');
    assert.equal(res.nextRank, null);
  });
});
