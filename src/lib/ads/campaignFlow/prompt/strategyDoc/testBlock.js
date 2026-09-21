/** What the test compares, how a winner is picked, and how much data each side gets. Pure. */
import { RESULTS_TO_CALL, RESULTS_TO_PRICE } from "../../research/testReads";
import { clean, count, join, label, para, plural } from "./docFormat";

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

/**
 * ⚠️ ONE ANSWER NOW: the conversion this campaign is buying decides it. The other branch
 * promised "click rate decides first", which the analyzer would never honor — it floors
 * any click-ranked read to `directional`, so a call the document had promised could never
 * actually be made. A document that describes a test the machine does not run is worse
 * than one that says less.
 */
/**
 * ⚠️ THE TWO BRANCHES ASK DIFFERENT QUESTIONS AND USED TO QUOTE THE SAME NUMBER. Pricing one
 * result is a point estimate; deciding which of two sides won is a comparison, and a comparison
 * needs more. Quoting the comparison floor for both told the owner a first cost read needed 25
 * when the analyzer calls it readable at 10 — see resultFloors.js for the live read that
 * contradicted this document on the owner's own campaign.
 */
function judging({ noun }, side) {
  if (!side) return `A first read of what a ${noun} really costs comes once there are about ${RESULTS_TO_PRICE} ${noun}s`;
  return `Cost per ${noun} decides once each ${side} has about ${RESULTS_TO_CALL} ${noun}s`;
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
  const short = math.results_per_side != null && math.results_per_side < RESULTS_TO_CALL;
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
