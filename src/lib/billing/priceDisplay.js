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
 * But a per-month headline on a term that bills every six months hides the only
 * number that actually leaves the account, so the semi-annual view states it:
 * "$299 every 6 months, save $55 (15%)". Three facts and no more — what you pay
 * a month, what you're charged, and what you keep by paying for six at once.
 * Leaving the total to Stripe's checkout page made the amount a surprise at the
 * exact moment the user is deciding to trust us.
 *
 * The struck-through monthly price stays gone: the headline ROLLS from one to
 * the other, so the reader watches $59 become $50 and leaving $59 on screen
 * crossed out is the same fact twice.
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
 *             savingsPct: string|null, termLabel: string|null,
 *             charge: string|null }}
 *   headline   — big per-month number, formatted
 *   perMonth   — the same figure as a number, for the rolling ticker
 *   savings    — dollars kept over the term (semi-annual only)
 *   savingsPct — this plan's own rate, floored (semi-annual only)
 *   termLabel  — the total charge and the saving together, for the line under
 *                the switch. The total leads: it's what the card is asking for.
 *   charge     — what Stripe bills and how often, on its own. For confirmations,
 *                where the user is approving that one number and nothing else.
 */
export function describePrice(option) {
  const none = {
    headline: "",
    perMonth: 0,
    savings: null,
    savingsPct: null,
    termLabel: null,
    charge: null,
  };
  if (!option) return none;

  const perMonth = perMonthOf(option);
  const base = { ...none, headline: dollars(perMonth), perMonth };

  if (option.interval === "semiannual") {
    const charge = `${dollars(option.chargeUsd)} every ${option.months} months`;
    return {
      ...base,
      savings: `Save ${dollars(option.savingsUsd)}`,
      savingsPct: `${option.savingsPct}%`,
      termLabel: `${charge}, save ${dollars(option.savingsUsd)} (${option.savingsPct}%)`,
      charge,
    };
  }

  return { ...base, charge: `${dollars(option.chargeUsd)} a month` };
}
