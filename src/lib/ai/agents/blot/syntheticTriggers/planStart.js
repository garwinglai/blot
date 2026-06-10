/**
 * Synthetic trigger — "Plan a campaign" button click.
 *
 * Opens a planning CONVERSATION (no SetupCard). The opener prose is LLM-driven
 * via runIntakeTurn, grounded in the just-built working_draft + context:
 *   - Strategist context loads up front (brand, catalog, defaults, meta).
 *   - working_draft prefills from @-mention + campaign_defaults (audience/geo/
 *     pixel defaults are seeded for the plan but NOT surfaced — they're
 *     non-blocking).
 *   - runIntakeTurn streams the opener and leads into the first real gap: a
 *     product card when none is picked, the product-details card when economics
 *     are missing, or the budget conversation when product + economics are set.
 */

import {
  advanceWorkingDraft,
  composePrefilled,
  tagPrefilledFields,
} from "../stateHelpers";
import { loadStrategistContext } from "../../strategist/loadContext";
import { runIntakeTurn } from "../intakeConversation";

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
  const advanced = advanceWorkingDraft(draft, patch, { actor: "defaults_prefill" });
  // Tag these as defaults-prefilled so the intake-conversation prompt
  // splits them out of [USER CONFIRMED]. They become "user confirmed" only
  // when the user submits via intakeDispatch (which calls untagPrefilledFields).
  return tagPrefilledFields(advanced, Object.keys(patch));
}

export async function runPlanStartTrigger({
  controller,
  encoder,
  userMessageRow,
  conversation,
  brandKit,
  metaIntegration,
  mentions,
  objectivePreference = null,
  campaignGoal = null,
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
  //
  // Hint mode: if the user already has a chosen product on a resumed draft,
  // OR is starting from a single @-mention, fetch only that product (+ a
  // couple alternatives) instead of the full catalog.
  const existingDraft = conversation?.metadata?.working_draft || null;
  const mentionedSingleProductId =
    Array.isArray(mentions?.products) && mentions.products.length === 1
      ? (typeof mentions.products[0] === "string" ? mentions.products[0] : mentions.products[0]?.id)
      : null;
  const productIdHint =
    existingDraft?.user_inputs?.product_id_choice || mentionedSingleProductId || null;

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
      chosenProductIdHint: productIdHint,
    });
    contextSnapshot = ctx?.context_snapshot || null;
  } catch (err) {
    console.error("[blot:plan-start] context_load_failed", { err: err.message });
    emit({ type: "error", error: `Failed to load context: ${err.message}` });
    try { controller.close(); } catch (_) {}
    return;
  }

  // Build working_draft. Mention-prefill first (single product → product_id_choice),
  // then defaults-prefill for geo/audience/pixel. composePrefilled also stamps
  // the pricing-card ack when the @-mentioned product's economics are already
  // complete on the snapshot — keeps the PlanningPill in sync with the
  // server-side card-skip gate.
  let workingDraft = conversation?.metadata?.working_draft || advanceWorkingDraft(null, {});
  workingDraft = composePrefilled(workingDraft, { mentions, contextSnapshot });
  workingDraft = applyDefaultsPrefill(workingDraft, contextSnapshot);

  // Capture the user's explicit objective ask (e.g. "plan a traffic campaign for
  // X"). Stored on user_inputs so the Adaptive Strategist honors it and advises
  // on any tradeoff. These are NOT intake gates (not in INTAKE_FIELDS), so —
  // like the ack-pricing prefill in composePrefilled — we merge them straight
  // into user_inputs rather than through advanceWorkingDraft (which would route
  // non-field keys to the top level). Only set on a fresh ask; never overwrite a
  // value already captured on a resumed draft.
  const existingInputs = workingDraft.user_inputs || {};
  const intentPatch = {};
  if (objectivePreference && existingInputs.objective_preference == null) {
    intentPatch.objective_preference = objectivePreference;
  }
  if (campaignGoal && existingInputs.campaign_goal == null) {
    intentPatch.campaign_goal = campaignGoal;
  }
  if (Object.keys(intentPatch).length > 0) {
    workingDraft = { ...workingDraft, user_inputs: { ...existingInputs, ...intentPatch } };
  }

  // Resolve the @-mentioned product to its title via the just-loaded catalog.
  // mentions.products comes through as id strings (resolveMentionsFromText)
  // or {id,...} objects (older annotation-driven callers); tolerate both.
  const mentionedProducts = mentions?.products || [];
  const catalogProducts = contextSnapshot?.business?.products || [];
  let mentionedProductTitle = null;
  if (mentionedProducts.length === 1) {
    const first = mentionedProducts[0];
    const id = typeof first === "string" ? first : first?.id;
    if (id) {
      const match = catalogProducts.find(
        (p) => p.id === id || p.shopify_product_id === id
      );
      mentionedProductTitle =
        match?.title || (typeof first === "object" ? first?.title : null) || null;
    }
  }
  if (mentionedProductTitle && !workingDraft.title) {
    workingDraft = advanceWorkingDraft(workingDraft, {
      title: `${mentionedProductTitle} campaign`,
    });
  }

  console.log("[blot:plan-start] prefill_applied", {
    filledFields: Object.keys(workingDraft.user_inputs || {}),
  });

  // Hand off to runIntakeTurn for the prose stream + persistence + message
  // insertion. There is no SetupCard — the opener prose (grounded in the
  // just-built working_draft + contextSnapshot) leads straight into the first
  // gap: a product card when none is picked, or the budget conversation.
  let assistantMessage = null;
  try {
    const turn = await runIntakeTurn({
      controller,
      encoder,
      supabase,
      userId,
      conversationId,
      conversation,
      workingDraft,
      contextSnapshot,
      mode: "plan_start",
      assistantMessagePath: "blot_synthetic_plan_start",
    });
    assistantMessage = turn.assistantMessage;
  } catch (err) {
    console.error("[blot:plan-start] run_intake_turn_failed", { error: err?.message || err });
    emit({ type: "error", error: err?.message || "failed to generate plan-start response" });
    try { controller.close(); } catch (_) {}
    return;
  }

  console.log("[blot:plan-start] done", {
    conversationId,
    assistantMessageId: assistantMessage?.id || null,
    prefilledFields: Object.keys(workingDraft.user_inputs || {}),
  });

  try { controller.close(); } catch (_) {}
}
