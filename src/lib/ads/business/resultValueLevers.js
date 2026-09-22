/**
 * What would have to be true for a result at this cost to pay for itself.
 *
 * ⚠️ THIS REPLACES A GUESS THAT MADE EVERY LEADS CAMPAIGN LOOK PRICED WHEN NOTHING WAS.
 * `valuePerResult` used to fall back to a cited signup-to-paid rate when the owner had not given
 * one, so a plan came out with a confident break-even per lead built on two borrowed numbers: a
 * benchmark conversion rate AND one billing period of revenue, on a subscription. Live plan
 * 2e25b242 read `$11.06 per lead` that way, stamped the whole campaign `weak`, and built it anyway.
 * The plan's own band even admitted it: "No lifetime value set, so this uses one billing period.
 * Real break-even is higher."
 *
 * Owner's rule (2026-09-21): Blot does not guess a close rate or a lifetime value. It leaves them
 * empty, makes the media plan without them — which it can, because none of the media decisions need
 * them — and asks for the real number once there is data to ask against.
 *
 * ## The media plan genuinely does not need them
 *
 * The budget, the window, the ad count, the audience, the goal cost per result, whether each ad
 * becomes readable and whether the budget clears learning are all sized from what a result COSTS.
 * What a result is WORTH decides exactly one thing: whether the campaign can be profitable. So the
 * honest shape is a full media plan with an unpriced verdict, not a priced verdict built on
 * borrowed inputs.
 *
 * ## What this gives instead of a fake number
 *
 * `break_even = price x margin x close_rate x periods`, and the goal cost per result is known. So
 * for each unknown, hold the others and solve — the same counterfactual trick `funnelVsPlan` uses,
 * and exact for the same reason. It turns "weak" into a question with a number in it:
 *
 *   "A $61.70 lead pays for itself if the share of trials that convert times the months they stay
 *    comes to about 1.4. At a quarter converting, that is about six months. Is it?"
 *
 * ⚠️ RAISING THE PRICE IS ONE OF THE LEVERS AND BLOT COULD NOT PREVIOUSLY SAY IT. Owner's note:
 * Blot should be able to advise testing a higher price. It falls straight out of the same
 * arithmetic — `required_price_cents` is what the product would have to cost for this traffic to
 * pay at today's conversion — and on a campaign whose economics cannot work at the current price
 * it is often the only lever left that is not "spend less".
 *
 * Pure.
 */

/** A positive finite number, or null. Anything else is not an input we can hold. */
const pos = (n) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : null);
const pct = (n) => { const v = pos(n); return v != null && v <= 100 ? v : null; };
const round2 = (n) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : null);

/**
 * @param {Object} args
 * @param {number|null} args.goalCostPerResultCents  what one result is expected to cost
 * @param {number|null} args.pricePerSaleCents       what one sale brings in (unit price, net of tax)
 * @param {number|null} args.marginPct               gross margin, 0-100
 * @param {number|null} [args.closeRatePct]          owner-stated share of results that become sales
 * @param {number|null} [args.periods]               owner-stated billing periods a customer stays
 * @param {string} [args.resultBasis]                "sale" | "lead" | "install" | "none"
 * @returns {Object|null} null when there is nothing to solve (no goal, or a result that IS the sale)
 */
export function resultValueLevers({
  goalCostPerResultCents = null,
  pricePerSaleCents = null,
  marginPct = null,
  closeRatePct = null,
  periods = null,
  resultBasis = "lead",
} = {}) {
  const goal = pos(goalCostPerResultCents);
  const price = pos(pricePerSaleCents);
  const margin = pct(marginPct);
  if (!goal) return null;
  // On a SALES campaign the result IS the sale, so there is no close rate or retention between the
  // two and nothing here to solve for. Upper funnel has no sale at all.
  if (resultBasis !== "lead" && resultBasis !== "install") return null;
  if (!price || !margin) {
    // Without a price and a margin there is no equation, and the missing thing is a product record
    // rather than an answer only the owner has.
    return { known: false, missing: ["price_or_margin"], goal_cost_per_result_cents: goal };
  }

  const grossPerSale = price * (margin / 100);
  const rate = pct(closeRatePct);
  const stayed = pos(periods);

  // What the campaign needs the value chain to multiply to. `grossPerSale` is ONE period, so this
  // is the product of the conversion rate and the periods a customer stays.
  const requiredMultiple = round2(goal / grossPerSale);

  const known = rate != null && stayed != null;
  const breakEven = known ? Math.round(grossPerSale * (rate / 100) * stayed) : null;

  return {
    known,
    goal_cost_per_result_cents: goal,
    gross_per_sale_per_period_cents: Math.round(grossPerSale),
    // What the owner has actually told us, so a surface can say which half is theirs.
    close_rate_pct: rate,
    periods,
    break_even_per_result_cents: breakEven,
    // ⚠️ THE CAMPAIGN IS ONLY "UNPROFITABLE" WHEN BOTH INPUTS ARE REAL. With either missing this is
    // null, not false: an unpriced campaign has not failed a test, it has not taken one.
    clears_break_even: breakEven == null ? null : goal <= breakEven,

    /**
     * What each lever would have to be, holding the others where they are. Each is exact.
     * `required_multiple` is the one that always resolves, because it needs neither unknown — it is
     * the whole constraint in one number, and the honest thing to say when both are missing.
     */
    required_multiple: requiredMultiple,
    required_close_rate_pct: stayed ? round2((goal / (grossPerSale * stayed)) * 100) : null,
    required_periods: rate ? round2(goal / (grossPerSale * (rate / 100))) : null,
    // Raising the price is a real lever and Blot should be able to name it. Null until we know how
    // the conversion chain behaves, because otherwise it is solving for two unknowns at once.
    required_price_cents: known ? Math.round(goal / ((margin / 100) * (rate / 100) * stayed)) : null,
    /**
     * The share that must convert for one period alone to cover a result. ⚠️ THE CLEAREST SENTENCE
     * AVAILABLE WHEN NOBODY HAS ANSWERED, and it needs no assumption at all: "if more than 6% of
     * trials become customers, this pays for itself in the first month." Verified on live plan
     * f816ed6e — a $63.64 goal against $990 of gross profit per sale needs 6.4%.
     */
    // ⚠️ FROM THE RAW RATIO, NOT `requiredMultiple`. That field is already rounded to 2 places, so
    // deriving a percentage from it rounds twice: a 0.0643 ratio became 0.06 and then 6% instead of
    // 6.43%. Small here, and the kind of drift that makes two figures on one page disagree.
    close_rate_to_clear_in_one_period_pct: grossPerSale > 0 ? round2((goal / grossPerSale) * 100) : null,
    /**
     * A worked example when both inputs are missing, so the sentence lands. Deliberately anchored on
     * a ROUND, STATED assumption rather than a cited benchmark — the whole point is to stop
     * borrowing a number and calling it a forecast, and "if a quarter convert" is transparently an
     * illustration in a way "the industry rate is 27.5%" is not.
     *
     * ⚠️ A FRACTIONAL PERIOD IS NOT A SENTENCE YOU CAN SAY TO AN OWNER. Live plan f816ed6e needs a
     * multiple of 0.06, which came out as "at 25% converting → 0.24 periods" — arithmetically right
     * and gibberish to read. When the illustrative rate already clears it inside one period,
     * `clears_in_first_period` says so and the periods figure is dropped rather than printed.
     */
    example: known || !requiredMultiple ? null : (
      requiredMultiple <= 0.25
        ? { if_close_rate_pct: 25, clears_in_first_period: true }
        : { if_close_rate_pct: 25, then_periods_needed: round2(requiredMultiple / 0.25) }
    ),
    missing: [
      ...(rate == null ? ["close_rate"] : []),
      ...(stayed == null ? ["periods_retained"] : []),
    ],
  };
}
