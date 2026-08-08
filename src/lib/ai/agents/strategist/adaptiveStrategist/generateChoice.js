/**
 * generateChoice — the strategist's single LLM call (BLOT-GENERIC-STRATEGIST-PLAN.md A3 + P1 step 2).
 *
 * One structured-output call: the model returns a StrategyChoiceSchema object
 * (objective/event/structure/audience/angles/bet/restraint) and nothing numeric —
 * the schema's .strict() + zero numeric fields make a hallucinated budget/CPA
 * impossible by construction. Reuses the existing router (generateObjectWithFallback)
 * so model selection, fallback chain, and JSON repair are shared with the rest of
 * the agent.
 *
 * Returns the validated object (the runAdaptiveStrategist caller re-parses it with
 * the schema as defense-in-depth). Returns null on failure so the orchestration
 * falls back gracefully rather than throwing.
 *
 * Real-model behavior is validated by the T1 eval harness, not unit tests; units
 * mock the router and assert the call is shaped correctly.
 */
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { StrategyChoiceSchema } from "./choiceSchema";
import { buildChoicePrompt } from "./buildChoicePrompt";

export async function generateChoice({ manifest, menu, numbers, contextSnapshot, statedIntent = null, priorKnowledge = null, productName = "this product", funnelFacts = null }) {
  const prompt = buildChoicePrompt({ manifest, menu, numbers, contextSnapshot, statedIntent, priorKnowledge, productName, funnelFacts });

  let result;
  try {
    result = await generateObjectWithFallback("chat", {
      schema: StrategyChoiceSchema,
      prompt,
      temperature: 0.3, // a little room for creative angle ideas; structure stays constrained by the schema
      maxOutputTokens: 1500,
    });
  } catch (err) {
    // NoObjectGeneratedError carries the raw text + finishReason — surfacing
    // them distinguishes truncation (finishReason "length") from a genuine
    // schema mismatch (text present, "stop"), which a bare message hides.
    console.warn("[adaptiveStrategist:generateChoice] LLM call failed:", err?.message);
    if (err?.text != null || err?.finishReason != null) {
      console.warn(
        `[adaptiveStrategist:generateChoice] finishReason=${err.finishReason} textLen=${err.text?.length ?? 0}`,
      );
      console.warn("[adaptiveStrategist:generateChoice] raw text:", (err.text || "").slice(0, 2000));
    }
    return null;
  }

  return result?.object ?? null;
}
