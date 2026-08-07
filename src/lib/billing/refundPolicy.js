/**
 * Refund eligibility policy. Refunds are MANUAL — the founder issues them in
 * Stripe. This module only decides whether a request is "within policy" (so the
 * cancel modal can auto-offer it) or "out of policy" (still allowed to reach out,
 * never hard-blocked — the founder has final say). It never issues a refund.
 *
 * Balanced policy: eligible only if the user has used <= 10% of their monthly
 * plan allotment AND is within 7 days of the CHARGE being refunded.
 * Past either line, they've effectively consumed what they paid for.
 *
 * The window is anchored to the charge, not the credit cycle, because those come
 * apart on a semi-annual plan: its credit cycle restarts every month, so a
 * subscriber five months into a prepaid six-month term would otherwise read as
 * "2 days in" and auto-qualify for a refund of the whole term.
 */

import { PLANS } from "./creditConfig";

export const REFUND_MAX_USED_PCT = 0.1; // <= 10% of the monthly allotment
export const REFUND_WINDOW_DAYS = 7; // within 7 days of the period start

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {Object} args
 * @param {number} args.creditsUsedThisPeriod — credits debited since periodStart
 * @param {number} [args.monthlyGrant] — the plan's monthly allotment (falls back to Pro)
 * @param {string|Date|null} [args.periodStart] — current credit cycle start (fallback anchor)
 * @param {string|Date|null} [args.chargedAt] — when the charge under review was paid (preferred anchor)
 * @param {Date} [args.now]
 * @returns {{
 *   eligible: boolean, creditsUsed: number, creditsCap: number,
 *   daysOnPlan: number|null, dayWindow: number,
 *   withinUsage: boolean, withinWindow: boolean, reason: string
 * }}
 */
export function evaluateRefundEligibility({ creditsUsedThisPeriod, monthlyGrant, periodStart, chargedAt, now = new Date() }) {
  const grant = monthlyGrant && monthlyGrant > 0 ? monthlyGrant : PLANS.pro.monthlyGrant;
  const creditsUsed = Math.max(0, Math.round(creditsUsedThisPeriod || 0));
  const creditsCap = Math.round(grant * REFUND_MAX_USED_PCT);

  // Days since the money changed hands. The charge date is the correct anchor and
  // wins whenever we have it; periodStart is the fallback for accounts with no
  // payment row. Null when we have neither (e.g. a comped account with no real
  // charge) — treated as outside the window.
  const anchor = chargedAt || periodStart;
  const start = anchor ? new Date(anchor) : null;
  const daysOnPlan = start && !Number.isNaN(start.getTime())
    ? Math.floor((now.getTime() - start.getTime()) / DAY_MS)
    : null;

  const withinUsage = creditsUsed <= creditsCap;
  const withinWindow = daysOnPlan !== null && daysOnPlan <= REFUND_WINDOW_DAYS;
  const eligible = withinUsage && withinWindow;

  const failed = [];
  if (!withinUsage) failed.push(`used ${creditsUsed} credits (cap ${creditsCap})`);
  if (!withinWindow) {
    failed.push(daysOnPlan === null ? "no billing period on record" : `${daysOnPlan} days on plan (window ${REFUND_WINDOW_DAYS})`);
  }
  const reason = eligible
    ? `Within policy: ${creditsUsed}/${creditsCap} credits, ${daysOnPlan} of ${REFUND_WINDOW_DAYS} days.`
    : `Out of policy: ${failed.join("; ")}.`;

  return { eligible, creditsUsed, creditsCap, daysOnPlan, dayWindow: REFUND_WINDOW_DAYS, withinUsage, withinWindow, reason };
}
