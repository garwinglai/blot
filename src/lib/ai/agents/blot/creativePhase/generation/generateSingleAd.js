/**
 * generateSingleAd — one LLM call producing a complete ad's copy.
 *
 * Phase 2: single-pass structured output with validation retry on schema
 * failure (handled by generateObjectWithFallback). Phase 4 cleanup adds:
 *   - Pass 1 brainstorm 12 hooks
 *   - Pass 2 rank/filter top 3
 *   - Pass 3 self-critique against rubric, regenerate once if any score <4/5
 *   - Hard 15s wall-clock budget per ad
 */

import { generateObjectWithFallback } from "@/lib/ai";
import { singleAdCreativeSchema } from "./singleAdSchema";
import { buildAdPrompt } from "./buildAdPrompt";

const PER_AD_TIMEOUT_MS = 15000;

export async function generateSingleAd({ ctx, angle, adIndex, priorAdsInAngle = [] }) {
  const prompt = buildAdPrompt({ ctx, angle, adIndex, priorAdsInAngle });

  const callPromise = generateObjectWithFallback("chat", {
    schema: singleAdCreativeSchema,
    prompt,
    temperature: 0.7,
  });

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("per_ad_generation_timeout")), PER_AD_TIMEOUT_MS),
  );

  const { object } = await Promise.race([callPromise, timeoutPromise]);
  return object;
}
