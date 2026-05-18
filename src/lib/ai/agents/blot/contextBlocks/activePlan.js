/**
 * [ACTIVE PLAN] context block.
 *
 * Renders working_draft state as an explicit checklist the LLM can scan
 * quickly. Replaces "model reads JSON state and infers next step" with
 * "model reads a structured checklist that calls out the next required
 * field by name." Per the eval rationale: explicit checklist > parsed JSON.
 *
 * Pulls schema (which fields exist, which are required, labels) from
 * stateHelpers/fields.js — single source of truth.
 */

import {
  REQUIRED_FIELDS,
  fieldLabel,
  nextRequiredField,
  isIntakeComplete,
} from "../stateHelpers";

function renderFieldRow(field, value) {
  const label = fieldLabel(field);
  if (value == null || value === "") return `  ${label}: ✗ not yet`;
  const summary =
    typeof value === "object"
      ? JSON.stringify(value).slice(0, 80)
      : String(value).slice(0, 80);
  return `  ${label}: ✓ ${summary}`;
}

export function renderActivePlanBlock(workingDraft) {
  if (!workingDraft || typeof workingDraft !== "object") return "";
  const inputs = workingDraft.user_inputs || {};
  const planTitle = workingDraft.title || "Untitled plan";
  const proposedAt = inputs.proposed_at;
  const detourCount = workingDraft.detour_count || 0;
  const lastIntakeCard = workingDraft.last_intake_card || null;

  const rows = REQUIRED_FIELDS.map((f) => renderFieldRow(f, inputs[f])).join("\n");
  const nextField = nextRequiredField(workingDraft);

  const lines = [
    "",
    "[ACTIVE PLAN — in progress]",
    `Title: ${planTitle}`,
    rows,
    isIntakeComplete(workingDraft)
      ? "Intake complete — propose_plan_document is unlocked."
      : `Next required: ${fieldLabel(nextField)}`,
  ];
  if (lastIntakeCard) lines.push(`Last intake card surfaced: ${lastIntakeCard}`);
  if (detourCount >= 3) {
    lines.push(
      `Detour turns since last intake interaction: ${detourCount}. If this turn is also off-plan, consider asking if they want to pause planning or resume.`
    );
  }
  if (proposedAt) lines.push("Plan has been proposed; user is reviewing.");
  return lines.join("\n");
}
