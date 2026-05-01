/**
 * v5 Phase F — LLM site #7: PDP / checkout mismatch (vision, lazy).
 *
 * Covers BOTH atc_failure and checkout_friction stacks per master §16
 * table. Lazy — fires when user drills into either finding and the
 * deterministic prophylactic checks (PDP availability, inventory,
 * checkout availability) all came back ok.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §16, §17 | confidence: HIGH.
 */

import { z } from "zod";
import { runLlmDiagnostic } from "./runLlmDiagnostic";

const Schema = z.object({
  summary: z.string().min(40).max(500),
  issues_detected: z.array(z.object({
    surface: z.enum(["pdp", "checkout", "navigation"]),
    description: z.string().min(10).max(200),
    severity: z.enum(["info", "warn", "critical"]),
  })).max(5),
});

export async function generatePdpCheckoutDiagnosis({ surface, pageUrl, finding, productContext }) {
  const prompt = `You're analyzing a ${surface} page on an ecommerce site for a Meta ad campaign that's losing users at the ${finding?.affected_stage || surface} step. Deterministic checks already passed (page reachable, inventory present where applicable).

Surface: ${surface}
Page URL: ${pageUrl}
Product: ${productContext?.name || "(unspecified)"}
Branch: ${finding?.branch_id} severity ${finding?.severity}

Write:
  1. summary: ONE paragraph on the most-likely friction. Cite what you see on the page (form fields, calls-to-action, missing trust signals, layout issues).
  2. issues_detected: up to 5 specific issues, each tagged with surface + severity. Be concrete (e.g., "checkout form requires phone before email").

No numbers, no percentages. Cite the observed funnel stage as a concept ("the add-to-cart step", "the checkout step"), not a value.`;

  return runLlmDiagnostic({
    site: "pdp_checkout",
    tier: "vision",
    prompt,
    schema: Schema,
    validateFields: ["summary"],
  });
}
