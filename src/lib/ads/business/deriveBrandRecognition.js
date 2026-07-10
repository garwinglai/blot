/**
 * Derive a brand-recognition signal from connected traction data.
 *
 * The funnel estimator uses brand recognition as a CVR/CTR lever — a brand the
 * audience already knows converts better, so it costs less to acquire a sale.
 * Until now every brand was scored "unknown" (the most conservative bucket),
 * which made cost/budget estimates pessimistic for brands with real traction.
 *
 * This maps the signals we ALREADY have from Shopify (monthly order volume,
 * monthly revenue, repeat-purchase rate) to a recognition tier. It NEVER guesses
 * up from nothing: with no traction data it returns "unknown" (unchanged
 * behavior). It only upgrades when there's evidence the brand has buyers.
 *
 * The same function feeds BOTH the plan engine (buildFunnelEstimatorContext) and
 * the chat tool (consult_budget_assessment), so they stay on the same recognition
 * bucket — otherwise their funnel cache keys diverge and they quote different
 * costs (the bug we just fixed).
 *
 * Thresholds are v1 heuristics anchored on rough DTC monthly-scale tiers; they
 * should be calibrated against product_learnings once we have enough campaigns to
 * see how recognition tier actually moves CVR. Order volume is the primary signal
 * (orders ≈ buyers/month, the best proxy for how many people know the brand);
 * monthly revenue is a secondary floor for high-AOV/low-volume catalogs.
 *
 * Not yet wired (future inputs to this same function): domain age (WHOIS),
 * social following (Instagram/Facebook), branded search volume (Search Console).
 *
 * @param {Object} signals
 * @param {number|null} [signals.monthlyRevenueCents]
 * @param {number|null} [signals.monthlyOrderCount]
 * @param {number|null} [signals.repeatRatePct]  Gross repeat-purchase rate, 0-100.
 * @returns {"unknown"|"new"|"emerging"|"established"|"strong"}
 */
export function deriveBrandRecognition({
  monthlyRevenueCents = null,
  monthlyOrderCount = null,
  repeatRatePct = null,
} = {}) {
  // No traction data at all → conservative default (matches prior behavior).
  if (monthlyRevenueCents == null && monthlyOrderCount == null) return "unknown";

  const orders = Number.isFinite(monthlyOrderCount) ? monthlyOrderCount : 0;
  const revenueCents = Number.isFinite(monthlyRevenueCents) ? monthlyRevenueCents : 0;
  const ladder = ["new", "emerging", "established", "strong"];

  // PRIMARY: monthly order volume ≈ buyers/month ≈ how many people already know
  // the brand. This is the recognition signal — a shop doing 3 high-ticket
  // orders/month isn't "recognized," it just has a high price point.
  let orderTier = "new";
  if (orders >= 1000) orderTier = "strong";       // ~33+/day, widely known
  else if (orders >= 200) orderTier = "established"; // ~7/day, solid base
  else if (orders >= 25) orderTier = "emerging";     // ~1/day, real customers

  // SECONDARY: monthly revenue lifts genuine high-revenue brands a pure order
  // count under-credits (high-AOV catalogs). HIGH floors on purpose so a tiny
  // shop with a few big-ticket orders is NOT over-credited (the bug this guards
  // against: 3 orders + $3k/mo → must stay "new", not jump to "emerging").
  let revenueTier = "new";
  if (revenueCents >= 25_000_000) revenueTier = "strong";        // ~$250k+/mo
  else if (revenueCents >= 5_000_000) revenueTier = "established"; // ~$50k+/mo

  let tier = ladder[Math.max(ladder.indexOf(orderTier), ladder.indexOf(revenueTier))];

  // Strong repeat purchasing is a trust/recognition signal beyond raw volume —
  // bump up one tier (capped at "strong").
  if (Number.isFinite(repeatRatePct) && repeatRatePct >= 25) {
    const i = ladder.indexOf(tier);
    if (i >= 0 && i < ladder.length - 1) tier = ladder[i + 1];
  }

  return tier;
}
