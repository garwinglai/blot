/** What the test compares, how a winner is picked, and how much data each side gets. Pure. */
import { RESULTS_TO_CALL, VIEWS_TO_COMPARE } from "../../research/testReads";
import { article, clean, count, join, label, para, plural } from "./docFormat";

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
  if (!side) return `A first read of what a ${noun} really costs comes once there are about ${results}`;
  const onCost = `cost per ${noun} decides once each ${side} has about ${results}`;
  return strategy.test_plan?.judged_on === "views_then_results"
    ? `Click rate decides first, at about ${count(VIEWS_TO_COMPARE)} views ${article(side)} ${side}, then ${onCost}`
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
  const short = (strategy.test_plan?.judged_on === "views_then_results" && math.views_per_side != null && math.views_per_side < VIEWS_TO_COMPARE)
    || (math.results_per_side != null && math.results_per_side < RESULTS_TO_CALL);
  return join(
    label("What we are testing"),
    para(
      clean(plan.question),
      text ? `It runs as ${text}` : null,
      judging(ctx, side),
      each ? `${days} days brings each ${side} ${each}${short ? `, short of that, so the call comes once the data gets there` : ""}` : null,
    ),
  );
}
