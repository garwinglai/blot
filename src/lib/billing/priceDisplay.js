/**
 * How a price option is WORDED. The landing page, the onboarding paywall and the
 * billing settings all render subscription pricing, and they must never disagree
 * about it — so the strings are built once, here, from the numbers
 * priceOptionFor() produces.
 *
 * Every surface shows a PER-MONTH headline, on both intervals, so the two plans
 * stay directly comparable and flipping the switch doesn't change what the big
 * number means.
 *
 * TWO facts on the discounted view and no more: what you pay a month, and what
 * you keep by paying for six of them at once. The struck-through monthly price
 * is gone because the headline now ROLLS from one to the other — the reader
 * watches $59 become $50, so leaving $59 on screen crossed out is the same fact
 * twice. The "$299 billed every 6 months" line is gone too: it is a checkout
 * fact, and Stripe states it on the screen that takes the money.
 */

const dollars = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

/**
 * The per-month figure, rounded UP to whole dollars ($49.83 → 50).
 *
 * Ceil, not round: the headline is a price claim, and the only safe direction to
 * be wrong on one is to overstate it.
 */
const perMonthOf = (opt) => Math.ceil(opt.perMonthUsd);

/**
 * @param {object} option — from priceOptionFor()
 * @returns {{ headline: string, perMonth: number, savings: string|null,
 *             savingsPct: string|null, savingsLabel: string|null,
 *             charge: string|null }}
 *   headline     — big per-month number, formatted
 *   perMonth     — the same figure as a number, for the rolling ticker
 *   savings      — dollars kept over the term (semi-annual only)
 *   savingsPct   — this plan's own rate, floored (semi-annual only)
 *   savingsLabel — the two together, for the line beside the switch
 *   charge       — what Stripe bills and how often. NOT for pricing cards; only
 *                  for confirmations, where the user is approving that number.
 */
export function describePrice(option) {
  const none = {
    headline: "",
    perMonth: 0,
    savings: null,
    savingsPct: null,
    savingsLabel: null,
    charge: null,
  };
  if (!option) return none;

  const perMonth = perMonthOf(option);
  const base = { ...none, headline: dollars(perMonth), perMonth };

  if (option.interval === "semiannual") {
    return {
      ...base,
      savings: `Save ${dollars(option.savingsUsd)}`,
      savingsPct: `${option.savingsPct}%`,
      savingsLabel: `Save ${dollars(option.savingsUsd)} (${option.savingsPct}%)`,
      charge: `${dollars(option.chargeUsd)} every ${option.months} months`,
    };
  }

  return { ...base, charge: `${dollars(option.chargeUsd)} a month` };
}
