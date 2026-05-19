/**
 * Synthetic trigger — "Plan a campaign" button click.
 *
 * Fires on /api/chat/stream when extraMetadata.intent === "plan_start".
 * Deterministic: NO LLM call. Creates working_draft, applies brand-kit /
 * mention prefills via stateHelpers.composePrefilled, surfaces the first
 * intake card, persists. Mirrors the strategist's intake-submit synthetic
 * pattern for SSE shape so the frontend renders identically.
 *
 * Cardinality:
 *   - Mentioned exactly 1 product → product_id_choice prefilled → first card is budget_schedule
 *   - No mention OR ≥ 2 mentions → first card is product_pick
 */

import { randomUUID } from "crypto";
import {
  advanceWorkingDraft,
  composePrefilled,
  nextRequiredField,
  cardForNextField,
  fieldLabel,
} from "../stateHelpers";

const INTRO_TEXT_FIRST_PRODUCT_PICK =
  "Let's plan a campaign. First — which product are we advertising?";
const INTRO_TEXT_WITH_PRODUCT = (productTitle) =>
  `Planning a campaign for ${productTitle}. Let's set the budget.`;

function buildSSEEmitter(controller, encoder) {
  return (event) => {
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    } catch (_) {
      // ignored — stream may already be closed
    }
  };
}

/**
 * @param {Object} args
 * @param {ReadableStreamDefaultController} args.controller
 * @param {TextEncoder} args.encoder
 * @param {Object} args.userMessageRow  — persisted "Plan a campaign" message row
 * @param {Object} args.conversation
 * @param {Object} args.brandKit
 * @param {Object} args.metaIntegration
 * @param {Object} args.mentions        — { products: [{id, title}, ...], assets: [] }
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.conversationId
 */
export async function runPlanStartTrigger({
  controller,
  encoder,
  userMessageRow,
  conversation,
  brandKit,
  metaIntegration,
  mentions,
  supabase,
  userId,
  conversationId,
}) {
  const emit = buildSSEEmitter(controller, encoder);

  console.log("[blot:plan-start] entry", {
    conversationId,
    userId,
    hasExistingDraft: !!conversation?.metadata?.working_draft,
    mentionedProductCount: (mentions?.products || []).length,
    hasBrandKit: !!brandKit,
    hasMetaIntegration: !!metaIntegration,
    hasPixelId: !!metaIntegration?.metadata?.pixel_id,
  });

  // 1. Echo user message + immediate thinking feedback. Emitting thinking
  //    BEFORE the DB work gives the user visible "something is happening"
  //    text during the brief 50-200ms of latency. Without it the flow looks
  //    silent — click → blank chat → message appears.
  emit({ type: "user_message", message: userMessageRow });
  emit({ type: "thinking", step: "Initializing campaign planning..." });

  // 2. Build working_draft. Start from any existing one so re-clicking the
  //    button without canceling doesn't wipe partial progress.
  let workingDraft = conversation?.metadata?.working_draft || advanceWorkingDraft(null, {});
  const draftBeforePrefill = Object.keys(workingDraft.user_inputs || {});
  workingDraft = composePrefilled(workingDraft, { brandKit, metaIntegration, mentions });
  const draftAfterPrefill = Object.keys(workingDraft.user_inputs || {});
  const prefilledFields = draftAfterPrefill.filter((k) => !draftBeforePrefill.includes(k));
  console.log("[blot:plan-start] prefill_applied", { prefilledFields });

  // Title: best-effort from a mentioned product, otherwise leave the default.
  const mentionedProducts = mentions?.products || [];
  if (mentionedProducts.length === 1 && !workingDraft.title) {
    workingDraft = advanceWorkingDraft(workingDraft, {
      title: `${mentionedProducts[0].title} campaign`,
      product_id_choice: { product_id: mentionedProducts[0].id, title: mentionedProducts[0].title, source: "button_mention" },
    });
  }

  // 3. Determine first card to surface.
  const cardType = cardForNextField(workingDraft) || "product_pick";
  const nextField = nextRequiredField(workingDraft);
  console.log("[blot:plan-start] card_decision", { cardType, nextField });
  workingDraft = advanceWorkingDraft(workingDraft, {}, {
    actor: "button_plan_start",
    lastIntakeCard: cardType,
  });

  // 4. Persist working_draft to conversation metadata.
  const existingMeta = conversation?.metadata || {};
  const { error: metaUpdateError } = await supabase
    .from("conversations")
    .update({
      metadata: { ...existingMeta, working_draft: workingDraft, mode: "plan" },
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .eq("user_id", userId);

  if (metaUpdateError) {
    console.error("[blot:plan-start] metadata_update_failed", { conversationId, metaUpdateError });
    emit({ type: "error", error: `failed to persist working_draft: ${metaUpdateError.message}` });
    try { controller.close(); } catch (_) {}
    return;
  }

  // 5. Insert deterministic assistant message carrying the intake card payload.
  const introText = mentionedProducts.length === 1
    ? INTRO_TEXT_WITH_PRODUCT(mentionedProducts[0].title)
    : INTRO_TEXT_FIRST_PRODUCT_PICK;

  const cardPayload = {
    card_type: cardType,
    product_id: mentionedProducts[0]?.id || null,
    reason: `Plan started via button (next required: ${fieldLabel(nextField || "product")})`,
  };

  const { data: assistantMessage, error: insertError } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: introText,
      metadata: {
        path: "blot_synthetic_plan_start",
        intake_card_request: cardPayload,
      },
    })
    .select()
    .single();

  if (insertError || !assistantMessage) {
    console.error("[blot:plan-start] insert_failed", { insertError });
    emit({ type: "error", error: insertError?.message || "failed to persist assistant message" });
    try { controller.close(); } catch (_) {}
    return;
  }

  // 6. Stream the assistant message back. SSE event shape mirrors the
  // existing strategist synthetic trigger: chunk(s) for the body text, then
  // a single `done` carrying the full persisted message row. The frontend's
  // onDone handler reads message.metadata directly, so the full row is
  // mandatory here — emitting just message_id will null-crash useChat.js.
  emit({ type: "chunk", content: introText });
  emit({
    type: "done",
    message: assistantMessage,
    tokens: { prompt: 0, completion: 0, total: 0 },
  });

  console.log("[blot:plan-start] done", {
    conversationId,
    assistantMessageId: assistantMessage.id,
    cardType,
    nextField,
    workingDraftFields: Object.keys(workingDraft.user_inputs || {}),
  });

  try { controller.close(); } catch (_) {}
}
