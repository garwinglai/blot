/**
 * v5 Phase F — LLM site #5: click_failure body / offer judgment.
 *
 * Diagnostic text-only. Confidence is LOW per master §10/§16 — body+offer
 * judgment without seeing the creative is folklore-grade. Output is
 * marked "low_confidence: true" so UI can surface uncertainty inline.
 *
 * Master §16 hard never-allowed #4 ("no confident claims when input
 * confidence is LOW") is why the prompt explicitly asks for hedged
 * language and why the schema requires `low_confidence: true`.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10, §16 | confidence: HIGH (the LOW
 *         label itself is locked).
 */

import { z } from "zod";
import { runLlmDiagnostic } from "./runLlmDiagnostic";

const Schema = z.object({
  root_cause_summary: z.string().min(40).max(500),
  body_critique: z.string().min(20).max(400).nullable(),
  low_confidence: z.literal(true),
});

export async function generateClickFailureDiagnosis({ finding, productContext }) {
  const prompt = `You're analyzing a Meta ad where CTR is below the expected band. Body and offer judgment without seeing the creative is FOLKLORE-GRADE — your output must be hedged.

Finding:
  - branch: ${finding?.branch_id}
  - severity: ${finding?.severity}
  - observed CTR is below the band

Product: ${productContext?.name || "(unspecified)"}

Write:
  1. root_cause_summary: ONE hedged paragraph. Use language like "may be," "could indicate," "worth checking" — NOT confident claims.
  2. body_critique: ONE hedged sentence, or null if you can't judge from the structured input alone.
  3. low_confidence: true (literal — required by the schema).

No numbers, no percentages, no thresholds. Cite the observed CTR or band as concepts.`;

  return runLlmDiagnostic({
    site: "click_failure",
    tier: "chat",
    prompt,
    schema: Schema,
    validateFields: ["root_cause_summary"],
  });
}
