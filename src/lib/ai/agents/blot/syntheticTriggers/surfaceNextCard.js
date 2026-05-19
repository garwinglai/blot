/**
 * Shared helper: persist working_draft + insert assistant message carrying
 * the next intake card payload. No LLM call.
 *
 * Used by:
 *   - planStart (after creating + prefilling working_draft)
 *   - planResume (working_draft already exists; just re-surface the next card)
 *
 * Returns the inserted assistant message row so the caller can SSE-emit it.
 */

import {
  advanceWorkingDraft,
  cardForNextField,
  nextRequiredField,
  fieldLabel,
} from "../stateHelpers";

const INTRO_TEXT = {
  product_pick: "Which product are we advertising?",
  product_pricing: "Confirm the product economics so the budget math holds up.",
  budget_schedule: "Let's set the budget.",
  audience: "Who should see these ads?",
  geo: "Where should we run this?",
  customer_list: "Any existing customer list to seed the audience?",
  meta_pixel: "Pick the Meta pixel that tracks purchases.",
  sub_niche: "Your industry has a Special Ad Category — pick the sub-niche.",
  catalog: "Want to connect your product catalog for richer creative?",
};

/**
 * @param {Object} args
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.conversationId
 * @param {Object} args.conversation
 * @param {Object} args.workingDraft  — assumed already constructed/prefilled
 * @param {string} [args.actor]       — used in working_draft history
 * @returns {Promise<{ workingDraft, assistantMessage, cardType, isComplete }>}
 */
export async function surfaceNextIntakeCard({
  supabase,
  userId,
  conversationId,
  conversation,
  workingDraft,
  actor = "synthetic",
}) {
  const cardType = cardForNextField(workingDraft);
  const nextField = nextRequiredField(workingDraft);
  const isComplete = !cardType;

  console.log("[blot:surface-card] computed", {
    conversationId,
    cardType,
    nextField,
    isComplete,
    actor,
    workingDraftFields: Object.keys(workingDraft?.user_inputs || {}),
  });

  // When intake is complete, don't surface a card — return a "review the plan"
  // intro instead. The agent / UI handles the plan-review affordance.
  const introText = isComplete
    ? "Looks like every required field is filled. Want to review the plan?"
    : (INTRO_TEXT[cardType] || `Next: ${fieldLabel(nextField)}`);

  // Record the surface event in working_draft history so detour logic and
  // pill state stay in sync.
  const updatedDraft = isComplete
    ? workingDraft
    : advanceWorkingDraft(workingDraft, {}, { actor, lastIntakeCard: cardType });

  // Persist working_draft to conversation metadata.
  const existingMeta = conversation?.metadata || {};
  const { error: updateError } = await supabase
    .from("conversations")
    .update({
      metadata: { ...existingMeta, working_draft: updatedDraft, mode: "plan" },
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .eq("user_id", userId);

  if (updateError) {
    console.error("[blot:surface-card] update_failed", { conversationId, updateError });
    throw new Error(`Failed to persist working_draft: ${updateError.message}`);
  }

  // Insert assistant message. When complete, no intake_card_request — the UI
  // will show plan-review affordance instead.
  const metadata = { path: "blot_synthetic" };
  if (!isComplete) {
    metadata.intake_card_request = {
      card_type: cardType,
      product_id: updatedDraft.user_inputs?.product_id_choice?.product_id || null,
      reason: `Plan resumed (next required: ${fieldLabel(nextField)})`,
    };
  }

  const { data: assistantMessage, error: insertError } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: introText,
      metadata,
    })
    .select()
    .single();

  if (insertError || !assistantMessage) {
    console.error("[blot:surface-card] insert_failed", { insertError, conversationId });
    throw new Error(`Failed to insert intake card message: ${insertError?.message || "no row returned"}`);
  }

  return { workingDraft: updatedDraft, assistantMessage, cardType, isComplete, introText };
}
