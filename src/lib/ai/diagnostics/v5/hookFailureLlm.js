/**
 * v5 Phase F — LLM site #4: hook_failure root-cause + 3 hook variants.
 *
 * Diagnostic text-only. Fires when the deterministic hook_failure branch
 * has surfaced AND the user requests a deeper read (lazy from drill-in).
 * Output: a one-paragraph hypothesis citing the observed hook rate vs
 * the band, plus 3 alternative hook copy variants the user can test.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §16 | confidence: HIGH.
 */

import { z } from "zod";
import { runLlmDiagnostic } from "./runLlmDiagnostic";

const Schema = z.object({
  root_cause_summary: z.string().min(40).max(500),
  hook_variants: z.array(z.string().min(10).max(140)).max(3),
});

export async function generateHookFailureDiagnosis({ finding, productContext, brandContext }) {
  const prompt = `You're a senior creative strategist looking at a Meta ad campaign where the hook (3-sec view rate) is below the expected band.

Finding context (do NOT echo numbers):
  - branch: ${finding?.branch_id}
  - severity: ${finding?.severity}
  - observed metric is below the band low
  - confidence: ${finding?.rule_confidence_at_fire}

Product: ${productContext?.name || "(unspecified)"}
Brand voice: ${brandContext?.voice || "(default)"}

Write:
  1. root_cause_summary: ONE paragraph hypothesizing why the hook isn't holding, citing the observed signal (NOT specific values).
  2. hook_variants: up to 3 alternative opening lines for new ad creative (each ≤ 140 chars).

Do NOT include numerical thresholds, percentages, or dollar amounts. Cite the observed hook rate or band as a concept, not a value. Stay grounded in the product description above.`;

  return runLlmDiagnostic({
    site: "hook_failure",
    tier: "chat",
    prompt,
    schema: Schema,
    validateFields: ["root_cause_summary"],
  });
}
