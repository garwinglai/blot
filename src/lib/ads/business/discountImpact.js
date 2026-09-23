/**
 * What a discount actually costs, worked out rather than asked for.
 *
 * ⚠️ THE OFFER WAS RECORDED, PRINTED IN THE ADS, AND LEFT OUT OF THE MATH. Live
 * 2026-09-23 the owner said "20% off", it reached both ads and the plan, and
 * `margin_impact_pct_points` came back null — so `applyOfferToEconomics` passed the base
 * economics straight through and break-even stayed $44.25, the UNDISCOUNTED figure. Blot
 * then told the owner a signup had to turn into "roughly 2.1 months" of subscription to
 * pay for itself. On the offer it was advertising the real answer is 2.9 months.
 *
 * The schema calls that field "null when the owner has not confirmed a figure", and for a
 * bundle or a guarantee that is right — what those cost is a judgment only the business
 * can make. For MONEY OFF it is not a judgment at all. 20% off a $59 product at 75% margin
 * costs 6.25 margin points, every time, and asking an owner to confirm arithmetic is how
 * the number ends up null and the whole offer step ends up decorative.
 *
 * ⚠️ THE COST DOES NOT MOVE WITH THE DISCOUNT, which is the trap in doing this by eye.
 * Taking 20% off a 75%-margin product does not leave 75% of a smaller number:
 *
 *     before   $59.00 revenue - $14.75 cost = $44.25 profit   (75.00% margin)
 *     after    $47.20 revenue - $14.75 cost = $32.45 profit   (68.75% margin)
 *
 * The revenue falls, the cost stays exactly where it was, and the margin PERCENTAGE falls
 * by 6.25 points rather than by 20. Pure.
 */

/** Types where the money off is in the words and nobody needs to confirm it. */
const PERCENT_TYPE = "discount_percent";
const FIXED_TYPE = "discount_fixed";

const PERCENT = /(\d{1,2}(?:\.\d+)?)\s*%/;
const MONEY = /[$£€]\s*(\d+(?:\.\d{1,2})?)/;

/**
 * The discount in the offer's own words, or null when there is nothing to read.
 * Deliberately strict: one number, in the shape the type promises, inside sane bounds.
 * Anything else is left to the owner, because a wrong guess here reprices the campaign.
 */
function readDiscount(offer) {
  const type = offer?.type;
  const text = typeof offer?.description === "string" ? offer.description : "";
  if (!text) return null;

  if (type === PERCENT_TYPE) {
    const pct = Number(text.match(PERCENT)?.[1]);
    return pct > 0 && pct < 100 ? { kind: "percent", pct } : null;
  }
  if (type === FIXED_TYPE) {
    const amount = Number(text.match(MONEY)?.[1]);
    return amount > 0 ? { kind: "fixed", cents: Math.round(amount * 100) } : null;
  }
  return null;
}

/**
 * Can this offer be priced without asking? Used by the strategy check, so it stops
 * warning that break-even "rests on a margin cost nobody has confirmed" for an offer
 * whose cost is arithmetic.
 */
export const discountIsDerivable = (offer) => Boolean(readDiscount(offer));

/**
 * The impact to apply, in the two fields the economics helper already reads.
 *
 * @param {{offer: Object|null, aovCents: number|null, marginPct: number|null}} args
 * @returns {{aov_impact_pct: number, margin_impact_pct_points: number}|null}
 */
export function discountImpact({ offer = null, aovCents = null, marginPct = null } = {}) {
  const discount = readDiscount(offer);
  if (!discount || !(aovCents > 0) || !(marginPct > 0)) return null;

  // What the buyer pays now, and what it still costs to serve them. The cost is the half
  // that does not move: it is the same product either way.
  const costCents = aovCents * (1 - marginPct / 100);
  const revenueCents = discount.kind === "percent"
    ? aovCents * (1 - discount.pct / 100)
    : aovCents - discount.cents;

  // Giving away more than the product earns is a real answer, not an error: the guardrail
  // downstream exists to say so. Below zero revenue there is nothing left to describe.
  if (!(revenueCents > 0)) return null;

  const newMarginPct = ((revenueCents - costCents) / revenueCents) * 100;
  return {
    aov_impact_pct: round2(((revenueCents - aovCents) / aovCents) * 100),
    margin_impact_pct_points: round2(marginPct - newMarginPct),
  };
}

const round2 = (n) => Math.round(n * 100) / 100;
