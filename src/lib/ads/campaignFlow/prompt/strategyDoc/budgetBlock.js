/** What the daily budget brings in at the goal cost, and how that sits against Meta's learning phase. Pure. */
import { LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/priceCampaign";
import { count, fence, heading, join, plural } from "./docFormat";

export const BUDGET_MARKER = "{{budget}}";

export function renderBudgetBlock(ctx) {
  if (!ctx) return "";
  const { strategy, math, money, noun } = ctx;
  const Noun = `${noun[0].toUpperCase()}${noun.slice(1)}s`;
  const days = strategy.duration_days;
  const rows = [
    math.weekly_results != null ? { label: `${Noun} a week at the goal cost`, value: `About ${count(math.weekly_results)}` } : null,
    math.results_over_window != null ? { label: `${Noun} in the first ${days} days`, value: `About ${count(math.results_over_window)}` } : null,
    math.learning_floor_daily_cents ? {
      label: "Meta's learning phase",
      value: `Needs about ${LEARNING_EVENTS_PER_WEEK} ${plural(noun, LEARNING_EVENTS_PER_WEEK)} a week, which takes about ${money(math.learning_floor_daily_cents)} a day`,
      note: math.clears_learning
        ? "This budget gets there, so Meta can settle on who to show the ads to."
        : "This budget stays under it, so costs will move around more while Meta keeps learning.",
    } : null,
  ].filter(Boolean);
  if (!rows.length) return "";
  return join(heading(`What ${money(strategy.daily_budget_cents)} a day can do`), fence("facts", { rows }));
}
