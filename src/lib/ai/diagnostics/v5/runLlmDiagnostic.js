/**
 * v5 Phase F — Shared LLM diagnostic runner (master §16).
 *
 * Wraps generateObjectWithFallback with the standard call structure:
 *   1. Generate against Zod schema
 *   2. Run sharedGuards over the text fields specified by `validateFields`
 *   3. On validation failure, retry once with constraint reminder appended
 *   4. On second failure, return the canned fallback
 *
 * Telemetry hook: returns { source, site, latency_ms, validated, output }
 * so callers can persist into lifecycle_actions.signal_data.llm_telemetry.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §16 | confidence: HIGH.
 */

import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { validateLlmOutput } from "./sharedGuards";
import { fallbackFor } from "./cannedFallbacks";

const RETRY_REMINDER = "\n\nIMPORTANT: Do not include numerical thresholds, currency, or percentages in any text field. Cite the input field your claim is based on (e.g., 'observed hook rate is below the expected band').";

export async function runLlmDiagnostic({
  site, tier, prompt, schema, validateFields = ["root_cause_summary", "summary"], allowedLevers,
}) {
  const t0 = Date.now();

  async function attempt(p) {
    try {
      const { object } = await generateObjectWithFallback(tier, { prompt: p, schema });
      for (const field of validateFields) {
        const text = field.split(".").reduce((o, k) => o?.[k], object);
        if (!text) continue;
        const verdict = validateLlmOutput({ text, allowedLevers });
        if (!verdict.ok) return { ok: false, reason: verdict.reason, object };
      }
      return { ok: true, object };
    } catch (err) {
      return { ok: false, reason: err.message, threw: true };
    }
  }

  let result = await attempt(prompt);
  if (!result.ok) {
    result = await attempt(prompt + RETRY_REMINDER);
  }
  if (!result.ok) {
    return { source: "canned", site, latency_ms: Date.now() - t0, validated: false, reason: result.reason, output: fallbackFor(site) };
  }
  return { source: "llm", site, latency_ms: Date.now() - t0, validated: true, output: result.object };
}
