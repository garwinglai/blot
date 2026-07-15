/**
 * Bid-strategy playbook — a BOUNDED EXCEPTION ENGINE, not a free choice.
 *
 * Automatic (lowest cost) is the default and the right call for almost every
 * fresh test: Meta spends the full budget for the most results while it learns.
 * We only deviate on a NAMED, research-backed trigger. Blot's judgment enters
 * upstream as the cost-per-sale POSTURE (from the user's stated goal); this
 * function maps that posture + break-even economics to a bid strategy
 * deterministically, so the LLM can never freehand a bid.
 *
 * SOURCES (do not invent thresholds):
 *
 * Meta Business Help (official) — bid strategies:
 * - "Highest volume" (LOWEST_COST_WITHOUT_CAP): "get the most results... using
 *   your full budget." No bid control — Meta's default and recommendation for a
 *   new campaign that has no performance history to bid against.
 * - "Cost per result goal" (COST_CAP): "set the average you want to pay per
 *   result." Meta warns delivery can be limited if the cap is set too low, and
 *   that cost-cap campaigns "may take longer to exit the learning phase." So a
 *   cost cap is a deliberate, loss-averse choice, not a default.
 * - "Bid cap" (LOWEST_COST_WITH_BID_CAP): "set the maximum bid across auctions."
 *   Meta: "recommended for advertisers who... understand predicted conversion
 *   rates" — i.e. needs prior performance data. Not appropriate on a cold launch.
 *
 * Break-even CPA = per-order contribution margin = aov_cents * margin_pct / 100.
 * It is the MOST you can pay per sale without losing money. Capping there
 * protects against loss while leaving Meta the most room to deliver — a tighter
 * cap at the profit-target CPA would protect margin but choke a cold test's
 * learning. So when a user explicitly asks to protect profit, break-even is the
 * safe, deliverable cap.
 */

export const BID_STRATEGY = {
  LOWEST_COST: "LOWEST_COST_WITHOUT_CAP",
  COST_CAP: "COST_CAP",
  BID_CAP: "LOWEST_COST_WITH_BID_CAP",
};

// The default every campaign gets unless a trigger fires. Automatic bidding.
function automatic() {
  return {
    strategy: BID_STRATEGY.LOWEST_COST,
    amountCents: null,
    reasonCode: "default_automatic",
    reason:
      "Automatic bidding so Meta spends the full budget for the most results while it learns. That is the right call for a fresh test with no performance history to bid against yet.",
  };
}

/**
 * Decide the campaign's bid strategy.
 *
 * @param {Object} params
 * @param {"aggressive"|"profit_protective"|"neutral"|null} params.posture
 *   The cost-per-sale posture the strategist read from the user's goal.
 * @param {number|null} params.breakEvenCents  aov_cents * margin_pct / 100.
 * @returns {{ strategy:string, amountCents:number|null, reasonCode:string, reason:string }}
 */
export function resolveBidStrategy({ posture = null, breakEvenCents = null } = {}) {
  // Profit-protective + a real break-even → cost cap at break-even. This is the
  // one exception that fires on a cold launch, and only when the user explicitly
  // asked to protect profit (they accept slower learning for a hard loss stop).
  if (posture === "profit_protective" && Number(breakEvenCents) > 0) {
    const capCents = Math.round(breakEvenCents);
    return {
      strategy: BID_STRATEGY.COST_CAP,
      amountCents: capCents,
      reasonCode: "profit_protective_cost_cap",
      reason:
        `You asked to protect profit, so I set a cost cap at your $${Math.round(capCents / 100)} break-even. ` +
        "Meta holds your average cost per sale there, so you don't lose money on a sale. " +
        "It trades some delivery speed and a slower learning phase for that safety — switch to automatic if you'd rather Meta learn faster first.",
    };
  }

  // Bid cap (aggressive scale on a proven winner) is intentionally NOT here: it
  // needs prior conversion-rate data, which a cold launch doesn't have. It
  // belongs in a future "scale an existing winner" flow, gated on prior CPA.

  return automatic();
}
