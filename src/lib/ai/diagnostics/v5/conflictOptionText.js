/**
 * v5 Phase F — LLM site #3: conflict-finding option text.
 *
 * Cosmetic per-option reasoning when two branches fire competing actions
 * (master §13 conflict findings — Blot stays neutral). One LLM call per
 * conflict; output renders inside ConflictCard.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §13, §16 | confidence: HIGH.
 */

import { z } from "zod";
import { runLlmDiagnostic } from "./runLlmDiagnostic";

const Schema = z.object({
  pro: z.string().min(10).max(280),
  con: z.string().min(10).max(280),
  expected_outcome_if_taken: z.string().min(10).max(280),
});

export async function generateConflictOptionText({ actionType, branchId, otherActionType }) {
  const prompt = `You're explaining one option in a conflict between two recommended actions for an underperforming Meta ad campaign.

Option being described: ${actionType} (from ${branchId})
Competing option: ${otherActionType}

Write three short fields:
  - pro: one sentence on why this option might help, citing the observed signal
  - con: one sentence on the trade-off (e.g., resets Meta optimization, post-click impact)
  - expected_outcome_if_taken: one sentence on what the user should watch for

Do NOT include numbers, percentages, dollar amounts, or threshold values. Cite the observed metric or band, not specific values.`;

  return runLlmDiagnostic({
    site: "conflict_option_text",
    tier: "fast",
    prompt,
    schema: Schema,
    validateFields: ["pro", "con", "expected_outcome_if_taken"],
  });
}
