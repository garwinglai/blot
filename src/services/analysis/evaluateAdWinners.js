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

// Confidence tiers, low → high. A read is graded to exactly one.
export const TIERS = ["directional", "low", "moderate", "high"];

// Conversion floors, anchored to Meta's learning phase: an ad set exits
// "learning" at ~50 optimization events / 7 days — the platform's own "enough
// signal to trust it" bar. Per AD the readable volume is lower, so these scale
// the CONFIDENCE, never gate the record out.
const CONV_HIGH = 50; // Meta learning-exit volume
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
  if (metric === "ctr") {
    return { confidence: "directional", confidence_reasons: ["no conversions yet — ranked on click-through only, not the actual result"] };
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
  const metric = withConv.length ? "cpa" : "ctr";
  const pool = metric === "cpa" ? withConv : withShare;
  const ranked = [...pool].sort((a, b) =>
    metric === "cpa" ? a.cpa_cents - b.cpa_cents : (b.ctr || 0) - (a.ctr || 0),
  );

  const winner = ranked[0];
  const runnerUp = ranked[1] || null;
  let separationPct = null;
  if (runnerUp) {
    if (metric === "cpa") separationPct = Math.round(((runnerUp.cpa_cents - winner.cpa_cents) / runnerUp.cpa_cents) * 100);
    else if ((runnerUp.ctr || 0) > 0) separationPct = Math.round((((winner.ctr || 0) - runnerUp.ctr) / runnerUp.ctr) * 100);
  }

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

  const reasonMetric = metric === "cpa" ? `$${(winner.cpa_cents / 100).toFixed(2)} cost per result` : `${winner.ctr}% click-through`;
  const winnerRow = {
    ...winner,
    reason: `Best of ${rankable.length} ads at ${reasonMetric}${separationPct != null ? `, ${separationPct}% ahead of the runner-up` : ""}`,
    chiSquareResult: chiSquare,
    confidence: grade.confidence,
    confidence_reasons: grade.confidence_reasons,
    separation_pct: separationPct,
  };

  return {
    level: "ad",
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
 * Evaluate a whole campaign's ads by grouping into ad sets first (the only clean
 * comparison unit) and reading each set on its own. Ads carry `adsetId`; ads with
 * no set id fall into a single "unsegmented" group.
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
    const read = evaluateAdSet(group, { learningStatus: byAdSet[adsetId] || ctx.learningStatus || null, completed: ctx.completed });
    if (read) adSets.push({ adsetId, ...read });
  }
  return { adSets };
}

/**
 * Map a live `fresh` fetch (adSummaries/adSetSummaries) into evaluateAdCohort's
 * input + learning context. One place so the live analyzer and the post-mortem
 * crystallizer feed the evaluator identically. Returns null when there aren't
 * enough ads to compare.
 */
export function cohortFromFresh(fresh, { completed = false } = {}) {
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
  return evaluateAdCohort(ads, { learningStatusByAdSet, completed });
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
    if (!w) continue;
    out.push({
      adset_id: s.adsetId,
      winner_ad_id: w.id,
      metric: s.metric,
      confidence: s.confidence,
      significant: !!s.significance?.p_lt_05,
      meta_allocated: !!s.meta_allocated,
      reason: w.reason || null,
    });
  }
  return out.length ? out : null;
}
