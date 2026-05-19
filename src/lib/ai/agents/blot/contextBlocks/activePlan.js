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

  const FIELD_TO_CARD = {
    product_id_choice: "product_pick",
    budget_intent: "budget_schedule",
    customer_list_choice: "customer_list",
    geo_intent: "geo",
    pixel_id_choice: "meta_pixel",
  };

  const lines = ["", "[ACTIVE PLAN — in progress]", `Title: ${planTitle}`, rows];

  // Next-step directive sits right under the checklist so the model reads it
  // before composing chat. Calling out the exact tool + card name removes the
  // "paraphrase next step in chat" failure mode from the live eval pass.
  if (isIntakeComplete(workingDraft)) {
    lines.push("Intake complete — propose_plan_document is unlocked.");
  } else {
    const nextCardName = FIELD_TO_CARD[nextField];
    lines.push(
      `Next required: ${fieldLabel(nextField)}`,
      `→ Call request_intake_card with card_name="${nextCardName}" to surface that card. Do not type the question into chat instead — the card IS the question.`
    );
  }

  if (lastIntakeCard) lines.push(`Last intake card surfaced: ${lastIntakeCard}`);
  if (detourCount >= 3) {
    lines.push(
      `Detour turns since last intake interaction: ${detourCount}. If this turn is also off-plan, consider asking if they want to pause planning or resume.`
    );
  }
  if (proposedAt) lines.push("Plan has been proposed; user is reviewing.");

  // Catch-all behavior rules. Ordered by how often they fire in real usage so
  // the model sees the most-relevant rule first.
  lines.push(
    "",
    "Rules while this plan is active:",
    "1. 'What's next?' / 'Let's see the plan' / silence on the next step → call request_intake_card for the field above. Do NOT recap the plan in chat without surfacing the card.",
    "2. User revises a value already filled (budget, geo, audience) → call the matching update tool (extract_budget_intent for budget, update_geo for geo, update_customer_list_choice for audience). Acknowledge AFTER the tool call, not instead of it.",
    "3. User hints at cancelling or pivoting ('never mind', 'forget it', 'let's plan something else') → do NOT clear or pivot. Ask them to confirm save-or-replace and reference the plan by title.",
    "4. propose_plan_document is only valid once every required field is filled (checklist above shows ✓ on all). While any field still shows ✗, surface the next intake card instead."
  );
  return lines.join("\n");
}
