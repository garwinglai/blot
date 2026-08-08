import { PAID_PLAN_IDS, priceOptionFor } from "@/lib/billing/creditConfig";
import { SPEND_FLOOR_MULTIPLE } from "@/lib/billing/challengeEligibility";

// Ad spend the challenge asks for, as a multiple of the subscription cost. The
// multiple itself lives with the rules, so the terms and the tracker agree.
export const SPEND_MULTIPLE = SPEND_FLOOR_MULTIPLE;

// "$59 or $119" — read from the plan table so the offer can never quote a price
// we no longer charge.
const amounts = (interval, multiplier = 1) =>
  PAID_PLAN_IDS.map((id) => priceOptionFor(id, interval))
    .filter(Boolean)
    .map((option) => `$${(option.chargeUsd * multiplier).toLocaleString("en-US")}`)
    .join(" or ");

/** Fill {price} (the subscription cost) and {spend} (the ad-spend floor). */
export const fillAmounts = (text, interval) =>
  text
    .replace("{price}", amounts(interval))
    .replace("{spend}", amounts(interval, SPEND_MULTIPLE));
