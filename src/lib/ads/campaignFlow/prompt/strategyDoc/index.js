/**
 * The strategy document, drawn from the strategy on record so the numbers, ads and plan
 * the owner reads are the ones recorded.
 *
 * The first proposal is the whole document, assembled here in a fixed order with Blot's
 * own words taken from what it recorded (renderStrategyDocument). A revision is Blot's
 * reply with a marker for each section the change moved, each replaced with that section,
 * heading included, on the stream and in the saved message (strategyDocBlocks). Pure.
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
import { renderFindingsBlock, renderFixBlock, renderStillOpenBlock } from "./proseBlocks";
import { clean, join } from "./docFormat";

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

/** The whole first proposal, ending with the button that agrees it. Empty without a strategy. */
export function renderStrategyDocument(ctx, { goButton = null } = {}) {
  if (!ctx?.strategy) return "";
  return join(
    clean(ctx.strategy.opening),
    renderSummaryBlock(ctx),
    renderFindingsBlock(ctx),
    renderGoalCostBlock(ctx),
    renderBudgetBlock(ctx),
    clean(ctx.strategy.tradeoffs),
    renderTestBlock(ctx),
    renderBuyerBlock(ctx),
    renderAdsBlock(ctx),
    renderSettingsBlock(ctx),
    renderWatchPlanBlock(ctx),
    renderFixBlock(ctx),
    renderStillOpenBlock(ctx),
    renderNextStepsBlock(ctx),
    goButton,
  );
}

/** Each marker with its renderer, reading the context when the marker lands. */
export function strategyDocBlocks(readContext) {
  return BLOCKS.map(([marker, render]) => ({ marker, render: () => render(readContext()) }));
}
