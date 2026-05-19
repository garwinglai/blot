/**
 * Synthetic trigger — "Plan a campaign" button click.
 *
 * Deterministic: NO conversational LLM call. Loads the user's full
 * strategist context, prefills working_draft.user_inputs from saved
 * campaign defaults (geo, audience, pixel), and surfaces a
 * StrategistSetupCard so the user can verify what's known before intake
 * proceeds. The setup card replaces the old "jump to first intake card"
 * behavior — defaults a user has already set don't get re-asked.
 *
 * Subsequent intake (via PlanningPill > Resume / inline Continue button)
 * targets only the fields NOT covered by defaults.
 *
 * @ref buildIntroSetupCardPayload — same data shape used by the existing
 *      strategist's intro-summary turn for consistency.
 */

import {
  advanceWorkingDraft,
  composePrefilled,
} from "../stateHelpers";
import { loadStrategistContext } from "../../strategist/loadContext";
import { buildIntroSetupCardPayload } from "../../strategist/systemPrompt";

const INTRO_NO_PRODUCT =
  "Let's plan a campaign. Here's what I already have on file — tap any row to adjust, then continue.";
const INTRO_WITH_PRODUCT = (productTitle) =>
  `Planning a campaign for ${productTitle}. Here's what I already have on file — tap any row to adjust, then continue.`;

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
 * Apply saved campaign_defaults to working_draft using the exact field
 * shapes the strategist's intake-submit endpoint writes. Only sets fields
 * the user hasn't already provided (defaults never overwrite user input).
 */
function applyDefaultsPrefill(draft, contextSnapshot) {
  const defaults = contextSnapshot?.business?.campaign_defaults || {};
  const inputs = draft?.user_inputs || {};
  const patch = {};

  // Geo: only when explicitly opted into use_default with a saved intent.
  if (
    defaults.geo?.behavior === "use_default" &&
    defaults.geo?.intent &&
    inputs.geo_intent == null
  ) {
    patch.geo_intent = defaults.geo.intent;
  }

  // Audience: customer_list_id is the saved value. "cold_prospecting" is a
  // legitimate sentinel — write it through as-is.
  if (
    defaults.audience?.behavior === "use_default" &&
    defaults.audience?.customer_list_id &&
    inputs.customer_list_choice == null
  ) {
    patch.customer_list_choice = defaults.audience.customer_list_id;
  }

  // Pixel: id may be a valid value or absent. Only set when present.
  if (
    defaults.pixel?.behavior === "use_default" &&
    defaults.pixel?.id &&
    !("pixel_id_choice" in inputs)
  ) {
    patch.pixel_id_choice = defaults.pixel.id;
  }

  if (Object.keys(patch).length === 0) return draft;
  return advanceWorkingDraft(draft, patch, { actor: "defaults_prefill" });
}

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
  });

  emit({ type: "user_message", message: userMessageRow });
  emit({ type: "thinking", step: "Loading your setup..." });

  // Load full strategist context — gives us brand_kit, campaign_defaults,
  // meta integration state, all in one shot using the existing source of
  // truth. Heavier than a direct query but stays aligned with what the
  // strategist's intro-summary turn reads.
  let contextSnapshot;
  try {
    const ctx = await loadStrategistContext({
      supabase,
      userId,
      conversationId,
      conversation,
      brandKit,
      mode: "plan",
      objective: "SALES",
    });
    contextSnapshot = ctx?.context_snapshot || null;
  } catch (err) {
    console.error("[blot:plan-start] context_load_failed", { err: err.message });
    emit({ type: "error", error: `Failed to load context: ${err.message}` });
    try { controller.close(); } catch (_) {}
    return;
  }

  // Build working_draft. Mention-prefill first (single product → product_id_choice),
  // then defaults-prefill for geo/audience/pixel.
  let workingDraft = conversation?.metadata?.working_draft || advanceWorkingDraft(null, {});
  workingDraft = composePrefilled(workingDraft, { mentions });
  workingDraft = applyDefaultsPrefill(workingDraft, contextSnapshot);

  const mentionedProducts = mentions?.products || [];
  if (mentionedProducts.length === 1 && !workingDraft.title) {
    workingDraft = advanceWorkingDraft(workingDraft, {
      title: `${mentionedProducts[0].title} campaign`,
    });
  }

  console.log("[blot:plan-start] prefill_applied", {
    filledFields: Object.keys(workingDraft.user_inputs || {}),
  });

  // Build setup card rows — same builder the strategist uses.
  const setupCardRows = buildIntroSetupCardPayload(contextSnapshot, workingDraft);
  console.log("[blot:plan-start] setup_card_rows", {
    rowCount: setupCardRows.length,
    rowKeys: setupCardRows.map((r) => r.key),
  });

  // Persist working_draft to conversation metadata.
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
    console.error("[blot:plan-start] metadata_update_failed", { metaUpdateError });
    emit({ type: "error", error: `failed to persist working_draft: ${metaUpdateError.message}` });
    try { controller.close(); } catch (_) {}
    return;
  }

  const introText = mentionedProducts.length === 1
    ? INTRO_WITH_PRODUCT(mentionedProducts[0].title)
    : INTRO_NO_PRODUCT;

  // Insert assistant message with setup_card + plan_continue flag.
  // No intake_card_request — the setup card is the surface; user reviews,
  // then hits Continue (or the pill's Resume) to advance to whatever's
  // still missing.
  const { data: assistantMessage, error: insertError } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: introText,
      metadata: {
        path: "blot_synthetic_plan_start",
        setup_card: { rows: setupCardRows },
        plan_continue: true,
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

  emit({ type: "chunk", content: introText });
  emit({
    type: "done",
    message: assistantMessage,
    tokens: { prompt: 0, completion: 0, total: 0 },
  });

  console.log("[blot:plan-start] done", {
    conversationId,
    assistantMessageId: assistantMessage.id,
    prefilledFields: Object.keys(workingDraft.user_inputs || {}),
    setupCardRowCount: setupCardRows.length,
  });

  try { controller.close(); } catch (_) {}
}
