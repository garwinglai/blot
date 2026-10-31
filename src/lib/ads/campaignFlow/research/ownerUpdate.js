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
/**
 * ⚠️ THE RESULT NOUNS ARE IN HERE, AND LEAVING THEM OUT DROPPED REAL ANSWERS. Probed against the
 * messages an owner sends to the two questions a live plan was actually asking: "roughly a fifth
 * become paying customers" and "one in five sign up and stick around" both went unheard, because
 * the list had the VERBS of conversion and none of its NOUNS. Those two sentences are the answer to
 * "what share become customers" — the single most valuable number the owner can still give.
 *
 * ⚠️ AND BUDGET AND SPEND ARE DELIBERATELY ABSENT. A budget is a PLAN setting: it changes through
 * edit_plan with action propose with the owner's approval, and `repriceCommitment` already re-derives what it
 * means for volume at read time. While "budget" was in here, "change the budget to $80/day" bought
 * a paid research re-read and left the intake's budget disagreeing with the plan's — two layers
 * holding one number. See MOVES.
 */
const FACT_WORDS = /\b(margin|cogs|cost|costs|price|prices|priced|pricing|aov|order value|close|closes|closing|convert|converts|converted|conversion|worth|value|ltv|lifetime|retention|churn|stay|stays|stick|month|months|paying|customer|customers|signup|signups|sign up|trial|trials|lead|leads|sale|sales|subscriber|subscribers|cpa|cpl|cpc|roas)\b|[%$€£]/i;
const QUANTITY = /\d|\b(half|third|thirds|quarter|quarters|fifth|fifths|tenth|tenths|double|triple|one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|most|none)\b/i;

/**
 * Them saying they DID something. It carries no number and is the only signal there is: a
 * landing page they rebuilt, a pixel they installed, a link they added. Nothing Blot can read
 * from the account tells it the owner considers the thing handled.
 */
const DID_IT = /\b(fixed|fixing|changed|changing|updated|updating|added|adding|installed|implemented|set up|setup|sorted|swapped|rebuilt|redid|redone|rewrote|raised|lowered|dropped|corrected|connected|enabled|mapped|published|deployed|took care of|handled|done|faster|quicker|live now|now live)\b/i;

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
 * ⚠️ ONLY THE THREE THAT LIVE NOWHERE ELSE. A close rate, what a result is worth, and what one
 * costs them today are recorded on the intake and read straight back by `recordStrategy` — no
 * other surface holds them, so this is the only thing that can notice them changing. They move
 * what a result can cost and still pay, which is what can turn a sound campaign into one not worth
 * running.
 *
 * ⚠️ THE PLAN'S OWN SETTINGS ARE NOT HERE, AND WERE, WHICH COST A PAID READ PER MESSAGE. Budget,
 * window and objective change through `edit_plan with action propose` under the owner's approval, and
 * `repriceCommitment` re-derives what they mean for volume on every read. Reporting them here made
 * "change the budget to $80/day" trigger the research re-read and write an intake budget the plan
 * did not agree with — two layers holding one number, which is the failure this file exists to
 * avoid. A settings request now falls through to the quiet brief, where Blot proposes the edit.
 */
const MOVES = {
  close_rate_pct: "what a result can cost and still pay for itself",
  lead_value_cents: "what a result can cost and still pay for itself",
  stated_cost_per_result_cents: "the evidence the goal cost rests on",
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

/**
 * The retention gap, re-opened for an answer that arrives after the gap list has closed.
 *
 * ⚠️ LIVE, plan 314c9928 on 2026-09-25, and it was silent. The owner answered the close rate; the
 * re-read that answer triggered re-derived the gaps and came back with an EMPTY list; the owner
 * then answered the second question ("most subscribers stay about 9 months") and `saveFacts` had no
 * `customer_lifetime` gap left to attach it to, so it wrote nothing. Blot read the 9 months
 * straight off the transcript, did the arithmetic correctly, and settled the item — so the reply
 * looked perfect while `business_economics.ltv_cents` still said eight months. The next analysis
 * would have priced this campaign on a number the owner had already corrected.
 *
 * ⚠️ RETENTION ONLY, AND THAT LIMIT IS THE POINT. `saveFacts` gates on gaps that were ASKED so a
 * loose read cannot overwrite a margin nobody questioned, and that guard is right. But retention is
 * the one fact with no other way in: there is no save tool for it, `recordStrategy` cannot read it,
 * and the plan's own still-open list is what asked for it. A margin or a price stays with
 * `save_fact with action product`, which takes the owner's yes first.
 */
export function withLifetimeGap(gaps, verified) {
  const v = verified || {};
  const answered = v.subscriber_months > 0 || v.lifetime_value_cents > 0;
  const list = gaps || [];
  if (!answered || list.some((g) => g?.id === "customer_lifetime")) return list;
  return [...list, { id: "customer_lifetime", label: "How long a subscriber stays", fix: { kind: "ask" } }];
}
