import { PAID_PLAN_IDS, priceOptionFor } from "@/lib/billing/creditConfig";

// Ad spend the challenge asks for, as a multiple of the subscription cost.
// Lives here rather than in content because the dollar figures are derived.
export const SPEND_MULTIPLE = 3;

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
