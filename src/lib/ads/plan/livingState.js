/**
 * livingState — the plan's evolving strategic thread (P7, the living plan).
 *
 * A campaign plan is built once at launch and, until now, frozen: the analyzer
 * re-derived judgment from scratch every run and never wrote anything back. The
 * living_state is the ONE object that gives the plan continuity — the analyzer
 * reads it as its baseline ("last time you decided X and were watching for Y")
 * and writes an updated one back after each analysis.
 *
 * Shape (all under plan_data.living_state):
 *   {
 *     thesis_status: THESIS_STATUS,   // is the launch bet holding?
 *     phase: LIVING_PHASE,            // the analyst's strategic read of where we are
 *     decided: [                      // durable conclusions, accumulated (capped)
 *       { decision: string, at: ISO }
 *     ],
 *     watching_for: [                 // the CURRENT state-triggered decision points —
 *       { watch: string, decision: string }   // replaced each run, LLM-authored,
 *     ],                              // grounded in the break-even bar. P8's monitor reads these.
 *     updated_at: ISO,
 *     updated_by: "analysis" | "monitor" | "user",
 *     analysis_count: number,
 *   }
 *
 * What this is NOT: an autonomous execution engine. watching_for entries are
 * Blot's STATED triggers + intended decision, not actions it takes on its own.
 * Every real change still routes through lifecycle_actions → user approval.
 * Deterministic detection (P8 monitor) / LLM decision (analysis) / human execution.
 *
 * Design: watching_for REPLACES the inert game_plan calendar (fixed day 1/3/7/14
 * checkpoints nothing ever fired). Decision points are conditions, not dates —
 * "if CPA stays above break-even 2 more days → kill", not "review on day 7".
 */

import { isUpperFunnelObjective } from "@/lib/ads/business/objectiveMapping";

// The analyst's read of whether the launch bet is holding. Drives how the next
// read frames itself and whether a version bump is warranted.
export const THESIS_STATUSES = Object.freeze([
  "too_early", // not enough signal to judge yet (still in learning)
  "holding",   // tracking to the launch thesis
  "at_risk",   // drifting from the thesis — one or more watch-fors close to tripping
  "broken",    // the thesis failed — the bet did not pan out
  "proven",    // the thesis is confirmed — time to scale or lock in
]);

// The analyst's strategic phase — plain-language where-are-we, distinct from the
// mechanical campaign_plans.current_phase (which tracks Meta's learning status).
export const LIVING_PHASES = Object.freeze([
  "learning",      // gathering first signal, pre learning-exit
  "reading",       // enough signal to start judging ads / audiences
  "scaling",       // a winner found, pushing budget
  "fixing",        // a funnel/creative problem is being worked
  "winding_down",  // the test is concluding (budget exhausting or killed)
  "holding",       // stable, watching, no move warranted right now
]);

// Keep the durable decision log bounded — the last N conclusions are the useful
// context; older ones crystallize into product_learnings at campaign end anyway.
const MAX_DECIDED = 12;
const MAX_WATCHING_FOR = 8;

function isIso(v) {
  return typeof v === "string" && v.length > 0;
}

/**
 * Read the living_state off a plan, normalized (or null when absent / empty).
 * Tolerant of partial/legacy shapes so a malformed field never throws the read.
 */
export function readLivingState(planData) {
  const ls = planData?.living_state;
  if (!ls || typeof ls !== "object") return null;
  const decided = Array.isArray(ls.decided)
    ? ls.decided
        .map((d) => (d && typeof d.decision === "string" && d.decision.trim()
          ? { decision: d.decision.trim(), at: isIso(d.at) ? d.at : null }
          : null))
        .filter(Boolean)
    : [];
  const watching_for = Array.isArray(ls.watching_for)
    ? ls.watching_for
        .map((w) => (w && typeof w.watch === "string" && w.watch.trim()
          ? { watch: w.watch.trim(), decision: typeof w.decision === "string" ? w.decision.trim() : "" }
          : null))
        .filter(Boolean)
    : [];
  // Nothing meaningful recorded yet → treat as absent so the read doesn't render
  // an empty scaffold.
  if (!decided.length && !watching_for.length && !ls.thesis_status && !ls.phase) return null;
  return {
    thesis_status: THESIS_STATUSES.includes(ls.thesis_status) ? ls.thesis_status : null,
    phase: LIVING_PHASES.includes(ls.phase) ? ls.phase : null,
    decided,
    watching_for,
    updated_at: isIso(ls.updated_at) ? ls.updated_at : null,
    updated_by: ls.updated_by || null,
    analysis_count: Number.isFinite(ls.analysis_count) ? ls.analysis_count : decided.length ? null : 0,
  };
}

/**
 * Normalize a raw living-state update (typically the analyzer's LLM output) into
 * the stored shape. Drops junk, clamps enums, trims strings. Returns null when
 * there's nothing worth writing (no status, no phase, no decisions, no watch-fors)
 * so a no-op analysis never bumps the plan.
 */
export function normalizeLivingStateUpdate(update) {
  if (!update || typeof update !== "object") return null;
  const thesis_status = THESIS_STATUSES.includes(update.thesis_status) ? update.thesis_status : null;
  const phase = LIVING_PHASES.includes(update.phase) ? update.phase : null;

  const newDecisions = Array.isArray(update.decided)
    ? update.decided
        .map((d) => {
          const text = typeof d === "string" ? d : d?.decision;
          return typeof text === "string" && text.trim() ? text.trim() : null;
        })
        .filter(Boolean)
    : [];

  const watching_for = Array.isArray(update.watching_for)
    ? update.watching_for
        .map((w) => {
          if (typeof w === "string") return w.trim() ? { watch: w.trim(), decision: "" } : null;
          if (w && typeof w.watch === "string" && w.watch.trim()) {
            return { watch: w.watch.trim(), decision: typeof w.decision === "string" ? w.decision.trim() : "" };
          }
          return null;
        })
        .filter(Boolean)
        .slice(0, MAX_WATCHING_FOR)
    : [];

  if (!thesis_status && !phase && !newDecisions.length && !watching_for.length) return null;
  return { thesis_status, phase, newDecisions, watching_for };
}

/**
 * Pure read-modify-write: fold a normalized update into a plan's living_state and
 * return a NEW plan_data (never mutates). Mirrors pinPlanPixel — the caller
 * persists the result via the existing campaign_plans update path.
 *
 * Merge semantics:
 *   - thesis_status / phase: replaced when the update names one (else kept).
 *   - decided: APPENDED (durable history), deduped by text, capped to MAX_DECIDED.
 *   - watching_for: REPLACED — each analysis restates the CURRENT watch-list, it
 *     is forward-looking, not accumulated.
 *
 * @param {Object} planData
 * @param {Object} update - raw analyzer output (run through normalizeLivingStateUpdate here)
 * @param {{ at?: string, by?: string }} [opts]
 * @returns {Object} new plan_data (unchanged reference when the update is a no-op)
 */
export function applyLivingStateUpdate(planData, update, { at = null, by = "analysis" } = {}) {
  const norm = normalizeLivingStateUpdate(update);
  if (!norm) return planData || {};

  const pd = planData || {};
  const prev = pd.living_state && typeof pd.living_state === "object" ? pd.living_state : {};
  const stamp = isIso(at) ? at : null;

  const prevDecided = Array.isArray(prev.decided) ? prev.decided : [];
  const seen = new Set(prevDecided.map((d) => (d?.decision || "").toLowerCase()));
  const appended = norm.newDecisions
    .filter((text) => !seen.has(text.toLowerCase()))
    .map((text) => ({ decision: text, at: stamp }));
  const decided = [...prevDecided, ...appended].slice(-MAX_DECIDED);

  const living_state = {
    thesis_status: norm.thesis_status ?? (THESIS_STATUSES.includes(prev.thesis_status) ? prev.thesis_status : null),
    phase: norm.phase ?? (LIVING_PHASES.includes(prev.phase) ? prev.phase : null),
    decided,
    // watching_for is the current watch-list — replace with what the update
    // named. Only fall back to the prior list when the update named none, so a
    // watch-list is never silently wiped by an analysis that didn't restate it.
    watching_for: norm.watching_for.length
      ? norm.watching_for
      : (Array.isArray(prev.watching_for) ? prev.watching_for : []),
    updated_at: stamp,
    updated_by: by,
    analysis_count: (Number.isFinite(prev.analysis_count) ? prev.analysis_count : 0) + 1,
  };

  return { ...pd, living_state };
}

// Plain-money for a watch-for string. Break-even is usually double digits (whole
// dollars read cleaner); a cost-per-result can be sub-dollar (a 45¢ click), so
// keep cents there. Never renders "$0" for a real sub-dollar cost.
function money(cents) {
  if (cents == null || !Number.isFinite(cents)) return null;
  const d = cents / 100;
  return d >= 10 ? `$${Math.round(d)}` : `$${d.toFixed(2)}`;
}

function conversionSeedWatchFors(breakEvenCpaCents) {
  const w = [
    {
      watch: "Meta's learning phase hasn't cleared (~50 conversions) after the first week",
      decision: "hold the read — too early to judge; check the budget is pacing toward ~50 conversions a week",
    },
  ];
  const be = money(breakEvenCpaCents);
  if (be) {
    w.push({
      watch: `Cost per sale settles above the ${be} break-even for 2+ days once learning clears`,
      decision: "reassess — the economics aren't clearing; fix the funnel or kill it",
    });
  }
  w.push({
    watch: "Spend keeps adding up with no conversions",
    decision: "check the pixel is firing and the landing page converts before spending more",
  });
  return w;
}

function upperFunnelSeedWatchFors(expectedCostPerResultCents, projectedWeeklyResults) {
  const w = [];
  const cpr = money(expectedCostPerResultCents);
  w.push(cpr
    ? {
        watch: `Cost per result settles above ${cpr} once delivery stabilizes`,
        decision: "reassess targeting or creative — the reach is getting expensive",
      }
    : {
        watch: "Cost per result settles higher than the launch estimate once delivery stabilizes",
        decision: "reassess targeting or creative — this run sets the baseline",
      });
  if (Number.isFinite(projectedWeeklyResults) && projectedWeeklyResults > 0) {
    w.push({
      watch: `Weekly results run well under the ~${Number(projectedWeeklyResults).toLocaleString()} projected`,
      decision: "widen the audience or raise the budget to hit the volume",
    });
  }
  w.push({
    watch: "Frequency climbs while results stay flat (creative fatigue)",
    decision: "refresh the creative",
  });
  return w;
}

/**
 * Seed the INITIAL living_state at plan build, so a plan carries state-triggered
 * watch-fors from launch — before the first analysis runs (for P8's monitor and
 * for the first read's continuity framing). This is a grounded DEFAULT, not a
 * rigid engine: the first LLM analysis reads it and replaces watching_for with
 * real judgment. It also fixes the long-standing gap where upper-funnel plans got
 * EMPTY scale/pause rules — they now launch with real cost-per-result watch-fors.
 *
 * Deterministic on purpose (there's no analysis LLM call at build time), grounded
 * in the plan's own bar. Returns null when the objective is unknown (nothing to
 * ground) — the plan still builds; the first analysis seeds the thread instead.
 *
 * @param {{
 *   objective: string|null,               // SALES / OUTCOME_SALES / TRAFFIC / ...
 *   breakEvenCpaCents?: number|null,       // conversion objectives
 *   expectedCostPerResultCents?: number|null, // upper-funnel objectives
 *   projectedWeeklyResults?: number|null,  // upper-funnel objectives
 * }} input
 * @returns {Object|null} an initial living_state, or null
 */
export function seedLivingState({
  objective = null,
  breakEvenCpaCents = null,
  expectedCostPerResultCents = null,
  projectedWeeklyResults = null,
} = {}) {
  if (!objective) return null;
  const watching_for = isUpperFunnelObjective(objective)
    ? upperFunnelSeedWatchFors(expectedCostPerResultCents, projectedWeeklyResults)
    : conversionSeedWatchFors(breakEvenCpaCents);
  return {
    thesis_status: "too_early",
    phase: "learning",
    decided: [],
    watching_for,
    updated_at: null,
    updated_by: "plan_build",
    analysis_count: 0,
  };
}

/**
 * Did the strategic thread MATERIALLY change — warranting a plan version bump +
 * audit entry? True when the thesis status flips or a new durable decision landed.
 * A watch-list refresh alone (same status, no new decision) is routine and does
 * not bump — mirrors checkVersionBump's "material strategic change" bar.
 */
export function livingStateWarrantsVersionBump(prevPlanData, nextPlanData) {
  const prev = prevPlanData?.living_state || {};
  const next = nextPlanData?.living_state || {};
  if ((prev.thesis_status || null) !== (next.thesis_status || null)) return true;
  const prevCount = Array.isArray(prev.decided) ? prev.decided.length : 0;
  const nextCount = Array.isArray(next.decided) ? next.decided.length : 0;
  return nextCount > prevCount;
}
