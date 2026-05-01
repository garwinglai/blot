/**
 * v5 Phase F — LLM site #6: LP ↔ creative message-match (vision, lazy).
 *
 * Master §17: "Vision LLM lazy-loaded on user drill-in (cost optimization)."
 * Fires only when the user clicks into an lp_failure finding AND D1-D4
 * passed (no obvious deterministic cause). Receives an LP screenshot URL
 * + the active creative URL; outputs matched/mismatched elements.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §16, §17 | confidence: HIGH.
 */

import { z } from "zod";
import { runLlmDiagnostic } from "./runLlmDiagnostic";

const Schema = z.object({
  summary: z.string().min(40).max(500),
  matched_elements: z.array(z.string().min(5).max(120)).max(5),
  mismatched_elements: z.array(z.string().min(5).max(120)).max(5),
});

export async function generateLpMessageMatchDiagnosis({ creativeUrl, lpUrl, finding }) {
  const prompt = `You're comparing a Meta ad creative against the landing page it sends users to. The deterministic D1-D4 stack already passed (URL is reachable, pixel fires reliably). Judgment from here is whether the message matches.

Creative URL: ${creativeUrl}
Landing page URL: ${lpUrl}
Branch context: ${finding?.branch_id} (severity ${finding?.severity})

Write:
  1. summary: ONE paragraph on whether the message-match is strong, weak, or broken. Cite specific visual / copy elements you see.
  2. matched_elements: up to 5 short notes on what aligns (color, headline, product framing).
  3. mismatched_elements: up to 5 short notes on what diverges (different value prop, different audience, different visual style).

Do NOT include numerical thresholds, percentages, or dollar amounts. Cite what you see, not metrics.`;

  return runLlmDiagnostic({
    site: "lp_message_match",
    tier: "vision",
    prompt,
    schema: Schema,
    validateFields: ["summary"],
  });
}
