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
 * threshold (yellow zone) and missing-citation warnings surface later in the
 * editor's char counter, not here — never throws.
 *
 * Wall-clock budget: 60s per ad. The slot breakdown adds tokens but the
 * structured purpose-per-slot output typically generates faster than the
 * old free-form-then-rationalize pattern because the model has a tighter
 * target.
 */

import { generateObjectWithFallback } from "@/lib/ai";
import { singleAdCreativeSchema, joinBreakdown } from "./singleAdSchema";
import { buildAdPrompt } from "./buildAdPrompt";
import { frameworkForAngle } from "./frameworks";
import { sanitizeGeneratedAd } from "./sanitizeCopy";

/**
 * Wall-clock budget for ONE ad's copy call. Past it the box fails with
 * `per_ad_generation_timeout` and the build reports that ad as unbuilt, so this
 * exists to stop one hung call stalling a whole cohort — not to keep the pass
 * fast.
 *
 * ⚠️ RAISED FROM 60s ON 2026-08-19, BECAUSE THE WORK GREW AND THE BUDGET DID NOT.
 * The multi-wording change added 2-4 alternate primary texts and 2-4 alternate
 * headlines to the schema, roughly doubling what the model has to write for the
 * same ad. Ad 3 of the first cohort built after it hit the timeout — 60s had been
 * comfortable for one body and was not for four. A budget sized against an older,
 * smaller schema reads as a flaky generator.
 *
 * 120s is still far inside Vercel's 5-minute ceiling, and boxes build
 * concurrently, so wall-clock is the slowest ad rather than the sum. Env override
 * for tuning without a deploy, same as BLOT_CREATIVE_BUILD_CONCURRENCY.
 */
const PER_AD_TIMEOUT_MS = (() => {
  const n = Number(process.env.BLOT_PER_AD_COPY_TIMEOUT_MS);
  return Number.isInteger(n) && n >= 15000 && n <= 240000 ? n : 120000;
})();

export async function generateSingleAd({ ctx, angle, adIndex, priorAdsInAngle = [], corrections = [], directedHook = null, cardArgument = null }) {
  const prompt = buildAdPrompt({ ctx, angle, adIndex, priorAdsInAngle, corrections, directedHook, cardArgument });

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
    object.primary_text = joined;
  }

  // Stamp the framework id on the object so applyGeneratedToDraft can
  // persist it for future per-slot regen. Use the angle's chosen
  // framework first (user-approved at proposal time), then awareness
  // fallback. Matches what buildAdPrompt already used.
  const framework = frameworkForAngle(angle);
  object.framework_id = framework.id;

  return object;
}
