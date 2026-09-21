/**
 * What a budget can learn: how much data it brings in, and how much each read needs.
 *
 * Two things can be read from a test. Which side wins on results, once each side has
 * about 25 of them, and how each ad pulls attention, once each has been seen about
 * 5,000 times (the testing playbook's floors). This is a calculator in volumes per week,
 * never a day a call lands on: calls come when the data gets there, and at any real cost
 * other than the goal, a date worked out from the goal is wrong. Nothing here says which
 * test to run or how long to watch it. That is Blot's call, made from these. Pure.
 */
import { formatMoney } from "@/lib/utils/money";
import { RESULTS_TO_CALL_A_WINNER, RESULTS_TO_PRICE_ONE } from "@/lib/ads/business/resultFloors";
import { TESTING_RULES } from "@/playbooks/testingMethodologyPlaybook";

export const RESULTS_TO_CALL = RESULTS_TO_CALL_A_WINNER;
/**
 * ⚠️ PRICING ONE RESULT AND COMPARING TWO ADS ARE DIFFERENT QUESTIONS, AND THIS FILE USED TO
 * ANSWER BOTH WITH 25. So the strategy document promised the owner that a first read of what a
 * lead costs needed ~25 of them, while the analyzer called that cost readable at 10 — and a live
 * read said the quieter number back to them: "about 63 days from the ~10 leads Meta needs to
 * trust a cost figure", on a campaign whose own plan had said 25. Same campaign, two numbers,
 * and the owner had already spent the money by the time they saw the second one.
 */
export const RESULTS_TO_PRICE = RESULTS_TO_PRICE_ONE;
export const VIEWS_TO_COMPARE = TESTING_RULES.MIN_IMPRESSIONS;

const count = (n) => (n < 10 ? String(Math.round(n * 10) / 10) : Math.round(n).toLocaleString("en-US"));

export function describeTestReads({ budgetCents, costCents, cpmCents = null, noun = "result", currency = "USD" }) {
  if (!(budgetCents > 0 && costCents > 0)) return null;
  const money = (c) => formatMoney(c, currency);
  const results = `At ${money(budgetCents)} a day and a ${money(costCents)} goal per ${noun}, the budget brings in about ${count((budgetCents * 7) / costCents)} ${noun}s a week. A first read of what a ${noun} really costs needs about ${RESULTS_TO_PRICE} of them, and calling a winner needs about ${RESULTS_TO_CALL} for each side compared.`;
  if (!(cpmCents > 0)) return results;
  return `${results} At about ${money(cpmCents)} per 1,000 views it buys about ${count((budgetCents * 7 * 1000) / cpmCents)} views a week, and comparing how ads pull attention needs about ${VIEWS_TO_COMPARE.toLocaleString("en-US")} views each.`;
}
