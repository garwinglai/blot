import { discountImpact } from "./discountImpact";

/**
 * applyOfferToEconomics — fold a promotional offer's economic impact into the
 * campaign's AOV + margin BEFORE break-even math runs.
 *
 * The offer layer is the deal, not the message: a discount, a free-shipping
 * threshold, a bundle, a guarantee, a lead magnet. Every one of those changes the
 * unit economics — a 20%-off promo comes straight out of contribution, so the
 * real break-even CPA you can pay drops. This is the ECONOMICS guardrail: any
 * offer recomputes break-even so "this loses money at your margin" surfaces
 * (via the existing profitability_verdict) instead of hiding.
 *
 * Why a single shared helper: economics is resolved in TWO independent places —
 * computeBudgetRecommendation (drives the budget card's break-even/target) and
 * composePrefilled (drives the plan brief's profitability verdict + unit
 * economics). Applying the offer in only one would split-brain the two numbers.
 * Both call THIS so the budget card and the brief always agree.
 *
 * The offer carries its own impact (margin_impact_pct_points, aov_impact_pct)
 * rather than a per-type derivation. That impact is a business judgment the LLM
 * reasons and the user confirms, so this only applies it deterministically —
 * EXCEPT for money off, whose cost is arithmetic and is worked out here rather
 * than waited for. See discountImpact.
 *
 * @param {{ aovCents: number|null, marginPct: number|null, offer: Object|null }} args
 * @returns {{
 *   aov_cents: number|null,       // AOV after the offer (fed to break-even math)
 *   margin_pct: number|null,      // margin after the offer (fed to break-even math)
 *   base_aov_cents: number|null,  // product-truth AOV, before the offer
 *   base_margin_pct: number|null, // product-truth margin, before the offer
 *   aov_delta_pct: number|null,   // the applied AOV change, or null
 *   margin_delta_pts: number|null,// the applied margin points removed, or null
 *   applied: boolean,             // did the offer actually move either number
 * }}
 */
export function applyOfferToEconomics({ aovCents = null, marginPct = null, offer = null } = {}) {
  const passthrough = {
    aov_cents: aovCents,
    margin_pct: marginPct,
    base_aov_cents: aovCents,
    base_margin_pct: marginPct,
    aov_delta_pct: null,
    margin_delta_pts: null,
    applied: false,
  };

  // No offer, or no economics to move — return the base untouched. An offer that
  // only affects messaging (a lead magnet, an awareness hook) legitimately passes
  // no margin/AOV impact and lands here.
  if (!offer || aovCents == null || marginPct == null) return passthrough;

  /**
   * ⚠️ MONEY OFF IS WORKED OUT, NOT WAITED FOR. The two fields above are a business
   * judgment for a bundle or a guarantee, and the model is right to leave them null until
   * the owner confirms one. For a discount they are arithmetic, and waiting for a
   * confirmation that never comes is how a live 20%-off campaign got priced at full
   * price — see discountImpact. An impact the model or the owner DID supply always wins;
   * this only fills a hole.
   */
  /**
   * ⚠️ ONLY WHEN NEITHER WAS SUPPLIED, because the two nulls do not mean the same thing.
   * `aov_impact_pct: null` means NO CHANGE — a discount the owner absorbs without the
   * order value moving. `margin_impact_pct_points: null` means UNKNOWN. Filling the first
   * from a derivation applies the discount twice: caught by offerImpact.test.js, where an
   * offer carrying a confirmed 20 margin points and a deliberate null AOV came out at
   * $19.29 break-even instead of $24.12. If either field was set, the impact has already
   * been described and this stays out of it.
   */
  const described = offer.margin_impact_pct_points != null || offer.aov_impact_pct != null;
  const derived = described ? null : discountImpact({ offer, aovCents, marginPct });
  const aovDelta = Number(derived ? derived.aov_impact_pct : offer.aov_impact_pct);
  const marginDelta = Number(derived ? derived.margin_impact_pct_points : offer.margin_impact_pct_points);
  const hasAov = Number.isFinite(aovDelta) && aovDelta !== 0;
  const hasMargin = Number.isFinite(marginDelta) && marginDelta !== 0;
  if (!hasAov && !hasMargin) return passthrough;

  // AOV can move up (a bundle or free-shipping threshold nudges basket size) or
  // down; margin only comes DOWN from an offer (a discount / shipping cost eats
  // contribution). Clamp margin to [0,100] so a fat discount can zero out
  // contribution but never invert it — a 0% margin is the guardrail's job to flag.
  const newAov = hasAov ? Math.max(0, Math.round(aovCents * (1 + aovDelta / 100))) : aovCents;
  const newMargin = hasMargin ? Math.min(100, Math.max(0, marginPct - marginDelta)) : marginPct;

  return {
    aov_cents: newAov,
    margin_pct: newMargin,
    base_aov_cents: aovCents,
    base_margin_pct: marginPct,
    aov_delta_pct: hasAov ? aovDelta : null,
    margin_delta_pts: hasMargin ? marginDelta : null,
    applied: true,
    // Whether the figures came off the offer or were worked out from it, so a caller that
    // wants to say "priced on 20% off" can tell that apart from a confirmed number.
    derived_from_discount: Boolean(derived),
  };
}
