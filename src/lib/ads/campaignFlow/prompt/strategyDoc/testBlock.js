/** What the test compares, how a winner is picked, and how much data each side gets. Pure. */
import { RESULTS_TO_CALL, VIEWS_TO_COMPARE } from "../../research/testReads";
import { clean, count, fence, heading, join, plural } from "./docFormat";

export const TEST_MARKER = "{{test}}";

function compared(strategy, math) {
  const compares = strategy.test_plan?.compares;
  if (compares === "angles") {
    const perAngle = Math.round(math.ad_count / math.angle_count);
    const even = perAngle * math.angle_count === math.ad_count;
    return { side: "angle", text: `${math.angle_count} angles${even ? `, ${perAngle} ${plural("ad", perAngle)} each` : ` across ${math.ad_count} ads`}` };
  }
  if (compares === "ads") return { side: "ad", text: `${math.ad_count} ads against each other` };
  return { side: null, text: null };
}

function judging({ strategy, noun }, side) {
  const results = `${RESULTS_TO_CALL} ${noun}s`;
  if (!side) return `A first read of what a ${noun} really costs, once there are about ${results}`;
  const onCost = `by cost per ${noun}, once each ${side} has about ${results}`;
  return strategy.test_plan?.judged_on === "views_then_results"
    ? `First by click rate, once each ${side} has about ${count(VIEWS_TO_COMPARE)} views. Then ${onCost}`
    : `${onCost[0].toUpperCase()}${onCost.slice(1)}`;
}

export function renderTestBlock(ctx) {
  const plan = ctx?.strategy?.test_plan;
  if (!plan) return "";
  const { strategy, math, noun } = ctx;
  const { side, text } = compared(strategy, math);
  const days = strategy.duration_days;
  const each = side && (math.views_per_side || math.results_per_side != null)
    ? [math.views_per_side ? `about ${count(math.views_per_side)} views` : null, math.results_per_side != null ? `about ${count(math.results_per_side)} ${plural(noun, math.results_per_side)}` : null].filter(Boolean).join(" and ")
    : null;
  // Short of what a call needs, the window says so, because the call waits for the data rather than the date.
  const viewsShort = strategy.test_plan?.judged_on === "views_then_results" && math.views_per_side != null && math.views_per_side < VIEWS_TO_COMPARE;
  const resultsShort = math.results_per_side != null && math.results_per_side < RESULTS_TO_CALL;
  const rows = [
    { label: "The question", value: clean(plan.question) },
    text ? { label: "What we compare", value: text } : null,
    { label: "How we pick the winner", value: judging(ctx, side) },
    each ? {
      label: `What each ${side} gets in ${days} days`,
      value: `${each[0].toUpperCase()}${each.slice(1)}`,
      ...(viewsShort || resultsShort ? { note: `That's short of what picking a winner needs, so the call comes once the data gets there, after the first ${days} days.` } : {}),
    } : null,
  ].filter(Boolean);
  return join(heading("What we are testing"), fence("facts", { rows }));
}
