/**
 * Ad-set-level performance evaluator — compares ad sets within the testing campaign.
 * Determines which audience/targeting combos are winning, losing, or expired.
 * Pure function. No DB calls.
 */

import { isTestReady, TESTING_RULES } from "@/playbooks/testingMethodologyPlaybook";
import { chiSquareTest, hasSignificantWinner } from "@/playbooks/statisticalSignificancePlaybook";
import { STRUCTURE_RULES } from "@/playbooks/campaignStructurePlaybook";

/**
 * Evaluate ad sets within the testing campaign.
 * @param {{ adSets: Array<{ id, impressions, conversions, ctr, cpa_cents, days_running }>, profileData?: object }} params
 * @returns {{ winners: Array, losers: Array, expired: Array, notReady: Array }}
 */
export function evaluateAdSets({ adSets, profileData = {} }) {
  if (!adSets || adSets.length < 2) {
    return { winners: [], losers: [], expired: [], notReady: adSets || [] };
  }

  const winners = [];
  const losers = [];
  const expired = [];
  const notReady = [];

  // Categorize by readiness
  for (const adSet of adSets) {
    const readiness = isTestReady(adSet.impressions, adSet.conversions, adSet.days_running);
    if (!readiness.ready) {
      if (adSet.days_running >= TESTING_RULES.MAX_DAYS) {
        expired.push({ ...adSet, reason: `Expired after ${adSet.days_running} days without enough data` });
      } else {
        notReady.push({ ...adSet, reason: readiness.reason });
      }
    }
  }

  const ready = adSets.filter((as) => {
    const r = isTestReady(as.impressions, as.conversions, as.days_running);
    return r.ready;
  });

  if (ready.length < 2) return { winners, losers, expired, notReady };

  // Sort by conversion rate descending
  const sorted = [...ready].sort((a, b) => {
    const rateA = a.impressions > 0 ? a.conversions / a.impressions : 0;
    const rateB = b.impressions > 0 ? b.conversions / b.impressions : 0;
    return rateB - rateA;
  });

  const best = sorted[0];

  for (const adSet of sorted.slice(1)) {
    const result = chiSquareTest(adSet.conversions, adSet.impressions, best.conversions, best.impressions);
    if (hasSignificantWinner(result) && result.outperformancePct > 0) {
      losers.push({
        ...adSet,
        chiSquareResult: result,
        reason: `${Math.abs(result.outperformancePct).toFixed(0)}% worse — recommend kill + replace with new angle`,
      });
    }
  }

  // Mark expired tests past MAX_DAYS with no significance
  for (const adSet of ready) {
    if (adSet.days_running >= TESTING_RULES.MAX_DAYS && !losers.find((l) => l.id === adSet.id)) {
      const bestResult = chiSquareTest(adSet.conversions, adSet.impressions, best.conversions, best.impressions);
      if (!hasSignificantWinner(bestResult)) {
        expired.push({ ...adSet, chiSquareResult: bestResult, reason: `No significant winner after ${adSet.days_running} days` });
      }
    }
  }

  if (losers.length > 0) {
    winners.push({
      ...best,
      reason: `Top performer — promote to scaling campaign`,
      preservePostId: STRUCTURE_RULES.WINNER_PRESERVE_POST_ID,
    });
  }

  return { winners, losers, expired, notReady };
}
