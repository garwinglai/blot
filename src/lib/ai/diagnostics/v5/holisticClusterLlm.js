/**
 * v5 Phase F — LLM site #8: holistic cluster narrative.
 *
 * Master §16: "Cluster narrative — Sonnet-tier or above. Stitch
 * deterministic cluster into prioritized action sequence."
 *
 * Fires when ≥ 2 findings are open at once. Doesn't invent new actions —
 * sequences the deterministic recommendations the branches already
 * surfaced into the order the user should take them in.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §16 | confidence: HIGH.
 */

import { z } from "zod";
import { runLlmDiagnostic } from "./runLlmDiagnostic";

const Schema = z.object({
  summary: z.string().min(60).max(800),
  prioritized_actions: z.array(z.object({
    order: z.number().int().min(1).max(10),
    action_type: z.string().min(3).max(60),
    branch_id: z.string().min(3).max(60),
    rationale: z.string().min(20).max(280),
  })).max(8),
});

export async function generateHolisticClusterNarrative({ findings = [] }) {
  if (findings.length < 2) {
    return { source: "skipped", site: "holistic_cluster", output: null, reason: "single_finding" };
  }

  const allowedLevers = [...new Set(findings.flatMap((f) => (f.recommendations || []).map((r) => r.action_type)))];

  const findingDigest = findings.map((f, i) =>
    `${i + 1}. branch=${f.branch_id} stage=${f.affected_stage} severity=${f.severity} ` +
    `recommendations=[${(f.recommendations || []).map((r) => r.action_type).join(", ")}]`
  ).join("\n");

  const prompt = `Multiple findings have fired on this campaign at once. Sequence the deterministic recommendations the branches already surfaced — do NOT invent new actions.

Findings:
${findingDigest}

Allowed action_types (only these may appear in prioritized_actions): ${allowedLevers.join(", ")}

Write:
  1. summary: ONE paragraph on how these findings interact (upstream causing downstream, conflicting fixes, etc.) — cite branches and stages by name.
  2. prioritized_actions: ordered list. Each entry's action_type MUST be in the allowed list. Rationale cites the observed funnel state.

No numbers. Stay grounded in the funnel-order logic (hook → click → lpv → atc → purchase).`;

  return runLlmDiagnostic({
    site: "holistic_cluster",
    tier: "premium",
    prompt,
    schema: Schema,
    validateFields: ["summary"],
    allowedLevers,
  });
}
