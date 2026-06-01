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

  // Only product still has a card. Budget is conversational; audience/geo/pixel
  // are non-blocking soft nudges (not required gaps).
  const FIELD_TO_CARD = {
    product_id_choice: "product_pick",
  };

  const lines = ["", "[ACTIVE PLAN — in progress]", `Title: ${planTitle}`, rows];

  // Next-step directive sits right under the checklist so the model reads it
  // before composing chat.
  if (isIntakeComplete(workingDraft)) {
    lines.push("Intake complete — propose_plan_document is unlocked.");
  } else if (nextField === "budget_intent") {
    lines.push(
      "Next required: Budget",
      "→ Budget is CONVERSATIONAL — there is no budget card. Talk the number through: " +
        "always give your recommendation (profitable or not, whether or not the user named " +
        "an amount), then call set_budget the moment they agree on a daily (or lifetime) " +
        "amount. Do NOT surface a card and do NOT just say a number — set_budget is the commit."
    );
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
    "1. 'What's next?' / 'Let's see the plan' / silence on the next step → advance the next required field above. If it's Product, surface its card; if it's Budget, talk it through and (on agreement) call set_budget. Do NOT recap the plan in chat without moving the plan forward.",
    "2. BUDGET is conversational — there is no budget card. When the user names or agrees to an amount, call set_budget to confirm it (that IS the lock-in). While still discussing, you may use extract_budget_intent to capture partial signals. Always give your recommendation before committing.",
    "3. Audience, geo, and pixel are NON-BLOCKING. They default (cold prospecting / US / account pixel) and are editable in the plan later. Do NOT gate the plan on them or surface cards for them — mention them as a light nudge at most.",
    "4. If a PRODUCT card is already pending (most-recent assistant message has intake_card_request with the same card_type and the value still isn't set): do NOT call request_intake_card again — reference the existing card in prose ('confirm in the card above').",
    "5. User hints at cancelling or pivoting ('never mind', 'forget it', 'let's plan something else') → do NOT clear or pivot. Ask them to confirm save-or-replace and reference the plan by title.",
    "6. propose_plan_document is only valid once Product + Budget are both filled (checklist above shows ✓). While Budget still shows ✗, keep the budget conversation going; while Product shows ✗, surface its card."
  );
  return lines.join("\n");
}
