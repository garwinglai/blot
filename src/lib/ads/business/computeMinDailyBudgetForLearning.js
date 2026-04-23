/**
 * Min daily budget for Meta's learning phase.
 *
 *   min_daily_budget_cents = ceil((target_cpa_cents × events_per_week) / 7)
 *
 * FACT: Meta's learning phase requires ~50 conversion events per ad set per
 * 7 days to exit and move to stable delivery. Below this, CPAs run 20–50%
 * high and performance is unreliable.
 *
 * Already implemented in ../mathHelpers.js; re-exported here under the Phase
 * 2 naming convention so every math primitive lives under a predictable file
 * path. Single source of truth stays mathHelpers.
 *
 * Pure function. No I/O. No external calls.
 */

export { calculateMinBudgetForLearning as computeMinDailyBudgetForLearning } from "./mathHelpers";
