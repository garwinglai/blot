/** The plan in four numbers, as a two-column run at the top of the strategy. Pure. */
import { count, fence, plural } from "./docFormat";

export const SUMMARY_MARKER = "{{summary}}";

export const OBJECTIVE_LABEL = { LEADS: "Leads", SALES: "Sales", TRAFFIC: "Website visits", AWARENESS: "Awareness", ENGAGEMENT: "Engagement" };

export const GOAL_FROM = {
  account_delivery: "your own ads' results",
  past_campaigns: "your past campaigns",
  category_estimate: "benchmark reports",
  owner_stated: "the figure you gave me",
};

/** Where the result happens, in the words the owner would use for it. */
export function destination(ctx) {
  const { strategy, site } = ctx;
  if (strategy.objective === "LEADS" && strategy.lead_destination === "INSTANT_FORM") return "a form inside Facebook and Instagram";
  if (["LEADS", "SALES", "TRAFFIC"].includes(strategy.objective)) return site ? `your website, ${site}` : "your website";
  return null;
}

export function renderSummaryBlock(ctx) {
  if (!ctx) return "";
  const { strategy, math, money, noun } = ctx;
  const goal = math.goal_cost_cents || strategy.goal_cost_per_result_cents;
  const results = math.results_over_window;
  const where = destination(ctx);
  const items = [
    { label: "Campaign", value: `${OBJECTIVE_LABEL[strategy.objective] || strategy.objective}${where ? `, to ${where}` : ""}` },
    { label: "Budget", value: `${money(strategy.daily_budget_cents)} a day` },
    goal ? { label: "Goal", value: `${money(goal)} a ${noun}` } : null,
    { label: `First ${strategy.duration_days} days`, value: results != null ? `About ${count(results)} ${plural(noun, results)}` : "No end date" },
  ].filter(Boolean);
  return fence("runs", { items });
}
