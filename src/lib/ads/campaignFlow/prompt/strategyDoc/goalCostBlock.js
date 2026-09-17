/**
 * How the goal cost was set: what each piece of evidence says one result costs, drawn as
 * bars with the goal marked on them, then Blot's reason and the pages the benchmark came
 * from. The one graphic in the document. Pure.
 */
import { clean, count, fence, host, join, plural } from "./docFormat";

export const GOAL_COST_MARKER = "{{goal_cost}}";

function evidenceRows({ strategy, sections, option, money, noun }) {
  const delivery = sections.account?.delivery;
  const past = (sections.account?.past?.by_objective || []).find((o) => o.objective === strategy.objective);
  const projected = option?.projected;
  return [
    delivery?.cost_per_ad_attributed_result_cents > 0 ? {
      label: "Your ads so far",
      cents: delivery.cost_per_ad_attributed_result_cents,
      display: money(delivery.cost_per_ad_attributed_result_cents),
      note: `${count(delivery.ad_attributed_results)} ${plural("result", delivery.ad_attributed_results)} from ${delivery.spend_display} spent`,
    } : null,
    past?.cost_per_result_cents > 0 ? {
      label: "Your past campaigns",
      cents: past.cost_per_result_cents,
      display: past.cost_per_result_display,
      note: `${count(past.results)} ${plural(noun, past.results)} from ${past.spend_display} spent`,
    } : null,
    projected?.cents > 0 ? {
      label: projected.estimate_basis === "recalled" ? "Benchmark estimate" : "Benchmark reports",
      cents: projected.cents,
      display: money(projected.cents),
      low_cents: projected.range?.low || null,
      high_cents: projected.range?.high || null,
      note: [
        projected.range?.low ? `Range ${money(projected.range.low)} to ${money(projected.range.high)}` : null,
        projected.estimate_basis === "recalled" ? "from memory, because no report backed it" : null,
      ].filter(Boolean).join(", "),
    } : null,
  ].filter(Boolean);
}

/** One link per site the benchmark was read from, so the owner can check it. */
function sources(option) {
  if (option?.projected?.estimate_basis !== "searched") return [];
  const seen = new Map();
  Object.values(option.projected.sources || {}).flat().forEach((s) => {
    const h = host(s?.url);
    if (h && !seen.has(h)) seen.set(h, s.url);
  });
  return [...seen].map(([text, url]) => ({ text, url }));
}

export function renderGoalCostBlock(ctx) {
  if (!ctx) return "";
  const { strategy, math, money, noun } = ctx;
  const goal = math.goal_cost_cents || strategy.goal_cost_per_result_cents;
  if (!goal) return "";
  const lines = [
    { label: "Goal", cents: goal, display: money(goal) },
    math.break_even_per_result_cents > 0 ? { label: "Break-even", cents: math.break_even_per_result_cents, display: money(math.break_even_per_result_cents) } : null,
  ].filter(Boolean);
  const rows = evidenceRows(ctx);
  return join(
    rows.length
      ? fence("bars", { title: "The goal, and what it rests on", unit: `Cost per ${noun}`, rows, lines, sources: sources(ctx.option) })
      : `The goal is ${money(goal)} a ${noun}.`,
    clean(strategy.goal_cost_why),
  );
}
