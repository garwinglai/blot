/**
 * How a price option is WORDED. The landing page and the billing settings both
 * render subscription pricing, and they must never disagree about it — so the
 * strings are built once, here, from the numbers priceOptionFor() produces.
 *
 * Every surface shows a PER-MONTH headline, on both intervals, so the two plans
 * stay directly comparable and flipping the toggle doesn't change what the big
 * number means. The exact amount Stripe charges is always stated underneath.
 *
 * Four facts on the discounted view and no more: what you pay a month, what it
 * normally costs a month, what actually gets charged, and what you keep.
 *
 * Both `discount` and `savings` are per-PLAN and neither restates the interval
 * toggle. The toggle can only quote the smallest saving across every plan
 * ("more than 15% off"); the card knows which plan it is, so it can say the real
 * rate (15% on Light, 16% on Pro) and the real amount ($55, $115). The one thing
 * deliberately NOT here is a "was $354" tail — that is the struck price restated
 * in a different unit, which is the redundancy that made this card noisy.
 */

const dollars = (n) => `$${Math.round(n).toLocaleString("en-US")}`;

/**
 * The per-month figure, rounded UP to whole dollars ($49.83 → "$50").
 *
 * Ceil, not round: the headline is a price claim, and the only safe direction to
 * be wrong on one is to overstate it. The exact charge sits in `subtitle` a line
 * below, so nothing is hidden by the rounding either way.
 */
const perMonth = (opt) => `$${Math.ceil(opt.perMonthUsd).toLocaleString("en-US")}`;

/**
 * @param {object} option — from priceOptionFor()
 * @returns {{ headline: string, struck: string|null, discount: string|null,
 *             subtitle: string|null, savings: string|null }}
 *   headline — big per-month number
 *   struck   — the monthly price it undercuts, struck through (semi-annual only)
 *   discount — this plan's real rate, for the pill (semi-annual only)
 *   subtitle — what Stripe actually charges, and how often (semi-annual only)
 *   savings  — dollars kept over the term (semi-annual only)
 */
export function describePrice(option) {
  const none = { headline: "", struck: null, discount: null, subtitle: null, savings: null };
  if (!option) return none;

  if (option.interval === "semiannual") {
    return {
      headline: perMonth(option),
      struck: dollars(option.listUsd / option.months),
      discount: `${option.savingsPct}% off`,
      subtitle: `${dollars(option.chargeUsd)} billed every ${option.months} months`,
      savings: `Save ${dollars(option.savingsUsd)}`,
    };
  }

  return { ...none, headline: perMonth(option) };
}
