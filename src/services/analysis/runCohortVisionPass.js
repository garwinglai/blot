/**
 * runCohortVisionPass — single LLM vision call analyzing a cohort's assets.
 *
 * Backs onto cohort_vision_cache (created Phase 1). Cache key is sha256 of
 * sorted asset_ids → invalidates automatically when the user adds, removes,
 * or swaps assets. No TTL on the cache: the result depends only on the
 * asset set + compliance policy version + model version. If any of those
 * change, bump CACHE_SCHEMA_VER below.
 *
 * Caller contract:
 *   - planId + userId for cache write + RLS
 *   - assets array with already-resolved `url` per asset (caller is
 *     responsible for signing storage_path → URL)
 *   - brand (industry needed for compliance injection)
 *   - products + intent for cohort context in the prompt
 *
 * Returns a CohortVisionResultSchema-shaped object + cache_key + source
 * (`cache` | `llm` | `fallback`). The vision tier model chain is set in
 * the router (gpt-5.2 → gemini-2.5-pro → claude-sonnet).
 *
 * Hallucination defense: post-validation drops compliance/quality/redundant
 * rows that reference asset_ids we didn't pass in. Don't let the model
 * invent assets out of thin air.
 */

import { createHash } from "crypto";
import { createAdminClient } from "@/services/database/admin";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { CohortVisionResultSchema, SHOT_TYPES } from "./cohortVisionSchema";
import {
  buildSystemPrompt,
  buildUserContentParts,
} from "@/lib/ai/agents/strategist/cohortVisionPrompt";
import {
  findApplicableRules,
  resolveComplianceContext,
} from "@/playbooks/compliancePolicy";

// Bump on bucket-shape changes or material prompt changes so existing
// cache rows get invalidated on schema_ver mismatch.
export const COHORT_VISION_SCHEMA_VER = 1;

// Vision tier chain hits gpt-5.2 first (cheap + fast); router falls back
// to gemini-2.5-pro and claude-sonnet on failure. See modelRegistry.js.
const VISION_TIER = "vision";

// Tunable: minimum/maximum assets per call. Below 1 there's nothing to
// analyze; above 12 the per-token cost balloons and the model's working
// memory frays.
const MIN_ASSETS = 1;
const MAX_ASSETS = 12;

// ── Cache key ────────────────────────────────────────────────────────────

/**
 * Cache key = sha256 of sorted asset_ids + schema_ver. Schema_ver is in
 * the hash so any cache-shape bump invalidates everything cleanly without
 * needing a separate migration.
 */
export function computeCacheKey(assetIds) {
  const sorted = [...assetIds].sort().join(",");
  return createHash("sha256")
    .update(`v${COHORT_VISION_SCHEMA_VER}::${sorted}`)
    .digest("hex");
}

// ── Cache read / write ───────────────────────────────────────────────────

/**
 * Read a cached vision result for (plan_id, cache_key). Returns null on
 * miss or DB error.
 */
export async function readCohortVisionCache({ planId, cacheKey }) {
  if (!planId || !cacheKey) return null;
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("cohort_vision_cache")
      .select("result, model, cached_at")
      .eq("plan_id", planId)
      .eq("cache_key", cacheKey)
      .maybeSingle();
    if (error) {
      console.warn("[cohortVision:cacheRead] DB error:", error.message);
      return null;
    }
    return data || null;
  } catch (err) {
    console.warn("[cohortVision:cacheRead] threw:", err.message);
    return null;
  }
}

/**
 * Write the vision result to cache. Upsert on (plan_id, cache_key) — the
 * UNIQUE constraint in the migration prevents duplicate rows for the same
 * cohort. Failure is non-fatal (we still return the result to the caller).
 */
export async function writeCohortVisionCache({
  planId,
  userId,
  cacheKey,
  result,
  model,
}) {
  if (!planId || !userId || !cacheKey || !result) return false;
  try {
    const admin = createAdminClient();
    const { error } = await admin
      .from("cohort_vision_cache")
      .upsert(
        {
          plan_id: planId,
          user_id: userId,
          cache_key: cacheKey,
          result,
          model: model || null,
          cached_at: new Date().toISOString(),
        },
        { onConflict: "plan_id,cache_key", ignoreDuplicates: false },
      );
    if (error) {
      console.warn("[cohortVision:cacheWrite] DB error:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[cohortVision:cacheWrite] threw:", err.message);
    return false;
  }
}

// ── Post-LLM validation ──────────────────────────────────────────────────

/**
 * Drop any compliance / quality / redundant-group entries that reference
 * an asset_id we didn't pass in. Defense against hallucination.
 * Also de-duplicates shot_types_present (LLM sometimes lists the same
 * twice when many similar assets share a type).
 */
export function sanitizeAgainstKnownAssets(result, knownAssetIds) {
  const known = new Set(knownAssetIds);
  const cleaned = { ...result };

  cleaned.quality_flags = (result.quality_flags || []).filter((f) =>
    known.has(f.asset_id),
  );
  cleaned.compliance_flags = (result.compliance_flags || []).filter((f) =>
    known.has(f.asset_id),
  );
  cleaned.redundant_groups = (result.redundant_groups || [])
    .map((g) => ({
      ...g,
      asset_ids: (g.asset_ids || []).filter((id) => known.has(id)),
    }))
    .filter((g) => g.asset_ids.length >= 2);

  cleaned.recommendations = (result.recommendations || []).filter((r) => {
    if (!r.asset_id) return true;
    return known.has(r.asset_id);
  });

  // Dedupe shot_types_present / missing (keep order)
  const seenPresent = new Set();
  cleaned.shot_types_present = (result.shot_types_present || []).filter((t) => {
    if (seenPresent.has(t)) return false;
    seenPresent.add(t);
    return SHOT_TYPES.includes(t);
  });
  const seenMissing = new Set();
  cleaned.shot_types_missing = (result.shot_types_missing || []).filter((t) => {
    if (seenMissing.has(t)) return false;
    seenMissing.add(t);
    return SHOT_TYPES.includes(t);
  });

  return cleaned;
}

// ── Main entry point ─────────────────────────────────────────────────────

/**
 * @typedef {Object} CohortVisionOutput
 * @property {boolean} declined
 * @property {string} [decline_reason]
 * @property {string} cohort_distinctness
 * @property {Array} redundant_groups
 * @property {string[]} shot_types_present
 * @property {string[]} shot_types_missing
 * @property {Array} quality_flags
 * @property {Array} compliance_flags
 * @property {Array} recommendations
 * @property {string} reasoning
 * @property {string} cache_key
 * @property {"cache"|"llm"|"fallback"} source
 */

/**
 * @param {Object} args
 * @param {string} args.planId — for cache scoping + RLS
 * @param {string} args.userId — for cache RLS
 * @param {Object} args.brand — { industry, business_name }
 * @param {Object[]} args.products — [{ id, name, type? }]
 * @param {Object} args.intent — { planned_audience_role, objective, ... }
 * @param {Object[]} args.assets — [{ id, url, description?, mime_type?, resolution_score?, asset_category? }]
 * @param {string[]} [args.extraSacs] — extra SAC categories beyond the default for industry
 * @returns {Promise<CohortVisionOutput>}
 */
export async function runCohortVisionPass({
  planId,
  userId,
  brand = {},
  products = [],
  intent = {},
  assets = [],
  extraSacs = [],
}) {
  // ── Input validation
  if (!planId || !userId) {
    return _decline({
      reason: "planId and userId are required.",
      cacheKey: null,
    });
  }
  if (!Array.isArray(assets) || assets.length < MIN_ASSETS) {
    return _decline({
      reason: `At least ${MIN_ASSETS} asset required.`,
      cacheKey: null,
    });
  }
  if (assets.length > MAX_ASSETS) {
    return _decline({
      reason: `Too many assets (${assets.length}); cap at ${MAX_ASSETS} per pass. Split into multiple cohorts.`,
      cacheKey: null,
    });
  }
  const missingUrl = assets.filter((a) => !a.id || !a.url);
  if (missingUrl.length > 0) {
    return _decline({
      reason: `Some assets missing id or url (${missingUrl.length} of ${assets.length}).`,
      cacheKey: null,
    });
  }

  const assetIds = assets.map((a) => a.id);
  const cacheKey = computeCacheKey(assetIds);

  // ── Tier 1: cache
  const cached = await readCohortVisionCache({ planId, cacheKey });
  if (cached?.result) {
    return {
      ...cached.result,
      declined: false,
      cache_key: cacheKey,
      source: "cache",
    };
  }

  // ── Tier 2: vision LLM
  // Resolve compliance rules for this brand's industry.
  const complianceContext = resolveComplianceContext({
    industryId: brand?.industry || null,
    extraSacs,
  });
  const rules = findApplicableRules({
    industryId: brand?.industry || null,
    extraSacs: complianceContext.sacs,
  });

  const systemPrompt = buildSystemPrompt(rules);
  const contentParts = buildUserContentParts({ brand, products, intent, assets });

  let aiOutput;
  try {
    const { object } = await generateObjectWithFallback(VISION_TIER, {
      schema: CohortVisionResultSchema,
      system: systemPrompt,
      messages: [{ role: "user", content: contentParts }],
      maxTokens: 3000,
      temperature: 0.2,
    });
    aiOutput = object;
  } catch (err) {
    console.warn("[cohortVision] AI call failed:", err.message);
    return _decline({
      reason: `Vision pass temporarily unavailable: ${err.message}`,
      cacheKey,
    });
  }

  // Sanitize against hallucinated asset_ids
  const sanitized = sanitizeAgainstKnownAssets(aiOutput, assetIds);

  // ── Write cache
  await writeCohortVisionCache({
    planId,
    userId,
    cacheKey,
    result: sanitized,
    model: "vision-tier", // exact model name flows through router; we store the tier label here
  });

  return {
    ...sanitized,
    declined: false,
    cache_key: cacheKey,
    source: "llm",
  };
}

// ── Internal helpers ─────────────────────────────────────────────────────

function _decline({ reason, cacheKey }) {
  return {
    declined: true,
    decline_reason: reason,
    cohort_distinctness: "highly_redundant", // safest default UI-wise
    redundant_groups: [],
    shot_types_present: [],
    shot_types_missing: [],
    quality_flags: [],
    compliance_flags: [],
    recommendations: [],
    reasoning: "",
    cache_key: cacheKey,
    source: "fallback",
  };
}

// Exported for tests
export const __test__ = {
  computeCacheKey,
  sanitizeAgainstKnownAssets,
  _decline,
};
