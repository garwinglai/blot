/**
 * thresholdGenerator — cascade-based threshold generator for the analyzer.
 *
 * Returns sourced ranges (low / mid / high / confidence / sources / reasoning)
 * per requested trigger, falling through tiers in order:
 *
 *   1. LEARNINGS — empirical p25/p50/p75 from ad_outcomes where bucket_key
 *      matches and we have ≥ MIN_LEARNING_SAMPLES verdicts. v1 ships with
 *      this tier dormant (ad_outcomes is empty); cascade falls through.
 *   2. CACHE — campaign_thresholds row from another plan with same bucket
 *      + same season + within TTL. Write-through: we INSERT a new row for
 *      THIS plan with parent_threshold_id pointing to the source row.
 *   3. LLM — Claude Sonnet via generateObjectWithFallback (chat tier).
 *      Schema requires 2024+ cited sources; declines cleanly when AI
 *      lacks confident data.
 *   4. FALLBACK — return declined=true with reason. The analyzer treats
 *      this as "AI temporarily unavailable" and surfaces to the user
 *      rather than fabricating numbers.
 *
 * Tier 4 (LLM with web search / "research") is reserved for a future
 * enhancement when we wire Anthropic web-search tool into the call. For
 * v1 we go straight from tier 3 decline to tier 5 fallback.
 *
 * Caller contract:
 *   - product + intent shape mirrors funnelEstimator inputs
 *   - triggers: array of names from KNOWN_TRIGGER_NAMES
 *   - planId + userId: optional. When present, the result gets persisted
 *     to campaign_thresholds (versioned). When absent (e.g. plan brief
 *     preview before the plan is saved), result is returned without
 *     persistence.
 *
 * See memory: [[threshold-cascade]], [[layered-llm-architecture]]
 */

import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { canonicalBucketWithKey } from "./bucketing";
import {
  ThresholdResultSchema,
  KNOWN_TRIGGERS,
  KNOWN_TRIGGER_NAMES,
} from "./thresholdGeneratorSchema";
import { SYSTEM_PROMPT, buildUserPrompt } from "./thresholdGeneratorPrompt";
import {
  readFromLearnings,
  readFromCache,
  writeThresholdSet,
} from "./thresholdGeneratorCache";

// ── Validation rules (post-AI) ───────────────────────────────────────────

const NARROW_RANGE_THRESHOLD = 1.3;
const RANGE_WIDEN_FACTOR = 1.5;

/**
 * Mirror of funnelEstimator.applyValidationRules — adapted for the
 * keyed-by-trigger thresholds object:
 *   1. If declined, return as-is.
 *   2. For each trigger range, sort low ≤ mid ≤ high if out of order.
 *   3. Widen narrow bands (high/low < 1.3× → high *= 1.5).
 *   4. Downgrade confidence one notch if any source is < 2025.
 *   5. If all requested triggers came back null but declined=false, force
 *      declined=true.
 *
 * Returns the (possibly mutated) output.
 */
export function applyValidationRules(output, { triggers }) {
  if (!output) return output;
  if (output.declined) return output;

  const result = {
    ...output,
    thresholds: { ...output.thresholds },
    caveats: [...(output.caveats || [])],
  };

  const requestedTriggers = Array.isArray(triggers) ? triggers : [];
  const allNull = requestedTriggers.every(
    (t) => result.thresholds[t] == null,
  );
  if (requestedTriggers.length > 0 && allNull) {
    return {
      declined: true,
      decline_reason:
        "All requested triggers returned null but declined=false — treating as decline.",
      thresholds: Object.fromEntries(
        requestedTriggers.map((t) => [t, null]),
      ),
      overall_reasoning: result.overall_reasoning || "",
      caveats: result.caveats,
    };
  }

  for (const triggerName of requestedTriggers) {
    const range = result.thresholds[triggerName];
    if (!range) continue;
    const next = { ...range };

    // Rule 1: enforce low ≤ mid ≤ high
    if (!(next.low <= next.mid && next.mid <= next.high)) {
      const sorted = [next.low, next.mid, next.high].sort((a, b) => a - b);
      result.caveats.push(
        `${triggerName}: AI returned out-of-order range (low=${next.low}, mid=${next.mid}, high=${next.high}); auto-sorted.`,
      );
      [next.low, next.mid, next.high] = sorted;
    }

    // Rule 2: widen narrow bands
    if (next.low > 0 && next.high / next.low < NARROW_RANGE_THRESHOLD) {
      const widened =
        Math.round(next.low * RANGE_WIDEN_FACTOR * 1000) / 1000;
      result.caveats.push(
        `${triggerName}: AI returned narrow band (${(next.high / next.low).toFixed(2)}× spread). High widened to ${widened} to honor real-world variance.`,
      );
      next.high = Math.max(widened, next.high);
    }

    // Rule 3: 2024 sources downgrade confidence one notch
    const hasStaleSource = (next.sources || []).some(
      (s) => Number.isFinite(s.year) && s.year < 2025,
    );
    if (hasStaleSource) {
      const downgrade = { high: "moderate", moderate: "low", low: "low" };
      const oldConf = next.confidence;
      next.confidence = downgrade[next.confidence] || "low";
      if (oldConf !== next.confidence) {
        result.caveats.push(
          `${triggerName}: confidence downgraded ${oldConf} → ${next.confidence} (cites 2024 source; 2025 preferred).`,
        );
      }
    }

    // Rule 4: stamp the unit from the known catalog when LLM omitted/
    // misnamed it (the prompt asks for unit but we don't want to reject
    // the whole response if it's wrong).
    if (!next.unit && KNOWN_TRIGGERS[triggerName]) {
      next.unit = KNOWN_TRIGGERS[triggerName].unit;
    }

    result.thresholds[triggerName] = next;
  }

  return result;
}

// ── Main entry point ──────────────────────────────────────────────────────

/**
 * @typedef {Object} ThresholdGeneratorOutput
 * @property {boolean} declined
 * @property {string} [decline_reason]
 * @property {Object<string, {low,mid,high,unit,confidence,sources,reasoning} | null>} thresholds
 * @property {string} overall_reasoning
 * @property {string[]} caveats
 * @property {string} bucket_key
 * @property {'learnings'|'cache'|'llm'|'fallback'} source
 * @property {string} [threshold_set_id] - id of campaign_thresholds row when persisted
 */

/**
 * @param {Object} args
 * @param {Object} args.product
 * @param {Object} args.intent
 * @param {string[]} args.triggers - subset of KNOWN_TRIGGER_NAMES
 * @param {string} [args.planId]   - persist to campaign_thresholds when provided
 * @param {string} [args.userId]   - required if planId is provided
 * @returns {Promise<ThresholdGeneratorOutput>}
 */
export async function generateThresholds({
  product,
  intent,
  triggers,
  planId = null,
  userId = null,
}) {
  // Input validation
  if (!product || !product.industry) {
    return _decline({
      decline_reason: "Insufficient product context (industry required).",
      triggers,
      bucket_key: null,
      source: "fallback",
    });
  }
  if (!Array.isArray(triggers) || triggers.length === 0) {
    return _decline({
      decline_reason: "No triggers requested.",
      triggers: [],
      bucket_key: null,
      source: "fallback",
    });
  }
  const unknownTriggers = triggers.filter(
    (t) => !KNOWN_TRIGGER_NAMES.includes(t),
  );
  if (unknownTriggers.length > 0) {
    return _decline({
      decline_reason: `Unknown trigger(s): ${unknownTriggers.join(", ")}. Extend KNOWN_TRIGGERS in thresholdGeneratorSchema.js.`,
      triggers,
      bucket_key: null,
      source: "fallback",
    });
  }
  const wantsPersist = Boolean(planId);
  if (wantsPersist && !userId) {
    return _decline({
      decline_reason: "userId required when planId is provided.",
      triggers,
      bucket_key: null,
      source: "fallback",
    });
  }

  // 1. Build canonical bucket
  const { bucket, bucket_key } = canonicalBucketWithKey({ product, intent });

  // 2. TIER 1: Learnings
  const learnings = await readFromLearnings({ bucketKey: bucket_key, triggers });
  if (learnings.complete) {
    const result = {
      declined: false,
      thresholds: learnings.thresholds,
      overall_reasoning: `Empirical thresholds from ad_outcomes in the same canonical bucket. Sample counts: ${JSON.stringify(learnings.sample_counts)}.`,
      caveats: [],
    };
    return _finalize({
      result,
      triggers,
      bucket_key,
      source: "learnings",
      planId,
      userId,
      llmConfidence: null,
      llmReasoning: null,
    });
  }

  // 3. TIER 2: Cache (campaign_thresholds with matching bucket + season)
  const currentIsoDate = intent?.current_iso_date || new Date().toISOString();
  const cached = await readFromCache({
    bucketKey: bucket_key,
    currentIsoDate,
  });
  if (cached) {
    const result = {
      declined: false,
      thresholds: cached.thresholds || {},
      overall_reasoning: `Cache hit: thresholds generated ${cached.generated_at} for the same canonical bucket & season. ${cached.llm_reasoning || ""}`,
      caveats: [`cache_source: campaign_thresholds row ${cached.id}`],
    };
    return _finalize({
      result,
      triggers,
      bucket_key,
      source: "cache",
      planId,
      userId,
      llmConfidence: cached.llm_confidence,
      llmReasoning: cached.llm_reasoning,
      parentThresholdId: cached.id, // write-through links to source row
    });
  }

  // 4. TIER 3: LLM (Claude Sonnet via chat tier with fallback chain)
  let aiOutput;
  try {
    const { object } = await generateObjectWithFallback("chat", {
      schema: ThresholdResultSchema,
      system: SYSTEM_PROMPT,
      prompt: buildUserPrompt({ product, intent, triggers }),
      maxTokens: 2000,
    });
    aiOutput = object;
  } catch (err) {
    console.warn("[thresholdGenerator] AI call failed:", err.message);
    return _decline({
      decline_reason: `AI temporarily unavailable: ${err.message}`,
      triggers,
      bucket_key,
      source: "fallback",
      planId,
      userId,
    });
  }

  // Apply validation rules (sort, widen narrow bands, downgrade confidence)
  const validated = applyValidationRules(aiOutput, { triggers });

  if (validated.declined) {
    return _decline({
      decline_reason: validated.decline_reason || "AI declined to estimate.",
      triggers,
      bucket_key,
      source: "fallback",
      planId,
      userId,
    });
  }

  return _finalize({
    result: validated,
    triggers,
    bucket_key,
    source: "llm",
    planId,
    userId,
    llmConfidence: _aggregateConfidence(validated, triggers),
    llmReasoning: validated.overall_reasoning,
  });
}

// ── Internal helpers ──────────────────────────────────────────────────────

/**
 * Aggregate the confidence ladder across triggers into a single numeric
 * score (0-1). Used for the campaign_thresholds.llm_confidence column.
 *
 * Maps high=1.0, moderate=0.66, low=0.33. Returns average across populated
 * triggers; null when all triggers are null.
 */
function _aggregateConfidence(result, triggers) {
  const scoreMap = { high: 1.0, moderate: 0.66, low: 0.33 };
  const scores = triggers
    .map((t) => result.thresholds[t]?.confidence)
    .filter((c) => c in scoreMap)
    .map((c) => scoreMap[c]);
  if (scores.length === 0) return null;
  return scores.reduce((sum, s) => sum + s, 0) / scores.length;
}

/**
 * Persist (if planId provided) and return the final result envelope.
 * Persistence is non-fatal — a DB error must not nuke a successful LLM
 * result. We log and return threshold_set_id=null so the caller still
 * gets the thresholds.
 */
async function _finalize({
  result,
  triggers,
  bucket_key,
  source,
  planId,
  userId,
  llmConfidence = null,
  llmReasoning = null,
  parentThresholdId = null,
}) {
  let threshold_set_id = null;
  if (planId && userId) {
    try {
      threshold_set_id = await writeThresholdSet({
        planId,
        userId,
        bucketKey: bucket_key,
        thresholds: result.thresholds,
        generatedBy: source,
        llmConfidence,
        llmReasoning,
        parentThresholdId,
      });
    } catch (err) {
      console.warn("[thresholdGenerator] persist failed:", err.message);
    }
  }
  return {
    ...result,
    bucket_key,
    source,
    threshold_set_id,
  };
}

/**
 * Construct a decline envelope with empty thresholds keyed by every
 * requested trigger.
 */
function _decline({
  decline_reason,
  triggers,
  bucket_key,
  source,
  planId = null,
  userId = null,
}) {
  const thresholds = Object.fromEntries(
    (triggers || []).map((t) => [t, null]),
  );
  const result = {
    declined: true,
    decline_reason,
    thresholds,
    overall_reasoning: "",
    caveats: [],
    bucket_key,
    source,
  };
  // Persist the decline too — useful for analytics ("how often does the
  // cascade decline?"). But only when we have plan context AND a bucket key.
  if (planId && userId && bucket_key) {
    // fire-and-forget; don't await — declines should return fast
    writeThresholdSet({
      planId,
      userId,
      bucketKey: bucket_key,
      thresholds,
      generatedBy: "fallback",
      llmReasoning: decline_reason,
    }).catch(() => {});
  }
  return result;
}

// Exported for tests
export const __test__ = {
  applyValidationRules,
  _aggregateConfidence,
};
