/**
 * Usage math for the credit bars, derived from GET /api/billing/status.
 *
 * Both the Billing settings section and the dock usage meter read this, so the
 * two surfaces can never drift into showing different percentages.
 */

const clampPct = (used, total) =>
  total > 0 ? Math.max(0, Math.min(100, (used / total) * 100)) : 0;

export const fmtUsd = (n) => (Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);

// Whole numbers normally, but 2 decimals for a sub-1% sliver so a large purchased
// balance still shows real progress (e.g. "0.22%") instead of rounding to "0%".
export const fmtPct = (p) => (p > 0 && p < 1 ? p.toFixed(2) : String(Math.round(p)));

export function summarizeUsage(status) {
  if (!status) return null;

  // "canceling" still has plan access and credits until the period ends.
  const isPaid =
    status.plan !== "free" &&
    (status.subscriptionStatus === "active" || status.subscriptionStatus === "canceling");
  const planEntry = status.plans?.find((p) => p.id === status.plan);

  // Plan bar — how much of this period's allotment (plan credits for a paid
  // plan, the free grant otherwise) has been USED.
  const allotment = isPaid ? status.monthlyGrant || planEntry?.credits || 0 : status.freeGrant || 0;
  const planLeft = status.planBalance || 0;
  const usagePct = clampPct(Math.max(0, allotment - planLeft), allotment);

  // Purchased credits — a separate pool, spent only after plan credits run out.
  // Scoped to this billing period (purchasedTotal = spent this period + remaining)
  // so it reads like the plan bar and stays bounded for a pool that never expires.
  const purchasedTotal = status.purchasedTotal || 0;
  const purchasedLeft = status.purchasedBalance || 0;
  const purchasedPct = clampPct(Math.max(0, purchasedTotal - purchasedLeft), purchasedTotal);

  return {
    isPaid,
    // Distinct from !isPaid: a past_due subscriber is not "paid" for access
    // purposes but still HAS a plan and plan credits, so a surface that hides
    // plan-shaped UI has to ask about the plan, not about access.
    isFreePlan: status.plan === "free",
    isCanceling: status.subscriptionStatus === "canceling",
    planLabel: planEntry?.label || "Free",
    allotment,
    planLeft,
    usagePct,
    purchasedTotal,
    purchasedLeft,
    purchasedPct,
    purchasedDollars: purchasedLeft * (status.topup?.perCreditUsd || 0),
  };
}
