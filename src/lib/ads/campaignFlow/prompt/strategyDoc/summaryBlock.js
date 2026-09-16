/** The plan in four numbers, as cards at the top of the strategy. Pure. */
import { count, fence, plural } from "./docFormat";

export const SUMMARY_MARKER = "{{summary}}";

export const OBJECTIVE_LABEL = { LEADS: "Leads", SALES: "Sales", TRAFFIC: "Website visits", AWARENESS: "Awareness", ENGAGEMENT: "Engagement" };

export const GOAL_FROM = {
  account_delivery: "From your own ads' results",
  past_campaigns: "From your past campaigns",
  category_estimate: "From benchmark reports",
  owner_stated: "The figure you gave me",
};

export function destination(ctx) {
  const { strategy, site } = ctx;
  if (strategy.objective === "LEADS" && strategy.lead_destination === "INSTANT_FORM") return "A form inside Facebook and Instagram";
  if (["LEADS", "SALES", "TRAFFIC"].includes(strategy.objective)) return site ? `Your website, ${site}` : "Your website";
  return null;
}

export function renderSummaryBlock(ctx) {
  if (!ctx) return "";
  const { strategy, math, money, noun } = ctx;
  const goal = math.goal_cost_cents || strategy.goal_cost_per_result_cents;
  const results = math.results_over_window;
  const items = [
    { label: "Campaign type", value: OBJECTIVE_LABEL[strategy.objective] || strategy.objective, note: destination(ctx) },
    { label: "Daily budget", value: money(strategy.daily_budget_cents), note: strategy.budget_origin === "owner_stated" ? "The amount you set" : "What I recommend" },
    goal ? { label: "Goal cost", value: `${money(goal)} per ${noun}`, note: GOAL_FROM[strategy.goal_cost_basis] || null } : null,
    {
      label: `First ${strategy.duration_days} days`,
      value: results != null ? `About ${count(results)} ${plural(noun, results)}` : `${strategy.duration_days} days`,
      note: "Keeps running after that, with no end date",
    },
  ].filter(Boolean);
  return fence("stats", { items });
}
