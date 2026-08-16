import { PAID_PLAN_IDS, priceOptionFor, planById } from "@/lib/billing/creditConfig";
import { challengeSpendFloor } from "@/lib/billing/challengeEligibility";
import { CHALLENGE_TERM_MONTHS } from "@/lib/billing/challengeEnrollment";

/**
 * The refund, one entry per plan: [{ id, label: "Light", amount: "$299" }].
 *
 * Drives the plan picker AND the number beside it. The terms used to print every
 * plan's figures at once — "$299 or $599", "$900 or $1,800" — which made the
 * reader carry two columns of arithmetic through five rules to find the one that
 * applied to them. Picking a plan and reading its own numbers is the whole point
 * of the switch.
 */
export const refundByPlan = (interval) =>
  PAID_PLAN_IDS.map((id) => ({ id, option: priceOptionFor(id, interval) }))
    .filter(({ option }) => option)
    .map(({ id, option }) => ({
      id,
      label: planById(id).label,
      amount: `$${option.chargeUsd.toLocaleString("en-US")}`,
    }));

/** The plan the terms open on. First paid plan, so nobody meets the bigger number first. */
export const DEFAULT_CHALLENGE_PLAN = PAID_PLAN_IDS[0];

// "$59 or $119" across every plan, or just "$59" for one — read from the plan
// table so the offer can never quote a price we no longer charge. `transform` is
// how the spend floor gets its rounding from the same helper the tracker uses,
// instead of a second multiplication here.
const amounts = (interval, transform = (usd) => usd, planId = null) =>
  (planId ? [planId] : PAID_PLAN_IDS)
    .map((id) => priceOptionFor(id, interval))
    .filter(Boolean)
    .map((option) => `$${transform(option.chargeUsd).toLocaleString("en-US")}`)
    .join(" or ");

/**
 * Fill {price} (the subscription cost) and {spend} (the ad-spend floor).
 *
 * `planId` narrows both to one plan. Omitting it still prints every plan, which
 * is what any surface without a picker needs.
 */
export const fillAmounts = (text, interval, planId = null) =>
  text
    .replace("{price}", amounts(interval, undefined, planId))
    .replace("{spend}", amounts(interval, challengeSpendFloor, planId));
