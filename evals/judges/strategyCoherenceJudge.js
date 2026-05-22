/**
 * Strategy coherence judge.
 *
 * Grades the analyzer's diagnosis + recommended action for:
 *   - Diagnosis fits the data (not a generic statement)
 *   - Action follows from diagnosis (not a non-sequitur)
 *   - Confidence is calibrated to the strength of evidence cited
 *
 * Returns 1-5 overall + sub_scores.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { makeJudgeResult } from "./judgeShape";

const SubScoresSchema = z.object({
  diagnosis_fit: z.number().int().min(1).max(5),
  action_follows: z.number().int().min(1).max(5),
  confidence_calibrated: z.number().int().min(1).max(5),
});

const ResultSchema = z.object({
  overall_score: z.number().int().min(1).max(5),
  sub_scores: SubScoresSchema,
  reasoning: z.string().min(10).max(1500),
});

const SYSTEM_PROMPT = `You grade an ad analyzer's output for strategic coherence (1-5 each):

  diagnosis_fit        — does the diagnosis specifically describe what's in the data (5), or is it a generic statement that could apply to any campaign (1)?
  action_follows       — does the recommended_action follow logically from the diagnosis (5) or is it a non-sequitur (1)?
  confidence_calibrated — is the confidence number (0-100) calibrated to the strength of evidence cited? Strong specific evidence + ≥90 confidence = 5. Generic diagnosis + high confidence = 1. Strong evidence but low confidence = 2-3 (under-calling).

Return:
  - overall_score: 1-5
  - sub_scores: 1-5 per axis
  - reasoning: 2-4 sentences citing specifics

Be honest. A 3 means "competent, nothing notable." Reserve 5 for sharp work and 1 for actually bad calls.`;

export async function judgeStrategyCoherence({ output, profile }) {
  if (!output?.diagnosis || !output?.recommended_action) {
    return null;
  }

  const userPrompt = [
    "## Campaign snapshot (compressed)",
    JSON.stringify(_compactSnapshot(profile?.snapshot), null, 2),
    "",
    "## Analyzer output",
    JSON.stringify(
      {
        diagnosis: output.diagnosis,
        recommended_action: output.recommended_action,
        confidence: output.confidence,
        reasoning: output.reasoning,
        cited_metrics: output.cited_metrics,
      },
      null,
      2,
    ),
    "",
    "Grade each axis 1-5.",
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
      name: "strategy_coherence",
      score: object.overall_score,
      reasoning: object.reasoning,
      sub_scores: object.sub_scores,
    });
  } catch (err) {
    console.warn("[judgeStrategyCoherence] LLM failed:", err.message);
    return null;
  }
}

function _compactSnapshot(snap) {
  if (!snap) return null;
  return {
    campaign: snap.campaign,
    funnel: snap.funnel,
    ad_sets: snap.ad_sets,
    ads: (snap.ads || []).slice(0, 10),
    pixel_health: snap.pixel_health,
  };
}

// Exported for tests
export const __test__ = { _compactSnapshot };
