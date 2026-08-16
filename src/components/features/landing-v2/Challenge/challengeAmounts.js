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
 * The ad-spend floor stated PER MONTH, which is how the steps ask for it.
 *
 * The floor itself is and stays a TOTAL over the term — `challengeReport` sums
 * the whole window, so someone who spends nothing in month one and clears the
 * total by month three still qualifies. Dividing it here is a reading aid, not a
 * second rule: a monthly number is what an advertiser budgets in, and we verify
 * the looser test either way.
 *
 * Rounded UP to a clean ten so the published figure can never sit under a third
 * of the floor.
 */
const monthlySpendFloor = (subscriptionUsd) =>
  Math.ceil(challengeSpendFloor(subscriptionUsd) / CHALLENGE_TERM_MONTHS / 10) * 10;

/**
 * Fill {price} (the subscription cost), {spend} (the ad-spend floor for the whole
 * term), {monthlySpend} (that floor per month) and {months} (the term itself).
 *
 * `planId` narrows the dollar figures to one plan. Omitting it still prints every
 * plan, which is what any surface without a picker needs. {months} has no plan to
 * narrow to — it is the same term on every plan.
 */
export const fillAmounts = (text, interval, planId = null) =>
  text
    .replaceAll("{price}", amounts(interval, undefined, planId))
    .replaceAll("{spend}", amounts(interval, challengeSpendFloor, planId))
    .replaceAll("{monthlySpend}", amounts(interval, monthlySpendFloor, planId))
    .replaceAll("{months}", String(CHALLENGE_TERM_MONTHS));
