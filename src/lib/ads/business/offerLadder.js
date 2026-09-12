/**
 * What each offer on the table would cost, priced against the same break-even.
 *
 * ## ⚠️ THE OFFER IS THE ONE DECISION NOBODY EVER MADE
 *
 * Nothing in the product asks what promotion the owner already runs. Blot DERIVES one as
 * a single line inside the angles message, and its `margin_impact_pct_points` is a model
 * estimate that `applyOfferToEconomics` then feeds into break-even in both resolution
 * points. So a number the owner never saw, never confirmed and never chose sets the
 * ceiling on what a sale is allowed to cost. Live, three ads once all carried one refund
 * line nobody had agreed to.
 *
 * ## ⚠️ IT PRICES OPTIONS. IT DOES NOT RANK THEM, AND IT MUST NOT.
 *
 * There is no table here saying 20% off is "strong" and free shipping is "weak". A
 * strength ladder written by us is the prescriptive playbook this repo keeps deleting:
 * what an offer is worth depends on the margin, the price, the awareness of the buyer and
 * what the competition is already doing, and we know one of those four. So strength is
 * DERIVED FROM THE ARITHMETIC — an offer is as strong as the margin it gives away — and
 * the choice between them stays with Blot, who can see the rest.
 *
 * ## ⚠️ FULL PRICE IS ALWAYS ON THE TABLE
 *
 * It is the only option that costs nothing, it is what most of these businesses should
 * pick, and an options list that omits it quietly frames "which discount" as the
 * question. It is option zero, always, and it never needs confirming.
 *
 * Pure. No I/O, no clock.
 */

import { formatMoney } from "@/lib/utils/money";
import { computeOfferImpact } from "@/lib/ads/strategy/offerImpact";
import { normalizeOffer } from "@/lib/ads/strategy/strategyShape";

/**
 * How much of the margin this offer hands over, in points.
 *
 * ⚠️ NULL IS NOT ZERO. An offer whose cost nobody has stated is UNKNOWN, and treating
 * unknown as free is exactly how an unconfirmed estimate became a break-even. The caller
 * marks these `needs_confirmation` rather than pricing them as though they were free.
 */
export function marginCost(offer) {
  const o = normalizeOffer(offer);
  if (!o) return 0;
  /**
   * ⚠️ NO `Number()` COERCION HERE. `Number(null)` is 0 and `Number.isFinite(0)` is true,
   * so coercing first turns the exact case this function exists to catch — a cost nobody
   * stated — into a confident "costs nothing". normalizeOffer has already reduced both
   * fields to a finite number or null, so read them as they are.
   */
  const pts = o.margin_impact_pct_points;
  const aov = o.aov_impact_pct;
  if (pts == null && aov == null) return null;
  return pts == null ? 0 : pts;
}

/**
 * Is this offer's cost something the owner actually told us?
 *
 * The whole reason the field exists. A structured offer carrying a margin impact that
 * came from a model is a guess wearing the shape of a fact, and it reaches break-even
 * indistinguishable from a confirmed one.
 */
export function costIsConfirmed(offer, { confirmedDescriptions = [] } = {}) {
  const o = normalizeOffer(offer);
  if (!o) return true; // full price costs nothing and needs no confirmation
  if (marginCost(offer) === null) return false;
  const said = String(o.description || "").trim().toLowerCase();
  return confirmedDescriptions.some((d) => String(d || "").trim().toLowerCase() === said);
}

/**
 * One option, priced.
 *
 * `headroom_cents` is the whole point of the row: break-even minus what a result is
 * projected to cost. Positive is room, negative is a campaign that loses money on every
 * sale. It is null when either half is unknown, never a cheerful zero.
 */
function priceOption({ offer, product, projectedCpaCents, currency, confirmedDescriptions }) {
  const impact = computeOfferImpact({ product, offer });
  const be = impact.after.break_even_cents;
  const headroom = (Number.isFinite(be) && Number.isFinite(projectedCpaCents))
    ? be - projectedCpaCents
    : null;
  const normalized = normalizeOffer(offer);

  return {
    offer: normalized,
    description: normalized?.description || "Full price, no offer",
    is_full_price: normalized == null,
    margin_points_given_up: marginCost(offer),
    /**
     * ⚠️ AN UNCONFIRMED COST MAKES THE WHOLE ROW PROVISIONAL, including its break-even.
     * Showing a firm figure computed from a guess is worse than showing no figure: the
     * owner has no way to tell which of the two they are looking at.
     */
    needs_confirmation: !costIsConfirmed(offer, { confirmedDescriptions }),
    break_even_cents: be,
    break_even_display: Number.isFinite(be) ? formatMoney(be, currency) : null,
    headroom_cents: headroom,
    headroom_display: Number.isFinite(headroom) ? formatMoney(Math.abs(headroom), currency) : null,
    underwater: Number.isFinite(headroom) ? headroom < 0 : null,
    unknowable: impact.unknowable,
  };
}

/**
 * Every offer worth putting to the owner, each with what it does to the money.
 *
 * ⚠️ CANDIDATES COME FROM THE CALLER, NOT FROM HERE. The page audit finds what they
 * already run; Blot proposes alternatives from what it knows about the business. This
 * function's job is that they are all priced the SAME way, so the comparison is real.
 *
 * @param {Object[]} args.candidates  raw offers — phrases or structured objects
 * @param {string[]} args.confirmedDescriptions offers whose cost the OWNER stated
 * @returns {{options: Object[], full_price: Object, any_unconfirmed: boolean}}
 */
export function buildOfferOptions({
  product = null, candidates = [], projectedCpaCents = null,
  currency = "USD", confirmedDescriptions = [],
} = {}) {
  const price = (offer) => priceOption({
    offer, product, projectedCpaCents, currency, confirmedDescriptions,
  });

  const fullPrice = price(null);
  const seen = new Set();
  const rest = [];
  for (const c of candidates || []) {
    const o = normalizeOffer(c);
    if (!o) continue;
    const key = String(o.description || "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    rest.push(price(c));
  }

  /**
   * Ordered by what they cost, cheapest first, so the list reads as a ladder without
   * anyone having written a ladder. An offer whose cost is unknown sorts last — it
   * cannot be compared to the others until somebody says what it costs.
   */
  rest.sort((a, b) => {
    const ca = a.margin_points_given_up;
    const cb = b.margin_points_given_up;
    if (ca === null && cb === null) return 0;
    if (ca === null) return 1;
    if (cb === null) return -1;
    return ca - cb;
  });

  return {
    // Full price first, always. See the header.
    options: [fullPrice, ...rest],
    full_price: fullPrice,
    any_unconfirmed: rest.some((o) => o.needs_confirmation),
  };
}

/**
 * May the offer be the thing this campaign TESTS?
 *
 * ⚠️ ONE VARIABLE AT A TIME, AND THE ANGLES ARE ALREADY IT. A campaign whose ad sets
 * differ by angle is measuring angles; make the offer differ too and every result has two
 * explanations and settles neither. `offerMatchesAngle` exists for the same reason one
 * level down — an "offer" that is really one of the angles turns the variable into a
 * constant, which is how three ads ended up carrying one refund line.
 *
 * At these budgets the arithmetic closes the argument on its own: ~50 conversions a week
 * funds ONE ad set out of the learning phase, so splitting the spend across offer arms
 * leaves every arm unreadable. Returns the reason, so Blot can say it rather than just
 * being refused.
 *
 * @returns {{allowed: boolean, why: string}}
 */
export function offerCanBeTheVariable({ anglesAreVarying = true, adSetCount = 1, weeklyConversions = null } = {}) {
  if (anglesAreVarying) {
    return {
      allowed: false,
      why: "The angles are already what this campaign varies. An offer that changes alongside them"
        + " gives every result two explanations and settles neither, so the offer is campaign-wide"
        + " and stays the same across every ad.",
    };
  }
  if (Number.isFinite(weeklyConversions) && adSetCount > 1) {
    const per = weeklyConversions / adSetCount;
    if (per < 50) {
      return {
        allowed: false,
        why: `Splitting this budget across ${adSetCount} offers leaves about ${Math.round(per)}`
          + " conversions a week in each, and Meta needs roughly 50 to leave the learning phase."
          + " Neither arm would ever be readable, so the comparison could not be settled.",
      };
    }
  }
  return {
    allowed: true,
    why: "The angles are held constant and the budget can carry both arms out of the learning phase,"
      + " so the offer is the one thing varying and the result means something.",
  };
}
