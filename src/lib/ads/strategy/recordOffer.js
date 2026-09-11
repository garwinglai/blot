/**
 * Record an offer decision and say what it did to the money.
 *
 * One function because two callers need identical behaviour: the diagnosis confirm,
 * where the owner first settles an offer, and the build, which receives the structured
 * version. Two copies would be two opinions about whether a discount moved break-even,
 * and the whole point of the field is that there is one.
 *
 * ⚠️ THE WRITE AND THE SENTENCE ARE THE SAME EVENT. Persisting the offer is what marks
 * the economics stale; the impact is what lets Blot say so in the same breath. Split
 * them and the owner gets a stale flag some later turn trips over silently, which is the
 * failure this whole field exists to end.
 */

import { persistStrategyField } from "./persistStrategy";
import { SOURCE, STATUS, normalizeOffer } from "./strategyShape";
import { computeOfferImpact, goesUnderwater } from "./offerImpact";

/** The owner's answer, mapped to how firmly the field should hold. */
export function offerStanding(outcome) {
  if (outcome === "approved") return [STATUS.SETTLED, SOURCE.OWNER_AGREED];
  if (outcome === "corrected") return [STATUS.SETTLED, SOURCE.OWNER_CORRECTED];
  if (outcome === "owner_stated") return [STATUS.SETTLED, SOURCE.OWNER_STATED];
  // Waved off, or Blot thinking out loud. Usable, never attributable, and it must not
  // knock the owner's own settled economics over.
  return [STATUS.PROPOSED, SOURCE.BLOT_PROPOSED];
}

/**
 * @param {Object} args
 * @param {*} args.offer          raw — a phrase, a structured object, or null for full price
 * @param {string} args.outcome   "approved" | "corrected" | "owner_stated" | anything else
 * @param {Object|null} args.product  the products row, for the arithmetic
 * @param {number|null} [args.projectedCpaCents] from the economics pin, to answer "underwater?"
 * @returns {Promise<{recorded:boolean, impact:Object|null, stale:string[], say:string|null}>}
 */
export async function recordOfferDecision({
  supabase, userId, conversationId, conversation,
  productId, offer, outcome, ownerSaid = null,
  product = null, projectedCpaCents = null,
}) {
  const normalized = normalizeOffer(offer);
  const [status, source] = offerStanding(outcome);

  /**
   * ⚠️ THE ARITHMETIC RUNS BEFORE THE WRITE, AND THAT ORDERING IS THE POINT. Whether
   * this offer invalidates the economics is not a property of the offer EXISTING, it is
   * a property of the offer COSTING something. A lead magnet on a non-purchase step
   * moves no margin and no basket size, so telling the owner their break-even changed
   * would be a false alarm about a number that did not move.
   *
   * So compute first, then let the write narrow the edge to what actually fired.
   */
  const impact = computeOfferImpact({ product, offer: normalized });
  const water = goesUnderwater(impact, projectedCpaCents);

  const res = await persistStrategyField({
    supabase, userId, conversationId, conversation,
    productId, name: "offer", value: normalized, status, source, ownerSaid,
    // `null` would mean "use the graph". An explicit empty list is the claim that this
    // change touches nothing downstream, which we have just done the maths to earn.
    invalidates: impact.applied ? null : [],
    /**
     * ⚠️ THE PAIR TRAVELS WITH THE FLAG. This turn's tool result carries the before and
     * after, and the next turn will not see it — toMessages drops tool results. Storing
     * it on the stale field is what lets the prompt block still say the real numbers a
     * turn later, instead of Blot recalling a figure it can no longer see.
     */
    staleDetail: impact.applied ? {
      break_even_before_cents: impact.before.break_even_cents,
      break_even_after_cents: impact.after.break_even_cents,
      now_underwater: water?.now_underwater ?? null,
    } : null,
  });

  if (!res.persisted) {
    return { recorded: false, reason: res.skipped, impact: null, stale: [], say: null };
  }

  return {
    recorded: true,
    offer: normalized,
    impact,
    // Which decisions this knocked over. Empty when the offer moves no money —
    // a guarantee with no refund cost, a lead magnet on a non-purchase step.
    stale: res.stale || [],
    underwater: water,
    say: buildSay({ normalized, impact, water, stale: res.stale || [] }),
  };
}

/**
 * The one line Blot owes the owner about this.
 *
 * ⚠️ RETURNS null WHEN THERE IS NOTHING TRUE TO SAY. An offer that moves no number
 * deserves no announcement, and manufacturing one ("no change to your economics!")
 * spends the owner's attention on a non-event. Silence is the correct output here more
 * often than not.
 */
function buildSay({ normalized, impact, water, stale }) {
  if (!normalized) {
    // Full price is a real decision and worth confirming once, briefly, because it
    // stops the offer being re-proposed at them later.
    return "Recorded: full price, no offer. Say so in a few words and move on.";
  }
  if (impact?.unknowable === "no_price") {
    return "Recorded, but there is no price on this product so break-even cannot be computed. Ask for the price before promising what the offer costs.";
  }
  if (impact?.unknowable === "no_margin") {
    return "Recorded, but there is no margin on this product so break-even cannot be computed. Ask for the margin — an offer costs margin and margin sets break-even.";
  }
  if (!impact?.applied) return null;

  const parts = [];
  if (stale.includes("economics")) {
    parts.push(
      "This changed the money. Tell them plainly in ONE line what break-even was and what it is now,"
      + " using the before and after figures returned here — they agreed a budget priced WITHOUT this offer,"
      + " so saying nothing leaves them holding a number that is no longer true.",
    );
  }
  if (water?.flipped) {
    parts.push(
      "⚠️ AND IT GOES UNDERWATER. The projected cost per sale was inside break-even at full price and is"
      + " now above it. Say that directly, in their numbers, and put the choice to them: a smaller offer,"
      + " a higher price, or accepting the loss to buy the first customers. Do not bury it.",
    );
  }
  parts.push("Then carry on with the angles. Do not spend a turn on the arithmetic.");
  return parts.join(" ");
}
