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
  /**
   * Short of what a call needs, the window says so — because the call waits for the data rather than
   * the date.
   *
   * ⚠️ AND IT SAYS HOW LONG, BECAUSE "ONCE THE DATA GETS THERE" IS NOT A FACT AN OWNER CAN USE. This
   * read "short of that, so the call comes once the data gets there" and stopped, which sounds like a
   * short wait. On a live plan projecting 12 per side against a bar of 25 it was another month. An
   * owner deciding whether to run this needs the number, and the lever: fewer sides compared splits
   * the same budget fewer ways, which is the one fix that costs nothing.
   */
  const perSide = math.results_per_side;
  const short = perSide != null && perSide < RESULTS_TO_CALL;
  const daysToCall = short && perSide > 0 && days > 0 ? Math.ceil((RESULTS_TO_CALL * days) / perSide) : null;
  // One fewer side gives the rest proportionally more of the same budget. Only worth saying when
  // there is a side to drop and dropping it actually reaches the bar.
  const fewer = short && math.sides_compared > 2 ? math.sides_compared - 1 : null;
  const fewerReaches = fewer && perSide > 0
    ? Math.ceil((RESULTS_TO_CALL * days) / (perSide * (math.sides_compared / fewer)))
    : null;
  const shortfall = !short ? "" : daysToCall
    ? `, short of the ${RESULTS_TO_CALL} a decision needs. At this pace that is about ${daysToCall} days${
      fewerReaches && fewerReaches < daysToCall ? `, or about ${fewerReaches} comparing ${fewer} instead of ${math.sides_compared}` : ""}`
    : `, short of the ${RESULTS_TO_CALL} a decision needs`;
  /**
   * ⚠️ THE BUDGET BLOCK ABOVE ALREADY SAID DELIVERY WILL SWING; THIS CONNECTS IT TO THE CALL. Those
   * two paragraphs sit next to each other and used to describe different worlds — one warning that
   * cost per result settles slowly, the next promising a decision at a clean count. Meta needs 50 a
   * week per ad set to finish learning, and most owners at a real budget never clear it, so the count
   * arriving is not the same as the count being stable.
   */
  const unstable = math.clears_learning === false && side
    ? `While it runs learning-limited that count settles slowly, so read the first call as a lean and let it hold for a few days before acting on it`
    : null;
  return join(
    label("What we are testing"),
    para(
      clean(plan.question),
      text ? `It runs as ${text}` : null,
      judging(ctx, side),
      each ? `${days} days brings each ${side} ${each}${shortfall}` : null,
      unstable,
    ),
  );
}
