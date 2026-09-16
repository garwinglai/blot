/**
 * The strategy document's sections Blot places by marker. Each marker is replaced with a
 * section drawn from the strategy on record, heading included, on the stream and in the
 * saved message, so the numbers, ads and plan the owner reads are the ones recorded.
 * Blot writes the reasoning around them. Pure.
 */
import { ADS_MARKER, renderAdsBlock } from "../renderAdsBlock";
import { WATCH_PLAN_MARKER, renderWatchPlanBlock } from "../renderWatchPlanBlock";
import { SUMMARY_MARKER, renderSummaryBlock } from "./summaryBlock";
import { GOAL_COST_MARKER, renderGoalCostBlock } from "./goalCostBlock";
import { BUDGET_MARKER, renderBudgetBlock } from "./budgetBlock";
import { TEST_MARKER, renderTestBlock } from "./testBlock";
import { BUYER_MARKER, renderBuyerBlock } from "./buyerBlock";
import { SETTINGS_MARKER, renderSettingsBlock } from "./settingsBlock";
import { NEXT_STEPS_MARKER, renderNextStepsBlock } from "./nextStepsBlock";

export { strategyDocContext } from "./docContext";
export {
  ADS_MARKER, WATCH_PLAN_MARKER, SUMMARY_MARKER, GOAL_COST_MARKER, BUDGET_MARKER, TEST_MARKER, BUYER_MARKER, SETTINGS_MARKER, NEXT_STEPS_MARKER,
};

const BLOCKS = [
  [SUMMARY_MARKER, renderSummaryBlock],
  [GOAL_COST_MARKER, renderGoalCostBlock],
  [BUDGET_MARKER, renderBudgetBlock],
  [TEST_MARKER, renderTestBlock],
  [BUYER_MARKER, renderBuyerBlock],
  [ADS_MARKER, renderAdsBlock],
  [SETTINGS_MARKER, renderSettingsBlock],
  [WATCH_PLAN_MARKER, renderWatchPlanBlock],
  [NEXT_STEPS_MARKER, renderNextStepsBlock],
];

/** Each marker with its renderer, reading the context when the marker lands. */
export function strategyDocBlocks(readContext) {
  return BLOCKS.map(([marker, render]) => ({ marker, render: () => render(readContext()) }));
}
