/**
 * Cache + persistence layer for thresholdGenerator.
 *
 * Backs onto two tables (both created in Phase 1):
 *   - ad_outcomes (LEARNINGS tier): per-ad verdict + metrics_at_verdict.
 *     We query for past verdicts in the same canonical bucket and compute
 *     empirical ranges when we have ≥ MIN_LEARNING_SAMPLES per trigger.
 *   - campaign_thresholds (CACHE + STORAGE tier): versioned threshold
 *     storage. Each plan has exactly one is_current=true row. On
 *     regeneration we mark the old row is_current=false and INSERT a new
 *     one with parent_threshold_id pointing to the predecessor.
 *
 * Cache semantics (see [[threshold-cascade]] in memory):
 *   1. Same canonical bucket (industry × product_type × aov_bracket ×
 *      audience_role × budget_tier × optimization_event × objective).
 *   2. Same season quarter (Q1/Q2/Q3/Q4) — fatigue, kill, scale thresholds
 *      shift around holidays.
 *   3. Within TTL_DAYS — sources rot beyond that.
 *
 * Write-through cache: on cache hit from another plan's bucket, we INSERT
 * a NEW row for the current plan with generated_by='cache' and
 * parent_threshold_id pointing to the source row. This keeps RLS clean
 * (every ad_outcomes.threshold_set_id always resolves to a row owned by
 * the same user) and gives each plan its own audit trail.
 *
 * All DB errors fail soft — return null and let the cascade fall through
 * to the next tier. Threshold generation is best-effort; the analyzer
 * still has the LLM tier as a final fallback.
 */

import { createAdminClient } from "@/services/database/admin";
import { seasonQuarter } from "./funnelEstimateCache";

// ── Tunables ──────────────────────────────────────────────────────────────

// Cache freshness window. Sources older than this get re-generated. Mirrors
// funnelEstimateCache's 7d TTL but longer because thresholds are slower-
// changing than CPM/CTR/CVR benchmarks.
const TTL_DAYS = 90;

// Learnings tier minimum sample size per trigger. Below this we don't trust
// the empirical distribution to estimate ranges (too much noise; one outlier
// dominates).
export const MIN_LEARNING_SAMPLES = 5;

// ── Helpers ──────────────────────────────────────────────────────────────

function _admin() {
  return createAdminClient();
}

function _warn(scope, msg) {
  console.warn(`[thresholdCache:${scope}] ${msg}`);
}

/** ISO date N days ago. */
function _isoDaysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

// ── Tier 1: Learnings (ad_outcomes empirical aggregation) ─────────────────

/**
 * Read empirical threshold distributions from ad_outcomes for a given
 * bucket. Returns per-trigger ranges if we have ≥ MIN_LEARNING_SAMPLES;
 * otherwise returns { complete: false, partial: {...} } so the cascade
 * can still fall through but the caller knows what we DO have.
 *
 * Range computation:
 *   - low  = 25th percentile of metric_value
 *   - mid  = median (50th)
 *   - high = 75th percentile
 *
 * Caveats:
 *   - We pull `metrics_at_verdict[metricField]` for each trigger. The
 *     metricField mapping is below — must match the analyzer's verdict
 *     emit shape.
 *   - Only verdict='killed' or 'scaled' rows count (still_running and
 *     inconclusive don't tell us a threshold fired).
 *
 * @param {Object} args
 * @param {string} args.bucketKey - canonicalBucketForOutcomes hash
 * @param {string[]} args.triggers - requested trigger names
 * @returns {Promise<{ complete: boolean, thresholds: Object<string, RangeObj | null>, sample_counts: Object<string, number> }>}
 */
export async function readFromLearnings({ bucketKey, triggers }) {
  if (!bucketKey || !Array.isArray(triggers) || triggers.length === 0) {
    return { complete: false, thresholds: {}, sample_counts: {} };
  }

  try {
    const admin = _admin();
    const { data, error } = await admin
      .from("ad_outcomes")
      .select("trigger_fired, metrics_at_verdict, verdict")
      .eq("bucket_key", bucketKey)
      .in("verdict", ["killed", "scaled"])
      .not("metrics_at_verdict", "is", null);

    if (error) {
      _warn("learnings", `DB error: ${error.message}`);
      return { complete: false, thresholds: {}, sample_counts: {} };
    }

    const rows = data || [];
    const result = { complete: true, thresholds: {}, sample_counts: {} };

    for (const trigger of triggers) {
      const metricField = METRIC_FIELD_FOR_TRIGGER[trigger];
      const values = rows
        .filter((r) => r.trigger_fired === trigger)
        .map((r) => r.metrics_at_verdict?.[metricField])
        .filter((v) => typeof v === "number" && Number.isFinite(v));

      result.sample_counts[trigger] = values.length;

      if (values.length >= MIN_LEARNING_SAMPLES) {
        result.thresholds[trigger] = _computePercentileRange(values, trigger);
      } else {
        result.thresholds[trigger] = null;
        result.complete = false; // any missing trigger → not complete
      }
    }

    return result;
  } catch (err) {
    _warn("learnings", `threw: ${err.message}`);
    return { complete: false, thresholds: {}, sample_counts: {} };
  }
}

/**
 * Metric field on metrics_at_verdict that each trigger watches. Must match
 * what the analyzer writes when firing a verdict. Defined here so the
 * threshold generator and the analyzer share one source of truth.
 *
 * Some triggers (kill_spend_multiplier, scale_roas_floor) don't have a
 * single watch field — they're computed against expected_cpa/budget. We
 * use the metric the verdict resolved against (e.g. realized CPA / expected
 * CPA ratio is stored as `spend_multiplier`).
 */
export const METRIC_FIELD_FOR_TRIGGER = {
  fatigue_frequency: "frequency",
  kill_spend_multiplier: "spend_multiplier",
  scale_roas_floor: "roas",
  hook_failure_threshold: "hook_rate",
  time_floor_days: "days_running",
  consolidation_signal: "consolidation_ratio",
};

/**
 * Percentile range from a numeric array. low=p25, mid=p50, high=p75.
 * Bakes a synthetic source describing the empirical origin (n samples,
 * bucket_key prefix). Confidence ladder:
 *   ≥20 samples → "high"
 *   10-19       → "moderate"
 *   5-9         → "low"
 */
function _computePercentileRange(values, trigger) {
  const sorted = [...values].sort((a, b) => a - b);
  const pct = (p) => {
    const idx = (sorted.length - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    return lo === hi
      ? sorted[lo]
      : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  };
  const confidence =
    values.length >= 20 ? "high" : values.length >= 10 ? "moderate" : "low";
  return {
    low: pct(0.25),
    mid: pct(0.5),
    high: pct(0.75),
    unit: trigger, // caller can map via KNOWN_TRIGGERS
    confidence,
    sources: [
      {
        name: "Blot empirical learnings (ad_outcomes)",
        year: new Date().getUTCFullYear(),
        note: `p25/p50/p75 from ${values.length} past verdicts in this canonical bucket`,
      },
    ],
    reasoning: `Empirical: ${values.length} past verdicts in the same canonical bucket. Range is the 25th-50th-75th percentile of realized values.`,
  };
}

// ── Tier 2: Cache (campaign_thresholds same-bucket, same-season) ──────────

/**
 * Read the most recent campaign_thresholds row matching the bucket +
 * season + freshness window. Returns the full row (id, thresholds JSONB,
 * generated_at, generated_by, llm_confidence, llm_reasoning) on hit; null
 * on miss.
 *
 * @param {Object} args
 * @param {string} args.bucketKey
 * @param {string} args.currentIsoDate - drives season match
 * @param {number} [args.ttlDays=TTL_DAYS] - override for tests
 * @returns {Promise<Object | null>}
 */
export async function readFromCache({ bucketKey, currentIsoDate, ttlDays = TTL_DAYS }) {
  if (!bucketKey) return null;
  const requestedSeason = seasonQuarter(currentIsoDate);
  if (!requestedSeason) return null;

  try {
    const admin = _admin();
    const cutoff = _isoDaysAgo(ttlDays);
    const { data, error } = await admin
      .from("campaign_thresholds")
      .select("id, plan_id, user_id, bucket_key, generated_at, generated_by, llm_confidence, llm_reasoning, thresholds")
      .eq("bucket_key", bucketKey)
      .in("generated_by", ["llm", "research"]) // only fresh-from-LLM rows seed the cache; learnings & cache rows are derived
      .gte("generated_at", cutoff)
      .order("generated_at", { ascending: false })
      .limit(20); // pull 20 candidates, filter by season in JS

    if (error) {
      _warn("cache", `DB error: ${error.message}`);
      return null;
    }
    if (!data || data.length === 0) return null;

    const match = data.find(
      (row) => seasonQuarter(row.generated_at) === requestedSeason,
    );
    return match || null;
  } catch (err) {
    _warn("cache", `threw: ${err.message}`);
    return null;
  }
}

// ── Storage writes ────────────────────────────────────────────────────────

/**
 * Write a threshold set for a plan. Handles the versioning protocol:
 *   1. Mark existing is_current=true row for this plan_id as is_current=false
 *   2. INSERT new row with is_current=true, parent_threshold_id pointing
 *      to the predecessor
 *
 * Returns the newly inserted row's id, or null on error.
 *
 * @param {Object} args
 * @param {string} args.planId
 * @param {string} args.userId
 * @param {string} args.bucketKey
 * @param {Object} args.thresholds - the LLM/cache/learnings output
 * @param {'llm'|'learnings'|'cache'|'research'|'fallback'} args.generatedBy
 * @param {number} [args.llmConfidence] - 0-1
 * @param {string} [args.llmReasoning]
 * @param {string} [args.parentThresholdId] - optional override (cache write-through passes the source row's id)
 * @returns {Promise<string | null>}
 */
export async function writeThresholdSet({
  planId,
  userId,
  bucketKey,
  thresholds,
  generatedBy,
  llmConfidence = null,
  llmReasoning = null,
  parentThresholdId = null,
}) {
  if (!planId || !userId || !bucketKey || !thresholds || !generatedBy) {
    _warn("write", "missing required args");
    return null;
  }
  try {
    const admin = _admin();

    // 1. Find existing is_current row for this plan (so we can set parent + flip flag)
    let predecessorId = parentThresholdId;
    if (!predecessorId) {
      const { data: existing } = await admin
        .from("campaign_thresholds")
        .select("id")
        .eq("plan_id", planId)
        .eq("is_current", true)
        .maybeSingle();
      if (existing?.id) predecessorId = existing.id;
    }

    // 2. Flip the predecessor (if any) before inserting. Order matters because
    //    of the partial unique index on (plan_id) WHERE is_current=true.
    if (predecessorId) {
      const { error: flipErr } = await admin
        .from("campaign_thresholds")
        .update({ is_current: false })
        .eq("id", predecessorId);
      if (flipErr) {
        _warn("write", `flip predecessor failed: ${flipErr.message}`);
        return null;
      }
    }

    // 3. INSERT new row
    const insertRow = {
      plan_id: planId,
      user_id: userId,
      bucket_key: bucketKey,
      generated_by: generatedBy,
      llm_confidence: llmConfidence,
      llm_reasoning: llmReasoning,
      thresholds,
      parent_threshold_id: predecessorId,
      is_current: true,
    };
    const { data: inserted, error: insertErr } = await admin
      .from("campaign_thresholds")
      .insert(insertRow)
      .select("id")
      .single();

    if (insertErr) {
      _warn("write", `insert failed: ${insertErr.message}`);
      // Best-effort revert: flip predecessor back to is_current=true so we
      // don't strand the plan without a current row.
      if (predecessorId) {
        await admin
          .from("campaign_thresholds")
          .update({ is_current: true })
          .eq("id", predecessorId);
      }
      return null;
    }
    return inserted?.id || null;
  } catch (err) {
    _warn("write", `threw: ${err.message}`);
    return null;
  }
}

// Exported for tests
export const __test__ = {
  TTL_DAYS,
  _computePercentileRange,
  _isoDaysAgo,
};
