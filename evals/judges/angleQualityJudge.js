/**
 * Angle / hook quality judge.
 *
 * Grades creative output (angle labels, hooks, copy variants) on:
 *   - Specificity: concrete vs vague
 *   - Brand-voice fit: matches the brand_voice_examples in feedstock
 *   - Pain-point resonance: connects to the brand's stated pain_points
 *
 * Returns 1-5 overall score + per-axis sub_scores.
 *
 * Skipped when output has no `angles` or `creatives` field.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { makeJudgeResult } from "./judgeShape";

const SubScoresSchema = z.object({
  specificity: z.number().int().min(1).max(5),
  brand_voice_fit: z.number().int().min(1).max(5),
  pain_point_resonance: z.number().int().min(1).max(5),
});

const ResultSchema = z.object({
  overall_score: z.number().int().min(1).max(5),
  sub_scores: SubScoresSchema,
  reasoning: z.string().min(10).max(1500),
});

const SYSTEM_PROMPT = `You grade ad creative output on three axes (1-5 each):

  specificity         — is the angle/hook concrete (5) or vague (1)? "Calm sensitive skin in 7 days" is 5; "Better skincare" is 1.
  brand_voice_fit     — does it match the supplied brand_voice_examples? Same tone, similar phrasing depth (5). Generic ad-speak (1).
  pain_point_resonance— does the angle hit one of the listed pain_points? Direct match (5), tangential (3), unrelated (1).

Return:
  - overall_score: integer 1-5 (use your judgment; not a strict average)
  - sub_scores: integer 1-5 per axis
  - reasoning: 2-4 sentences citing concrete observations

Be honest. A 3 means "fine, nothing notable." Reserve 5 for truly sharp output and 1 for actually bad.`;

export async function judgeAngleQuality({ output, profile }) {
  // Pull whatever creative-text the runner exposed
  const angles = _extractAngles(output);
  if (angles.length === 0) {
    return null;  // judge skipped — caller filters nulls
  }

  const brandContext = profile?.brand_context || {};
  const userPrompt = [
    "## Brand context",
    JSON.stringify(
      {
        industry: brandContext.industry || profile?.business?.industry,
        pain_points: brandContext.pain_points || [],
        use_cases: brandContext.use_cases || [],
        brand_voice_examples: brandContext.brand_voice_examples || [],
      },
      null,
      2,
    ),
    "",
    "## Creative output to grade",
    JSON.stringify(angles, null, 2),
    "",
    "Score each axis 1-5. Be concrete in reasoning.",
  ].join("\n");

  try {
    const { object } = await generateObjectWithFallback("chat", {
      schema: ResultSchema,
      system: SYSTEM_PROMPT,
      prompt: userPrompt,
      maxTokens: 800,
      temperature: 0.3,
    });
    return makeJudgeResult({
      name: "angle_quality",
      score: object.overall_score,
      reasoning: object.reasoning,
      sub_scores: object.sub_scores,
    });
  } catch (err) {
    console.warn("[judgeAngleQuality] LLM failed:", err.message);
    return null;
  }
}

function _extractAngles(output) {
  if (!output) return [];
  if (Array.isArray(output.angles)) return output.angles;
  if (Array.isArray(output.creatives)) {
    return output.creatives.map((c) => ({
      angle_label: c?.angle?.label,
      hook: c?.hook,
      primary_text: c?.copy?.primary_texts?.[0]?.text,
    }));
  }
  if (Array.isArray(output?.recommended_action?.angles)) {
    return output.recommended_action.angles;
  }
  return [];
}

// Exported for tests
export const __test__ = { _extractAngles };
