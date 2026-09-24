/**
 * The owner coming back with something new, after the campaign is built.
 *
 * ⚠️ EVERY STEP BEFORE THE BUILD READS THE OWNER'S WORDS AND THIS ONE DID NOT, which made the
 * plan a thing you could talk at. Measured on the flow as it stood: `advanceCampaignFlow` runs
 * only while `inCampaignFlow(phase)`, and the review step is not in that set, so a margin typed
 * after the draft existed reached nothing. `saveProductFacts` writes a fact only for a gap that
 * was ASKED, and a close rate lives ONLY on `research.intake` — where `recordStrategy` reads it
 * — so "actually a third of them close" was a sentence Blot could agree with and then price
 * nothing on. The owner had every reason to think they had told it.
 *
 * What is here is the two cheap reads that decide whether the turn has new information in it at
 * all, and the diff that says what moved. Pure: no model call, no IO. The extraction it gates is
 * the expensive half, and a review turn is usually a question rather than a fact.
 */

/**
 * A number the plan is priced on, rather than a number in a sentence.
 *
 * ⚠️ A DIGIT ALONE IS NOT ENOUGH. "change ad 2's hook" and "make it 3 ad sets" carry digits on
 * every other review turn, and running the intake read on each would spend a model call per
 * message to verify nothing. A quantity NEXT TO one of the words the plan is actually priced on
 * is the cheapest honest signal that the owner is stating a fact.
 *
 * ⚠️ AND A DIGIT IS NOT THE ONLY WAY TO WRITE ONE. "about a third of my leads close" is the
 * sentence an owner actually types and it contains no digit at all — the first version of this
 * gate dropped it, which is the exact failure the gate exists to prevent. The intake read itself
 * documents the same shapes ("25 for '1 in 4'"), so the two agree about what a quantity looks
 * like. The asymmetry decides the tuning: a false positive costs one fast read that verifies
 * nothing, and a false negative silently drops the number the whole plan is priced on.
 */
const FACT_WORDS = /\b(margin|cogs|cost|costs|price|prices|priced|pricing|aov|order value|close|closes|closing|convert|converts|conversion|worth|value|ltv|lifetime|retention|churn|stay|stays|month|months|budget|spend|cpa|cpl|cpc|roas)\b|[%$€£]/i;
const QUANTITY = /\d|\b(half|third|thirds|quarter|quarters|fifth|fifths|tenth|tenths|double|triple|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|most|none)\b/i;

/**
 * Them saying they DID something. It carries no number and is the only signal there is: a
 * landing page they rebuilt, a pixel they installed, a link they added. Nothing Blot can read
 * from the account tells it the owner considers the thing handled.
 */
const DID_IT = /\b(fixed|fixing|changed|changing|updated|updating|added|adding|installed|implemented|set up|setup|sorted|swapped|rebuilt|redid|redone|rewrote|raised|lowered|dropped|corrected|connected|enabled|mapped|published|deployed|took care of|handled|done)\b/i;

/** Their words, lowercased and stripped of the markdown a tab leaves behind. */
const said = (text) => String(text || "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim();

/** Worth spending the intake read on: a fact stated, or a change claimed. */
export function ownerToldUsSomething(text) {
  const s = said(text);
  if (!s) return false;
  return (QUANTITY.test(s) && FACT_WORDS.test(s)) || DID_IT.test(s);
}

/** Only the claim half, which is what asks whether an open item can be closed. */
export function ownerClaimsAFix(text) {
  const s = said(text);
  return Boolean(s) && DID_IT.test(s);
}

/**
 * The intake fields a plan's numbers actually rest on, and what each one moves.
 *
 * ⚠️ THE TWO HALVES ARE DIFFERENT CLAIMS AND THE SPLIT IS THE POINT — the same one
 * `planCommitment` draws for settings. A close rate moves what a result can cost and still pay,
 * so it can turn a sound campaign into one that cannot clear its own break-even. A budget moves
 * only how much data the window buys: cost per result is a market price and does not fall
 * because someone spent less. A read that treats those alike either cries wolf on a budget
 * change or says nothing about a margin that has just broken the plan's whole case.
 */
const MOVES = {
  close_rate_pct: "what a result can cost and still pay for itself",
  lead_value_cents: "what a result can cost and still pay for itself",
  stated_cost_per_result_cents: "the evidence the goal cost rests on",
  objective: "what the campaign buys, so what a result even is",
  daily_budget_cents: "how much data the window buys",
};

/**
 * What changed between the intake the plan was priced on and the intake now.
 *
 * `null` for a value nobody has ever stated, both sides, so a field that is still unknown is
 * never reported as having moved to nothing.
 */
export function factsThatMoved(before, after) {
  const was = before || {};
  const now = after || {};
  return Object.keys(MOVES).reduce((moved, field) => {
    const from = was[field] ?? null;
    const to = now[field] ?? null;
    if (to === null || from === to) return moved;
    return [...moved, { field, from, to, moves: MOVES[field] }];
  }, []);
}
