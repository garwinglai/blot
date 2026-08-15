/**
 * Where an enrolled account stands, in one word.
 *
 * Pure so the rule that decides "we owe this person money" is testable without
 * a database. Five outcomes, and the order they're checked in matters:
 *
 *   Not started     — paid and qualified, but no campaign has gone live, so the
 *                     three months haven't begun. Checked FIRST: these rows have
 *                     no term end and no result, and every test below would read
 *                     that emptiness as a term that ended badly.
 *   Made it back    — the ads earned the subscription cost. Nothing is owed, and
 *                     this wins even mid-term, because it can't be undone by the
 *                     rest of the term going badly.
 *   In progress     — term still running and results still short.
 *   Refund owed     — term over, all rules met, results short. The one that costs
 *                     money, so it sorts to the top of the table.
 *   Did not qualify — term over, rules unmet.
 *
 * "Refund owed" is a flag to go look, not a payout instruction. The terms also
 * ask the user to reach out, and "use Blot to run and optimize" is a judgment
 * that gets settled in that conversation rather than by a query.
 */

export const MADE_IT_BACK = "Made it back";
export const REFUND_OWED = "Refund owed";
export const NOT_STARTED = "Not started";

export function standingFor(row) {
  const allRules = row.rules?.length > 0 && row.rulesMet === row.rules.length;

  if (row.pending) return { label: NOT_STARTED, tone: "neutral" };
  if (row.result?.done) return { label: MADE_IT_BACK, tone: "good" };
  if (row.daysLeft > 0) return { label: "In progress", tone: "neutral" };
  return allRules
    ? { label: REFUND_OWED, tone: "warn" }
    : { label: "Did not qualify", tone: "muted" };
}

/**
 * Totals for the header. Exposure is the honest worst case: every term still
 * running whose ads haven't yet earned the subscription back. Some of those will
 * come good and some will miss a rule, but this is the number that matters if
 * none of them do.
 *
 * Not-started rows are counted separately and add nothing to exposure. They have
 * no term and no result yet, so folding them into either number would be
 * inventing a liability that doesn't exist until they launch.
 */
export function summarize(rows) {
  const standings = rows.map(standingFor);
  const notStarted = standings.filter((s) => s.label === NOT_STARTED).length;
  return {
    enrolled: rows.length - notStarted,
    notStarted,
    owed: standings.filter((s) => s.label === REFUND_OWED).length,
    owedUsd: rows.reduce(
      (sum, row, i) => sum + (standings[i].label === REFUND_OWED ? row.result?.target || 0 : 0),
      0
    ),
    exposureUsd: rows.reduce(
      (sum, row, i) => sum + (standings[i].label === "In progress" ? row.result?.target || 0 : 0),
      0
    ),
  };
}

/** Money first: what we owe, then what's still open, then everyone settled. */
const ORDER = {
  [REFUND_OWED]: 0,
  "In progress": 1,
  [NOT_STARTED]: 2,
  "Did not qualify": 3,
  [MADE_IT_BACK]: 4,
};

export function sortRows(rows) {
  return [...rows].sort((a, b) => {
    const rank = ORDER[standingFor(a).label] - ORDER[standingFor(b).label];
    return rank !== 0 ? rank : a.daysLeft - b.daysLeft;
  });
}
