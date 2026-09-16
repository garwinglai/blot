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
import { MIN_CONVERSIONS_PER_AD } from "@/lib/ads/business/computeTestSize";
import { TESTING_RULES } from "@/playbooks/testingMethodologyPlaybook";

export const RESULTS_TO_CALL = MIN_CONVERSIONS_PER_AD;
export const VIEWS_TO_COMPARE = TESTING_RULES.MIN_IMPRESSIONS;

const count = (n) => (n < 10 ? String(Math.round(n * 10) / 10) : Math.round(n).toLocaleString("en-US"));

export function describeTestReads({ budgetCents, costCents, cpmCents = null, noun = "result", currency = "USD" }) {
  if (!(budgetCents > 0 && costCents > 0)) return null;
  const money = (c) => formatMoney(c, currency);
  const results = `At ${money(budgetCents)} a day and a ${money(costCents)} goal per ${noun}, the budget brings in about ${count((budgetCents * 7) / costCents)} ${noun}s a week. A first read of what a ${noun} really costs needs about ${RESULTS_TO_CALL} of them, and calling a winner needs about ${RESULTS_TO_CALL} for each side compared.`;
  if (!(cpmCents > 0)) return results;
  return `${results} At about ${money(cpmCents)} per 1,000 views it buys about ${count((budgetCents * 7 * 1000) / cpmCents)} views a week, and comparing how ads pull attention needs about ${VIEWS_TO_COMPARE.toLocaleString("en-US")} views each.`;
}
