/**
 * Confound-aware per-ad fact computer, for Blot's learning loop.
 *
 * The job here is NOT to crown a winner and stamp it "high confidence." It's to
 * turn a campaign's per-ad metrics into honest, comparable FACTS — including the
 * facts that say "don't trust this comparison" — so read-time interpretation (the
 * LLM planning the next campaign) reasons from grounded numbers instead of a
 * pre-baked verdict.
 *
 * Two design commitments:
 *
 * 1. Compare WITHIN an ad set, never across the campaign. Ads in different ad
 *    sets ran against different audiences / optimization events, so their CPAs
 *    aren't comparable. The only semi-clean read is between ads that shared a set.
 *
 * 2. Handle CBO and ABO by MEASURING allocation, not presuming it. On Meta, the
 *    platform decides how much delivery each ad gets — often lopsidedly, early,
 *    on thin data. When one ad captured most of the impressions, its low CPA is
 *    entangled with Meta's bet and can't be cleanly credited to the creative. We
 *    flag that (winner impression share) rather than pretending the test was fair.
 *    A balanced split reads clean whether the campaign was CBO or ABO; a lopsided
 *    one reads confounded either way. Allocation is the signal, not the budget mode.
 *
 * Never silent: a real-but-thin or confounded lead is still returned — flagged
 * `directional`/`low` — so Blot sees the hint and re-tests rather than trusting it.
 * The grade carries its raw drivers so the LLM can re-weigh (no invented scores).
 *
 * Inputs are ledger units: cpa_cents + spend_cents in cents, ctr a percent,
 * conversions/impressions counts (the Meta ads transform emits exactly this).
 */

import { TESTING_RULES } from "@/playbooks/testingMethodologyPlaybook";
import { META_LEARNING_EVENTS_PER_WEEK } from "@/lib/ads/business/resultFloors";
import { POOLED_TAGS } from "@/lib/ads/creative/creativeTags";

// Confidence tiers, low → high. A read is graded to exactly one.
export const TIERS = ["directional", "low", "moderate", "high"];

// Conversion floors, anchored to Meta's learning phase: an ad set exits
// "learning" at ~50 optimization events / 7 days — the platform's own "enough
// signal to trust it" bar. Per AD the readable volume is lower, so these scale
// the CONFIDENCE, never gate the record out.
const CONV_HIGH = META_LEARNING_EVENTS_PER_WEEK; // Meta learning-exit volume
const CONV_MODERATE = 15;
const CONV_LOW = 5;

// A winner must beat the runner-up's CPA by at least this much to be a real lead
// rather than noise between two similar ads.
const MIN_SEPARATION_PCT = 15;

// When the top ad captured at least this share of its ad set's impressions, Meta
// concentrated delivery on it. That's not noise — Meta's optimizer usually picks
// the converter — but it's a Meta PICK, not a fair head-to-head: entangled with
// this audience/budget/moment, prone to early lock-in, and it leaves the starved
// ad(s) untested. So we tag it `meta_allocated` — a real but softer signal for
// generalizing, strongest when it repeats across campaigns — rather than treating
// it as a clean creative win.
const OVERFED_SHARE = 0.6;

// Chi-square critical values at p<0.05 by degrees of freedom (variants − 1).
// We only need pass/fail at 0.05, so a lookup beats shipping a full CDF.
const CHI2_CRIT_05 = {
  1: 3.841, 2: 5.991, 3: 7.815, 4: 9.488, 5: 11.07,
  6: 12.592, 7: 14.067, 8: 15.507, 9: 16.919, 10: 18.307,
};

const tierIndex = (t) => TIERS.indexOf(t);
const clampTier = (i) => TIERS[Math.max(0, Math.min(TIERS.length - 1, i))];

/**
 * Chi-square test of homogeneity on a 2×N table (converted / not-converted ×
 * variants) — the significance grade behind a ranked winner. Only valid when
 * every expected converted cell ≥ 5 (the standard rule); below that we don't fake
 * a p-value, we say so.
 */
export function chiSquareHomogeneity(ads) {
  const withImpr = ads.filter((a) => (a.impressions || 0) > 0);
  if (withImpr.length < 2) return { method: "directional", passed: false, reason: "too few ads with delivery" };

  const totalImpr = withImpr.reduce((s, a) => s + a.impressions, 0);
  const totalConv = withImpr.reduce((s, a) => s + (a.conversions || 0), 0);
  if (totalConv === 0) return { method: "directional", passed: false, reason: "no conversions" };

  const convRate = totalConv / totalImpr;
  const valid = withImpr.every((a) => a.impressions * convRate >= 5);
  if (!valid) return { method: "directional", passed: false, reason: "expected cell < 5 (too little volume)" };

  let statistic = 0;
  for (const a of withImpr) {
    const expConv = a.impressions * convRate;
    const expNot = a.impressions * (1 - convRate);
    const obsConv = a.conversions || 0;
    const obsNot = a.impressions - obsConv;
    statistic += (obsConv - expConv) ** 2 / expConv + (obsNot - expNot) ** 2 / expNot;
  }
  const df = withImpr.length - 1;
  const critical = CHI2_CRIT_05[df] ?? CHI2_CRIT_05[10];
  return {
    method: "chi_square",
    statistic: Math.round(statistic * 1000) / 1000,
    df,
    critical,
    passed: statistic > critical,
    p_lt_05: statistic > critical,
  };
}

/**
 * Grade a within-ad-set winner into a tier + the reasons that set it. Starts from
 * conversion volume, then adjusts DOWN for weak separation, unstable learning, an
 * early stop, a non-outcome metric, or a lopsided allocation, and UP only when a
 * chi-square actually rejects homogeneity. Every move appends a plain-language
 * reason so the grade is auditable.
 */
export function gradeConfidence({ winnerConversions, separationPct, chiSquare, learningStatus, completed, variantCount, metric, metaAllocated }) {
  const reasons = [];
  if (variantCount < 2) return { confidence: "directional", confidence_reasons: ["only one ad — nothing to compare against"] };
  // ⚠️ KEPT THOUGH evaluateAdSet NO LONGER REACHES IT. A read with no conversions returns
  // through notReadable now and never gets graded at all, which is the stronger version of
  // this rule. This stays for any caller grading a metric of its own: a click-rate ranking
  // is not a verdict, and a grader that would ever bless one is worse than a dead branch.
  if (metric === "ctr") {
    return { confidence: "directional", confidence_reasons: ["ranked on click-through only, which is not the result being bought"] };
  }

  let idx;
  if (winnerConversions >= CONV_HIGH) { idx = tierIndex("high"); reasons.push(`winner drove ${winnerConversions} results (≥${CONV_HIGH}, Meta's learning-exit volume)`); }
  else if (winnerConversions >= CONV_MODERATE) { idx = tierIndex("moderate"); reasons.push(`winner drove ${winnerConversions} results (reasonable sample)`); }
  else if (winnerConversions >= CONV_LOW) { idx = tierIndex("low"); reasons.push(`winner drove ${winnerConversions} results (small sample)`); }
  else { idx = tierIndex("directional"); reasons.push(`winner drove only ${winnerConversions} result(s) — thin`); }

  if (chiSquare?.method === "chi_square") {
    if (chiSquare.passed) { idx = tierIndex("high"); reasons.push(`conversion-rate difference is statistically significant (chi-square ${chiSquare.statistic} > ${chiSquare.critical})`); }
    else { idx = Math.min(idx, tierIndex("moderate")); reasons.push("conversion-rate difference not statistically significant — capped at moderate"); }
  } else {
    idx = Math.min(idx, tierIndex("moderate"));
    reasons.push(`not enough volume for a significance test (${chiSquare?.reason || "directional"})`);
  }

  if (separationPct != null && separationPct < MIN_SEPARATION_PCT) {
    idx = Math.min(idx, tierIndex("low"));
    reasons.push(`winner only ${separationPct}% better than the runner-up — too close to trust`);
  }

  // Meta concentrated delivery on the winner — a real signal (Meta usually feeds
  // the converter), but its pick, not a fair head-to-head, and the starved ad went
  // untested. Cap at moderate: trustworthy enough to lead with, not a clean win,
  // and it earns real weight only when it repeats across campaigns (read-time).
  if (metaAllocated) {
    idx = Math.min(idx, tierIndex("moderate"));
    reasons.push("Meta concentrated delivery on the winner — it's Meta's pick, not a head-to-head test; a real signal, softer for generalizing, and strongest when it repeats across campaigns");
  }

  if (learningStatus === "LEARNING" || learningStatus === "LEARNING_LIMITED") {
    idx = Math.max(0, idx - 1);
    reasons.push(`Meta still in ${learningStatus === "LEARNING_LIMITED" ? "limited learning" : "learning"} — result not yet stable`);
  }

  if (completed === false) {
    idx = Math.min(idx, tierIndex("moderate"));
    reasons.push("campaign stopped before its planned end — partial read");
  }

  return { confidence: clampTier(idx), confidence_reasons: reasons };
}

/**
 * Which ad is pulling more attention, as CONTEXT beside a read that has no winner.
 *
 * ⚠️ NEVER A VERDICT. Click rate measures the thumb stopping, not the wallet opening, and
 * the two come apart hardest on exactly the hooks that win clicks — a pain line can take
 * the click and lose the sale. Reported so Blot can tell an owner what it is seeing early;
 * gated out of every learning path, because `winning_angles` feeds the NEXT campaign and a
 * wrong lesson there compounds.
 *
 * `views_each_ready` says whether this is even a real attention read yet: below the
 * playbook's floor per ad it is a hint about a hint.
 */
function attentionSignal(withShare) {
  const seen = withShare.filter((a) => (a.ctr || 0) > 0);
  if (seen.length < 2) return null;
  const ranked = [...seen].sort((a, b) => (b.ctr || 0) - (a.ctr || 0));
  const [leader, next] = ranked;
  return {
    metric: "ctr",
    leader_id: leader.id,
    leader_ctr: leader.ctr,
    separation_pct: next.ctr > 0 ? Math.round(((leader.ctr - next.ctr) / next.ctr) * 100) : null,
    views_each_ready: ranked.every((a) => (a.impressions || 0) >= TESTING_RULES.MIN_IMPRESSIONS),
    note: "Leading indicator only: click rate is not the result being bought, so this never decides a winner.",
  };
}

/**
 * The honest read when nothing has been bought yet.
 *
 * ⚠️ THIS REPLACED A CTR FALLBACK THAT CROWNED A WINNER. It used to rank on click rate
 * whenever no ad had converted and return that ad in `winners`, floored to `directional`
 * so nothing downstream could trust it. Two things were wrong with that. The grade said
 * "not the actual result" while the shape said "here is your winner", and every consumer
 * had to remember which half to believe. And at a small budget EVERY read is that read, so
 * the learning loop was permanently silent while still reporting winners.
 *
 * A campaign is judged on the conversion it is buying. When there are not enough of them,
 * the answer is "not readable yet", not a different answer to a different question — and
 * that stays true however long it takes, because the projected cost this was all sized
 * against is a benchmark assumption, not a measurement. Results arriving faster than
 * projected is exactly the case a pre-committed proxy would have thrown away.
 */
function notReadable(withShare) {
  return {
    level: "ad",
    readable: false,
    metric: null,
    variantCount: withShare.length,
    winner_impression_share: null,
    meta_allocated: false,
    significance: chiSquareHomogeneity(withShare),
    confidence: "directional",
    confidence_reasons: ["nothing has converted yet, so no ad has won anything — the call waits for results"],
    winners: [],
    losers: [],
    inconclusive: withShare,
    early_signal: attentionSignal(withShare),
  };
}

/**
 * Evaluate ONE ad set's ads: rank on the outcome, measure the allocation, grade.
 * @param {Array} ads - normalized { id, conversions, impressions, ctr, cpa_cents, spend_cents }
 * @param {object} ctx - { learningStatus, completed }
 * @returns {object|null} the ad set's read, or null when < 2 ads delivered.
 */
export function evaluateAdSet(ads, ctx = {}) {
  const rankable = (Array.isArray(ads) ? ads : []).filter((a) => a && a.id && (a.impressions || 0) > 0);
  if (rankable.length < 2) return null;

  const totalImpr = rankable.reduce((s, a) => s + a.impressions, 0);
  const withShare = rankable.map((a) => ({ ...a, impression_share: totalImpr > 0 ? Math.round((a.impressions / totalImpr) * 100) / 100 : null }));

  const withConv = withShare.filter((a) => (a.conversions || 0) > 0 && (a.cpa_cents || 0) > 0);
  // ⚠️ NO CONVERSIONS, NO WINNER — see notReadable. Click rate is reported beside it as a
  // leading indicator and is never the verdict.
  if (!withConv.length) return notReadable(withShare);

  const metric = "cpa";
  const ranked = [...withConv].sort((a, b) => a.cpa_cents - b.cpa_cents);

  const winner = ranked[0];
  const runnerUp = ranked[1] || null;
  const separationPct = runnerUp
    ? Math.round(((runnerUp.cpa_cents - winner.cpa_cents) / runnerUp.cpa_cents) * 100)
    : null;

  const metaAllocated = (winner.impression_share || 0) >= OVERFED_SHARE;
  const chiSquare = chiSquareHomogeneity(withShare);
  const grade = gradeConfidence({
    winnerConversions: winner.conversions || 0,
    separationPct,
    chiSquare,
    learningStatus: ctx.learningStatus || null,
    completed: ctx.completed,
    variantCount: rankable.length,
    metric,
    metaAllocated,
  });

  const reasonMetric = `$${(winner.cpa_cents / 100).toFixed(2)} cost per result`;
  const winnerRow = {
    ...winner,
    reason: `Best of ${rankable.length} ${ctx.noun || "ads"} at ${reasonMetric}${separationPct != null ? `, ${separationPct}% ahead of the runner-up` : ""}`,
    chiSquareResult: chiSquare,
    confidence: grade.confidence,
    confidence_reasons: grade.confidence_reasons,
    separation_pct: separationPct,
  };

  return {
    level: "ad",
    readable: true,
    early_signal: null,
    metric,
    variantCount: rankable.length,
    winner_impression_share: winner.impression_share,
    // Meta concentrated delivery on the winner — its pick, not a fair head-to-head.
    // A real (softer) signal about the winner; says nothing about the starved ads.
    meta_allocated: metaAllocated,
    significance: chiSquare,
    confidence: grade.confidence,
    confidence_reasons: grade.confidence_reasons,
    winners: [winnerRow],
    losers: ranked.slice(1),
    inconclusive: withShare.filter((a) => !ranked.includes(a)),
  };
}

/**
 * The same ad set read again with its ads POOLED INTO THEIR ANGLES.
 *
 * ⚠️ "WHICH AD WON" AND "WHICH ANGLE WON" ARE THE SAME SENTENCE ONLY WHILE AN ANGLE HAS
 * ONE AD. Once an angle can carry two or three executions, the winning ad's angle is
 * whichever angle got the single luckiest execution — an angle whose three ads all
 * placed second beats nothing, and an angle with one strong ad and one weak one lands in
 * the winning list and the losing list at once. Pooling answers the question actually
 * being asked: did THIS ARGUMENT outperform that one, across every way we said it.
 *
 * Pooling is exact, not an average of averages: conversions, impressions and spend add,
 * cost per result is the pooled spend over the pooled conversions, and click rate pools
 * through the clicks each ad's rate implies. The pooled rows then go through the SAME
 * ranking, allocation and grading as the ads did, so an angle read is confounded, thin or
 * Meta-allocated under exactly the same rules — there is no second standard of evidence.
 *
 * Returns null, never a half-read, when: an ad carries no angle (it would pool as a
 * phantom angle and every impression share would be wrong), or the set has fewer than two
 * angles (nothing to compare it to). With one ad per angle every pool holds one ad, so
 * this reproduces the ad read — which is correct, and is why it changes nothing for a
 * campaign built before angles could carry more than one ad.
 */
export function evaluateAngles(ads, { angleOf, ...ctx } = {}) {
  if (typeof angleOf !== "function") return null;

  const pools = new Map();
  for (const a of Array.isArray(ads) ? ads : []) {
    if (!a?.id) continue;
    const key = angleOf(a);
    if (!key) return null;
    if (!pools.has(key)) pools.set(key, { id: key, ad_ids: [], conversions: 0, impressions: 0, clicks: 0, spend_cents: 0 });
    const p = pools.get(key);
    p.ad_ids.push(a.id);
    p.conversions += a.conversions || 0;
    p.impressions += a.impressions || 0;
    // ctr is a percent of THIS ad's impressions, so it only pools back through the
    // clicks it implies. Averaging the percentages would weight a 200-impression ad
    // the same as a 20,000-impression one.
    p.clicks += ((a.ctr || 0) / 100) * (a.impressions || 0);
    p.spend_cents += a.spend_cents || 0;
  }
  if (pools.size < 2) return null;

  const rows = [...pools.values()].map((p) => ({
    ...p,
    ctr: p.impressions > 0 ? Math.round((p.clicks / p.impressions) * 10000) / 100 : 0,
    cpa_cents: p.conversions > 0 ? Math.round(p.spend_cents / p.conversions) : 0,
  }));

  const read = evaluateAdSet(rows, { ...ctx, noun: "angles" });
  return read ? { ...read, level: "angle" } : null;
}

/**
 * The same ad set pooled once per creative tag: by picture, by how the hook opens, by the
 * offer it leads with (creativeTags.js POOLED_TAGS).
 *
 * ⚠️ WHY THIS AND NOT A ONE-CHANGE-AT-A-TIME TEST. Under Meta's current delivery two ads that
 * differ in one thing are not a controlled pair: Meta moves spend to its pick within days,
 * and near-identical ads share one slot. What a campaign CAN teach is which kinds of ad won,
 * and that only adds up when it is read the same way on every campaign. Each dimension is
 * pooled exactly like an angle (evaluateAngles), so it is graded, confounded or starved under
 * the same rules, and a dimension where any ad is untagged returns null rather than a
 * half-read.
 *
 * @returns {object|null} { [dimension]: read } for the dimensions that read, or null.
 */
export function evaluateTags(ads, ctx = {}, tagsOf = null) {
  if (typeof tagsOf !== "function") return null;
  const out = {};
  for (const dim of POOLED_TAGS) {
    const read = evaluateAngles(ads, { ...ctx, angleOf: (a) => tagsOf(a)?.[dim] || null });
    if (read) out[dim] = { ...read, level: dim };
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Evaluate a whole campaign's ads by grouping into ad sets first (the only clean
 * comparison unit) and reading each set on its own. Ads carry `adsetId`; ads with
 * no set id fall into a single "unsegmented" group.
 *
 * `ctx.angleOf` (an ad → its angle key) additionally reads each set by ANGLE, attached
 * as `angles`. Omit it and every set's `angles` is null, which is what a caller with no
 * genome to hand gets.
 *
 * @param {Array} ads - normalized per-ad metrics incl. `adsetId`
 * @param {object} ctx - { learningStatusByAdSet?: {[adsetId]: status}, completed }
 * @returns {{ adSets: Array<{adsetId, ...read}> }} one graded read per ad set with ≥2 delivering ads.
 */
export function evaluateAdCohort(ads, ctx = {}) {
  const groups = new Map();
  for (const a of Array.isArray(ads) ? ads : []) {
    if (!a || !a.id) continue;
    const key = a.adsetId || "unsegmented";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(a);
  }

  const byAdSet = ctx.learningStatusByAdSet || {};
  const adSets = [];
  for (const [adsetId, group] of groups) {
    const setCtx = { learningStatus: byAdSet[adsetId] || ctx.learningStatus || null, completed: ctx.completed };
    const read = evaluateAdSet(group, setCtx);
    if (read) adSets.push({ adsetId, ...read, angles: evaluateAngles(group, { ...setCtx, angleOf: ctx.angleOf }), tags: evaluateTags(group, setCtx, ctx.tagsOf) });
  }
  return { adSets };
}

/**
 * Map a live `fresh` fetch (adSummaries/adSetSummaries) into evaluateAdCohort's
 * input + learning context. One place so the live analyzer and the post-mortem
 * crystallizer feed the evaluator identically. Returns null when there aren't
 * enough ads to compare.
 */
export function cohortFromFresh(fresh, { completed = false, angleOf = null } = {}) {
  const ads = (Array.isArray(fresh?.adSummaries) ? fresh.adSummaries : []).map((a) => ({
    id: a.id,
    adsetId: a.adsetId || null,
    conversions: a.conversions || 0,
    impressions: a.impressions || 0,
    ctr: a.ctr || 0,
    cpa_cents: a.costPerResult || 0,
    spend_cents: a.spend || 0,
  }));
  if (ads.length < 2) return null;
  const learningStatusByAdSet = {};
  for (const s of Array.isArray(fresh?.adSetSummaries) ? fresh.adSetSummaries : []) {
    if (s?.id) learningStatusByAdSet[s.id] = s.learningStatus || null;
  }
  return evaluateAdCohort(ads, { learningStatusByAdSet, completed, angleOf });
}

/**
 * Compact per-ad-set winner lines for the LLM fact sheet — so the analyzer leads
 * with the statistically graded winner ("ad X wins its set, p<0.05") instead of
 * eyeballing per-ad CPA. Null when no set produced a winner.
 */
export function summarizeAdWinners(cohort) {
  const out = [];
  for (const s of cohort?.adSets || []) {
    const w = (s.winners || [])[0];
    // ⚠️ A SET WITH NO WINNER SAYS SO. It used to be skipped, so an ad set with no
    // conversions simply vanished from the fact sheet and Blot answered "which ad is
    // winning" from whatever else was in front of it. "Not readable yet" is an answer.
    if (!w) {
      out.push({
        adset_id: s.adsetId,
        winner_ad_id: null,
        readable: false,
        reason: "No ad has converted yet, so there is no winner to report. The call waits for results.",
        early_signal: s.early_signal || null,
      });
      continue;
    }
    out.push({
      adset_id: s.adsetId,
      winner_ad_id: w.id,
      readable: true,
      metric: s.metric,
      confidence: s.confidence,
      significant: !!s.significance?.p_lt_05,
      meta_allocated: !!s.meta_allocated,
      reason: w.reason || null,
    });
  }
  return out.length ? out : null;
}
