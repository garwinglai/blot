/** What the daily budget brings in at the goal cost, and where that sits against learning. Pure. */
import { LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/priceCampaign";
import { count, para, plural } from "./docFormat";

export const BUDGET_MARKER = "{{budget}}";

export function renderBudgetBlock(ctx) {
  if (!ctx) return "";
  const { strategy, math, money, noun } = ctx;
  if (math.weekly_results == null && math.results_over_window == null) return "";
  const brings = [
    math.weekly_results != null ? `about ${count(math.weekly_results)} ${plural(noun, math.weekly_results)} a week` : null,
    math.results_over_window != null ? `roughly ${count(math.results_over_window)} over the first ${strategy.duration_days} days` : null,
  ].filter(Boolean).join(", ");
  const learning = math.learning_floor_daily_cents
    ? math.clears_learning
      ? `That clears the ${LEARNING_EVENTS_PER_WEEK} a week Meta needs to finish learning, so it can settle on who to show the ads to`
      : `Meta needs ${LEARNING_EVENTS_PER_WEEK} a week to finish learning, about ${money(math.learning_floor_daily_cents)} a day, so this runs learning-limited the whole way: cost per ${noun} will swing and settle slowly`
    : null;
  return para(`At ${money(strategy.daily_budget_cents)} a day that is ${brings}`, learning);
}
