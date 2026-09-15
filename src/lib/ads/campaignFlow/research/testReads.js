/**
 * What a budget can learn, and how soon: the facts a test is designed from.
 *
 * Two things can be read from a test. Which side wins on results, once each side has
 * about 25 of them, and how each ad pulls attention, once each has been seen about
 * 5,000 times (the testing playbook's floors). Both are worked out from this owner's own
 * budget and goal cost, so every business gets its own numbers. Nothing here says which
 * test to run: that is Blot's call, made from these. Pure.
 */
import { formatMoney } from "@/lib/utils/money";
import { MIN_CONVERSIONS_PER_AD } from "@/lib/ads/business/computeTestSize";
import { TESTING_RULES } from "@/playbooks/testingMethodologyPlaybook";

export const RESULTS_TO_CALL = MIN_CONVERSIONS_PER_AD;
export const VIEWS_TO_COMPARE = TESTING_RULES.MIN_IMPRESSIONS;

/** Days until each of `sides` has `each` results at this budget and cost. */
export const daysToResults = ({ budgetCents, costCents, sides = 1, each = RESULTS_TO_CALL }) =>
  (budgetCents > 0 && costCents > 0 ? Math.ceil((sides * each * costCents) / budgetCents) : null);

/** Days until each of `sides` has been seen `each` times at this budget and cost per 1,000 views. */
export const daysToViews = ({ budgetCents, cpmCents, sides = 1, each = VIEWS_TO_COMPARE }) =>
  (budgetCents > 0 && cpmCents > 0 ? Math.ceil((sides * each * cpmCents) / 1000 / budgetCents) : null);

const days = (n) => `about ${n} day${n === 1 ? "" : "s"}`;

export function describeTestReads({ budgetCents, costCents, cpmCents = null, noun = "result", currency = "USD" }) {
  if (!(budgetCents > 0 && costCents > 0)) return null;
  const money = (c) => formatMoney(c, currency);
  const byResults = [2, 3, 4].map((sides) => `${sides} ${days(daysToResults({ budgetCents, costCents, sides }))}`).join(", ");
  const results = `At ${money(budgetCents)} a day and a ${money(costCents)} goal per ${noun}, a first read of what a ${noun} really costs (about ${RESULTS_TO_CALL} ${noun}s) takes ${days(daysToResults({ budgetCents, costCents }))}. Calling a winner on ${noun}s takes about ${RESULTS_TO_CALL} for each side compared: ${byResults}.`;
  if (!(cpmCents > 0)) return results;
  const byViews = [2, 4, 6].map((sides) => `${sides} ads ${days(daysToViews({ budgetCents, cpmCents, sides }))}`).join(", ");
  return `${results} Comparing how ads pull attention takes about ${VIEWS_TO_COMPARE.toLocaleString("en-US")} views each, at about ${money(cpmCents)} per 1,000 views: ${byViews}.`;
}
