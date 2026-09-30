/**
 * Read-back: turn a product's past campaign learnings into a curated "prior
 * knowledge" object — the shared source that feeds BOTH the fact-sheet prompt
 * (planning + analysis) and the UI disclosure, so what Blot reads and what the
 * user sees can never drift.
 *
 * Stance (per the whole feature): priors are grounded REFERENCE with confidence
 * attached, never rules. Each campaign is a new test. The confidence grades we
 * captured are exactly what lets Blot weigh a proven head-to-head winner
 * differently from a Meta-favored pick or an untested angle — the formatter
 * frames it as reference, and the model forms its own judgment.
 *
 * Deterministic curation of graded facts; the LLM synthesizes meaning.
 */

import { normalizeObjectiveKey } from "@/lib/ads/business/objectiveKey";
import { isProvisionalAssessment } from "@/lib/ads/business/learningAssessments";
import { POOLED_TAGS } from "@/lib/ads/creative/creativeTags";

const TIER_ORDER = ["directional", "low", "moderate", "high"];
const betterTier = (a, b) => (TIER_ORDER.indexOf(a) >= TIER_ORDER.indexOf(b) ? a : b);
const isTrusted = (c) => c === "moderate" || c === "high";

/**
 * Row contract (normalize at the call site to this shape):
 *   { objective, created_at, cpa_cents, roas, daily_budget_cents, duration_days,
 *     optimization_event, winning_angles[], losing_angles[], creative_insights }
 *
 * @param {object[]} rows - past product_learnings rows (each carries product_id)
 * @param {{ objective?: string, productId?: string }} [opts] - current objective
 *   (prefer like-for-like priors) and productId (REQUIRED-in-spirit: learnings are
 *   loaded account-wide, so blending across products is wrong — always scope).
 * @returns {object|null} curated priors, or null when there's nothing to show
 */
export function buildPriorKnowledge(rows, { objective = null, productId = null } = {}) {
  let all = (Array.isArray(rows) ? rows : []).filter(Boolean);
  // Scope to ONE product — the loader pulls account-wide, so without this the
  // economics band + angle history would mix unrelated products.
  if (productId) all = all.filter((r) => r.product_id === productId);
  if (!all.length) return null;

  // Settled (finished) campaigns drive the economics band, creative history, and
  // config baseline — those are the trustworthy priors. Provisional (still-running)
  // learnings are surfaced separately as a labeled in-flight read; they never enter
  // the bands (per feedback_surface_the_llm — the model weighs them, no formula does).
  // Callers name the field differently (analysis: blot_assessment; planner loader:
  // assessment) — read either. Missing → treated as settled (back-compat).
  const assessmentOf = (r) => r.blot_assessment ?? r.assessment ?? null;

  // STRICT same-objective (same product already enforced above). A different
  // objective's economics — e.g. a Lead campaign's cost-per-lead — must NEVER
  // anchor this projection; borrowing it is a category error (a lead is not a
  // sale). When we know the objective and nothing matches, we return null so
  // the caller falls through to the industry funnel instead. Only when the
  // objective is unknown do we keep all rows (we can't gate what we can't
  // identify). Gates BOTH settled and in-flight rows.
  const key = normalizeObjectiveKey(objective);
  const objMatch = (r) => !key || normalizeObjectiveKey(r.objective) === key;
  const settled = all.filter((r) => !isProvisionalAssessment(assessmentOf(r)) && objMatch(r));
  const provisional = all.filter((r) => isProvisionalAssessment(assessmentOf(r)) && objMatch(r));
  const used = settled;
  const objective_matched = !!key && used.length > 0;

  const in_flight = inFlightOf(provisional);
  // Nothing same-objective settled AND nothing same-objective in flight → no
  // usable priors.
  if (!used.length && !in_flight.length) return null;

  return {
    campaign_count: used.length,
    objective_matched,
    last_run_date: used.map((r) => r.created_at).filter(Boolean).sort().pop() || null,
    economics: economicsOf(used),
    creative: creativeOf(used),
    config: configOf(used),
    // Campaigns still running whose read is already significant — the developing
    // picture, explicitly NOT final. Empty when none are in flight.
    in_flight,
  };
}

// Provisional learnings as a plain, clearly-flagged read: what each still-running
// campaign is showing SO FAR (cost + emerging winning angles). No aggregation —
// the analyzer reads each and weighs it as in-progress, not a settled result.
function inFlightOf(rows) {
  return rows.map((r) => ({
    provisional: true,
    started: r.created_at || null,
    cpa_cents: r.cpa_cents ?? null,
    roas: r.roas ?? null,
    emerging_winning_angles: (r.winning_angles || []).slice(0, 3),
    note: "campaign still running — read as in-progress, not a final result",
  }));
}

// This product's OWN performance band — the baseline to plan from / judge against.
function economicsOf(rows) {
  const cpa = rows.map((r) => r.cpa_cents).filter((v) => v > 0).sort((a, b) => a - b);
  const roas = rows.map((r) => r.roas).filter((v) => v > 0).sort((a, b) => a - b);
  const band = (arr) => (arr.length ? { low: arr[0], mid: arr[Math.floor(arr.length / 2)], high: arr[arr.length - 1] } : null);
  return { cpa_cents: band(cpa), roas: band(roas) };
}

// Aggregate creative signal across campaigns, carrying WHY we trust each angle:
// won a fair head-to-head (strongest, esp. repeated), Meta's repeated pick
// (softer), or lost fair tests. Prefer the graded genome observations — and inside
// one, the pooled ANGLE read over the per-ad read, since the question is which
// argument to make again. Fall back to the flat angle lists for older/imported rows
// that lack observations entirely.
function creativeOf(rows) {
  const angles = newTally();
  const tags = Object.fromEntries(POOLED_TAGS.map((dim) => [dim, newTally("value")]));

  rows.forEach((r, i) => {
    const obs = r.creative_insights?.observations;
    if (Array.isArray(obs) && obs.length) {
      for (const o of obs) {
        /**
         * ⚠️ THE ANGLE READ WHEN THE OBSERVATION HAS ONE, THE AD READ OTHERWISE. This is
         * a question about ARGUMENTS — which ones to lead with next time — and once an
         * angle can carry two or three executions, the winning ad's angle is whichever
         * argument got the single luckiest ad, while the angle's own weaker ad files the
         * same argument as a loser. An observation recorded before angles could carry
         * more than one ad has no `angles`, and reads exactly as it always did.
         */
        const read = o.angles || o;
        angles.add(read, o.angles ? (row) => row?.angle : (row) => row?.genome?.angle, i);
        // What kind of ad won (picture, hook type, offer), pooled the same way. Absent on
        // observations recorded before ads carried tags.
        for (const dim of POOLED_TAGS) {
          if (o.tags?.[dim]) tags[dim].add(o.tags[dim], (row) => row?.value, i);
        }
      }
    } else {
      // Flat fallback: our capture already gates these, but the grade wasn't kept.
      for (const a of r.winning_angles || []) angles.flatWin(a, i);
      for (const a of r.losing_angles || []) angles.flatLoss(a, i);
    }
  });

  const tagSummary = Object.fromEntries(
    Object.entries(tags).map(([dim, t]) => [dim, t.summary()]).filter(([, v]) => v.proven.length || v.meta_favored.length || v.weak.length),
  );
  return { ...angles.summary(), ...(Object.keys(tagSummary).length && { tags: tagSummary }) };
}

/**
 * One running count of wins and losses per key (an angle, or a tag value), carrying WHY each
 * is trusted: a fair head-to-head win (strongest, esp. repeated), Meta's repeated pick
 * (softer), or fair losses. A Meta-starved ad is never condemned.
 */
function newTally(keyName = "angle") {
  const acc = new Map(); // key -> { wonFair, wonMeta, lostFair, bestFair, campaigns:Set }
  const get = (a) => {
    if (!acc.has(a)) acc.set(a, { wonFair: 0, wonMeta: 0, lostFair: 0, bestFair: "directional", campaigns: new Set() });
    return acc.get(a);
  };
  return {
    add(read, keyOf, campaign) {
      const w = keyOf(read.winner);
      if (w && isTrusted(read.confidence)) {
        const e = get(w);
        e.campaigns.add(campaign);
        if (read.meta_allocated) e.wonMeta += 1;
        else { e.wonFair += 1; e.bestFair = betterTier(e.bestFair, read.confidence); }
      }
      // Only a FAIR head-to-head can condemn a loser (never a Meta-starved ad).
      if (!read.meta_allocated) {
        for (const l of read.losers || []) {
          const k = keyOf(l);
          if (k) { const e = get(k); e.lostFair += 1; e.campaigns.add(campaign); }
        }
      }
    },
    flatWin(a, campaign) { const e = get(a); e.wonFair += 1; e.bestFair = betterTier(e.bestFair, "moderate"); e.campaigns.add(campaign); },
    flatLoss(a, campaign) { const e = get(a); e.lostFair += 1; e.campaigns.add(campaign); },
    summary() {
      const proven = [], meta_favored = [], weak = [];
      for (const [key, e] of acc) {
        if (e.wonFair >= 1) {
          // A repeated fair win is the strongest signal we can record.
          const confidence = e.wonFair >= 2 ? "high" : e.bestFair;
          proven.push({ [keyName]: key, won_campaigns: e.wonFair, confidence });
        } else if (e.wonMeta >= 1) {
          meta_favored.push({ [keyName]: key, seen_campaigns: e.wonMeta, confidence: e.wonMeta >= 2 ? "moderate" : "low" });
        } else if (e.lostFair >= 1) {
          weak.push({ [keyName]: key, lost_campaigns: e.lostFair });
        }
      }
      // Strongest first.
      proven.sort((a, b) => TIER_ORDER.indexOf(b.confidence) - TIER_ORDER.indexOf(a.confidence) || b.won_campaigns - a.won_campaigns);
      return { proven, meta_favored, weak };
    },
  };
}

// Light config reference — what budget / duration / optimization this product has
// actually run with. Median so a single outlier campaign doesn't skew it.
function configOf(rows) {
  const median = (arr) => { const s = arr.filter((v) => v > 0).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const events = [...new Set(rows.map((r) => r.optimization_event).filter(Boolean))];
  return {
    typical_daily_budget_cents: median(rows.map((r) => r.daily_budget_cents)),
    typical_duration_days: median(rows.map((r) => r.duration_days)),
    optimization_events: events,
  };
}
