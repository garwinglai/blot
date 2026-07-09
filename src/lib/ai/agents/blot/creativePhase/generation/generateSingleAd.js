/**
 * generateSingleAd — one LLM call producing a complete ad's copy.
 *
 * Single-pass structured output with the slot-architecture v1 schema:
 *   - strategy_reasoning (CoT, first)
 *   - primary_text_breakdown (slot array per framework)
 *   - primary_text (derived from breakdown.join(" ") — schema requires both)
 *   - headline, description (optional), cta
 *
 * Schema validates STRUCTURE + Meta hard caps (api_max chars). Display-
 * threshold warnings (yellow zone) and missing-citation warnings come from
 * validateGeneratedAd as post-hoc soft signals — never throws.
 *
 * Wall-clock budget: 60s per ad. The slot breakdown adds tokens but the
 * structured purpose-per-slot output typically generates faster than the
 * old free-form-then-rationalize pattern because the model has a tighter
 * target.
 */

import { generateObjectWithFallback } from "@/lib/ai";
import { singleAdCreativeSchema, validateGeneratedAd, joinBreakdown } from "./singleAdSchema";
import { buildAdPrompt } from "./buildAdPrompt";
import { frameworkForAngle } from "./frameworks";
import { assessAngleFidelity, summarizeFidelityGaps } from "./angleFidelity";
import { sanitizeGeneratedAd } from "./sanitizeCopy";

const PER_AD_TIMEOUT_MS = 60000;

export async function generateSingleAd({ ctx, angle, adIndex, priorAdsInAngle = [], corrections = [], directedHook = null }) {
  // Surface a sparse locked angle BEFORE we build to it. Non-blocking (Blot never
  // hard-rejects) — this makes the silent generation-time fallbacks (invented
  // hook, framework swap, missing lever) visible in logs + dogfood instead of the
  // chat agreement quietly not reaching the ad. A per-ad directedHook covers the
  // hook gap, so don't warn about it when one is supplied.
  const fidelity = assessAngleFidelity(angle);
  const unresolved = directedHook
    ? { ...fidelity, gaps: fidelity.gaps.filter((g) => g.field !== "hook") }
    : fidelity;
  if (unresolved.gaps.length > 0) {
    console.log("[generateSingleAd] angle fidelity gaps", {
      ad_index: adIndex,
      angle: angle?.label,
      gaps: summarizeFidelityGaps(unresolved),
      effects: unresolved.gaps.map((g) => g.effect),
    });
  }

  const prompt = buildAdPrompt({ ctx, angle, adIndex, priorAdsInAngle, corrections, directedHook });

  const callPromise = generateObjectWithFallback("chat", {
    schema: singleAdCreativeSchema,
    prompt,
    temperature: 0.7,
  });

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("per_ad_generation_timeout")), PER_AD_TIMEOUT_MS),
  );

  const { object } = await Promise.race([callPromise, timeoutPromise]);

  // Strip AI punctuation (em dashes, semicolons) before reconciliation, so the
  // breakdown and the derived primary_text below are both already clean. The
  // prompt blocklist doesn't hold, so this deterministic pass is the guarantee.
  sanitizeGeneratedAd(object);

  // Reconcile primary_text against the breakdown. The schema requires
  // both fields, but if the model emits a primary_text that doesn't match
  // breakdown.join(" "), trust the breakdown (that's the structured plan)
  // and overwrite primary_text. Downstream code only reads primary_text,
  // so the joined version must always win.
  const joined = joinBreakdown(object.primary_text_breakdown);
  if (joined && joined !== object.primary_text) {
    console.log("[generateSingleAd] reconciling primary_text from breakdown", {
      ad_index: adIndex,
      angle: angle?.label,
      breakdown_len: joined.length,
      emitted_len: (object.primary_text || "").length,
    });
    object.primary_text = joined;
  }

  // Stamp the framework id on the object so applyGeneratedToDraft can
  // persist it for future per-slot regen. Use the angle's chosen
  // framework first (user-approved at proposal time), then awareness
  // fallback. Matches what buildAdPrompt already used.
  const framework = frameworkForAngle(angle);
  object.framework_id = framework.id;

  // Soft validation — char-zone + citation warnings. Logged for monitoring;
  // the editor's char counter shows the same yellow-zone signal to the user.
  const warnings = validateGeneratedAd(object, framework);
  if (warnings.length > 0) {
    console.log("[generateSingleAd] warnings", {
      ad_index: adIndex,
      angle: angle?.label,
      framework: framework.id,
      warnings,
    });
  }

  return object;
}
