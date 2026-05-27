/**
 * Intake conversation runtime — the LLM-driven replacement for the
 * hard-coded INTRO_TEXT / SUBMIT_RECEIPT_LABEL / NEXT_CARD_LABEL paths in
 * syntheticTriggers + preambleBuilders.
 *
 * Architecture (per BLOT-UNIFIED-AGENT-PLAN, Phase 1):
 *   - Deterministic state machine still owns "what's next" (INTAKE_FIELDS
 *     schema + nextRequiredField()). The LLM cannot pick the wrong card
 *     because the LLM has NO card-surfacing tool.
 *   - LLM owns ONLY the prose: a 1-3 sentence strategist's lead-in,
 *     grounded in the user's product / brand / budget context.
 *   - Runtime programmatically attaches the intake_card_request (or
 *     setup_card) to the assistant message metadata after the prose
 *     finishes streaming.
 *
 * This is Phase 1 — the runtime is built and unit-testable but NOT wired
 * into the route handlers. Wiring happens in Phase 2 (replace planStart)
 * and Phase 3 (replace surfaceNextCard + buildGatherContinuation).
 */

import { randomUUID } from "crypto";
import { chatStreamUnified } from "@/lib/ai/shared/chatRuntime/chatStreamUnified";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";
import { recordUserUsage, incrementUsage } from "@/lib/utils/rateLimit";
import {
  advanceWorkingDraft,
  cardForField,
  cardForNextIntakeCard,
  fieldForCard,
  nextIntakeCard,
  isIntakeComplete,
} from "../stateHelpers";
import { buildIntakeConversationPrompt } from "./systemPrompt";
import { enrichIntakeCardRequest } from "@/lib/ai/agents/strategist/sharedHelpers";
import { stripBanned } from "@/lib/ai/shared/voicePrimitives";

/**
 * Map a working_draft.user_inputs key (the canonical schema field) to the
 * intake card the user just submitted. Used to translate the caller's
 * `justSubmittedField` into the prompt's [JUST SUBMITTED] block.
 *
 * Most callers pass the schema field key directly; some legacy paths only
 * have the card_type the user submitted (e.g. "budget_schedule"), so we
 * accept either form and normalize.
 */
function normalizeSubmittedField(submitted) {
  if (!submitted) return null;
  // Already a schema field key (cardForField resolves to a real cardName).
  if (cardForField(submitted)) return submitted;
  // Card-type form — reverse-lookup via the schema's cardName.
  const field = fieldForCard(submitted);
  if (field) return field;
  // Unknown — pass through so the prompt at least surfaces what was
  // submitted (label resolution may still fail but the context isn't lost).
  return submitted;
}

/**
 * @typedef {Object} IntakeTurnResult
 * @property {Object} workingDraft         — possibly advanced (lastIntakeCard updated)
 * @property {Object} assistantMessage     — inserted chat_messages row
 * @property {string} prose                — what the LLM wrote (or programmatic fallback)
 * @property {Object|null} intakeCardRequest — { card_type, product_id, reason } when next_step, null otherwise
 * @property {boolean} isComplete          — true when no required fields remain
 * @property {Object} tokens               — { prompt, completion, total }
 */

/**
 * Run an intake conversation turn.
 *
 * @param {Object} args
 * @param {ReadableStreamDefaultController} [args.controller] — when provided, SSE events stream live
 * @param {TextEncoder} [args.encoder]
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.conversationId
 * @param {Object} args.conversation
 * @param {Object} args.workingDraft       — pre-built / pre-filled by caller
 * @param {Object} args.contextSnapshot    — pre-loaded strategist context
 * @param {string|null} [args.justSubmittedField] — schema field key or card_type the user just filled
 * @param {string} [args.mode]             — "plan_start" | "next_step"
 * @param {Object} [args.budgetRec]
 * @param {Object} [args.budgetStrategy]
 * @param {Array}  [args.setupCardRows]    — required when mode=plan_start; the SetupCard payload
 * @param {string} [args.model]
 * @param {string} [args.assistantMessagePath] — metadata.path tag for the persisted row
 * @param {Object} [args.extraMessageMetadata] — extra keys merged into the assistant
 *   message metadata (e.g. { phase, intent, mode, funnel_card }) for callers that
 *   stamp strategist-style context onto the row. setup_card / plan_continue /
 *   intake_card_request keys set by runIntakeTurn take precedence.
 * @returns {Promise<IntakeTurnResult>}
 */
export async function runIntakeTurn(args) {
  const {
    controller = null,
    encoder = null,
    supabase,
    userId,
    conversationId,
    conversation,
    workingDraft: inputDraft,
    contextSnapshot,
    justSubmittedField: rawSubmittedField = null,
    mode = "next_step",
    budgetRec = null,
    budgetStrategy = null,
    setupCardRows = null,
    model = null,
    assistantMessagePath = "blot_intake_conversation",
    extraMessageMetadata = null,
  } = args;

  if (!supabase) throw new Error("runIntakeTurn: supabase is required");
  if (!conversationId) throw new Error("runIntakeTurn: conversationId is required");
  if (!userId) throw new Error("runIntakeTurn: userId is required");
  if (mode === "plan_start" && !setupCardRows) {
    throw new Error("runIntakeTurn: setupCardRows is required when mode='plan_start'");
  }

  const emitSSE = buildSSEEmitter(controller, encoder);
  const justSubmittedField = normalizeSubmittedField(rawSubmittedField);

  // Compute the next intake step deterministically. This is the single
  // source of truth for "which card to surface" — the LLM never sees this
  // as a choice, only as context for what to write about. nextIntakeCard
  // (vs. nextRequiredField) honors the product_pricing virtual gate when
  // contextSnapshot is provided, so missing product economics surface their
  // card before the runtime walks the rest of REQUIRED_FIELDS.
  const nextField = nextIntakeCard(inputDraft, contextSnapshot);
  const intakeComplete = isIntakeComplete(inputDraft, contextSnapshot);

  emitSSE({ type: "thinking", step: thinkingPhraseFor(mode, justSubmittedField) });

  const systemPrompt = buildIntakeConversationPrompt({
    workingDraft: inputDraft,
    contextSnapshot,
    justSubmittedField,
    nextField,
    budgetRec,
    budgetStrategy,
    mode,
  });

  // Stream the prose. No tools — the LLM's only job is the strategist beat.
  // The user-facing "message" passed to the LLM is a thin synthetic prompt
  // so chatStreamUnified has a `message` to wrap in a final user turn; the
  // real signal is in the system prompt's [LOCKED IN] / [JUST SUBMITTED] /
  // [NEXT TOPIC] blocks.
  const syntheticUserMessage = buildSyntheticUserMessage({
    mode,
    justSubmittedField,
    nextField,
    intakeComplete,
  });

  let prose = "";
  let tokens = { prompt: 0, completion: 0, total: 0 };

  try {
    const stream = chatStreamUnified({
      message: syntheticUserMessage,
      history: [],
      systemPrompt,
      tools: {},
      model,
      mode: "plan",
      needsExtendedThinking: false,
    });

    for await (const chunk of stream) {
      if (chunk.content && !chunk.done) {
        emitSSE({ type: "chunk", content: chunk.content });
        // chatStreamUnified yields incremental text-delta chunks AND a final
        // done chunk whose `content` is the FULL accumulated text. We
        // emit-stream the incremental deltas to SSE but accumulate from the
        // done chunk (it's authoritative) to avoid double-counting.
      } else if (chunk.done) {
        prose = chunk.content || "";
        tokens = chunk.tokens || tokens;
      }
    }
  } catch (err) {
    console.error("[intake-conversation] stream failed:", err?.message || err);
    // Programmatic fallback prose so the user always sees something. The
    // card still surfaces below — they can keep going.
    prose = fallbackProse({ mode, justSubmittedField, nextField });
    emitSSE({ type: "chunk", content: prose });
  }

  prose = stripXmlFromContent(prose).trim();

  // Belt-and-suspenders: if the LLM produced empty content AND chatStreamUnified's
  // own no-output retry also produced nothing, fall back to a programmatic
  // line so the user never sees an empty assistant bubble above a card.
  if (!prose) {
    prose = fallbackProse({ mode, justSubmittedField, nextField });
    emitSSE({ type: "chunk", content: prose });
  }

  // Compute the card the runtime will attach. In plan_start mode the
  // SetupCard is the affordance — no intake_card_request. In next_step
  // mode the next required field maps to its intake card. Routes through
  // cardForNextIntakeCard so the product_pricing virtual gate fires when
  // contextSnapshot reveals incomplete product economics.
  const cardType = mode === "plan_start" ? null : cardForNextIntakeCard(inputDraft, contextSnapshot);
  const productId = inputDraft?.user_inputs?.product_id_choice;
  const productIdString =
    typeof productId === "string"
      ? productId
      : productId?.product_id || productId?.id || null;

  // Merge passed budget data into blot_decisions BEFORE downstream consumers
  // (enrichIntakeCardRequest, advanceWorkingDraft) read the draft. Without
  // this, runIntakeTurn accepts budgetRec/budgetStrategy as args but only
  // routes them into the LLM system prompt — never into the draft — so
  // enrichIntakeCardRequest's `decisions.budget_recommendation` reads null
  // and the budget_schedule card's "Use Blot's recommendation" button is
  // silently hidden. Mirrors runBlot.js:418-425 + syntheticTrigger.js:192-210.
  const enrichedDraft = (budgetRec || budgetStrategy)
    ? {
        ...inputDraft,
        blot_decisions: {
          ...(inputDraft?.blot_decisions || {}),
          ...(budgetRec && { budget_recommendation: budgetRec }),
          ...(budgetStrategy && { budget_strategy: budgetStrategy }),
        },
      }
    : inputDraft;

  // Build the bare request, then enrich with card-type-specific prefill so
  // the StrategistProductPricingCard (and the other cards' future prefill
  // needs) see populated product/brand/economics data on first paint —
  // not a blank form the user has to retype. enrichIntakeCardRequest is
  // the single source of truth for prefill shape (defined in
  // strategist/sharedHelpers.js); reusing it keeps this path aligned with
  // any future fields the strategist LLM path picks up.
  const bareRequest = cardType
    ? {
        card_type: cardType,
        product_id: productIdString,
        // Reason is what the existing intake cards render as a subtitle.
        // Keep it terse + first-person; the prose already does the heavy
        // lifting upstream of the card.
        reason: reasonForCard(cardType, nextField),
      }
    : null;
  const intakeCardRequest = bareRequest
    ? enrichIntakeCardRequest(bareRequest, contextSnapshot, enrichedDraft)
    : null;

  // Record that we surfaced this card so the planning pill / detour logic
  // stay coherent (same as surfaceNextIntakeCard). Use enrichedDraft so the
  // budget_recommendation / budget_strategy persist across this turn.
  const advancedDraft = cardType
    ? advanceWorkingDraft(enrichedDraft, {}, { actor: "intake_conversation", lastIntakeCard: cardType })
    : enrichedDraft;

  // Persist working_draft + mode=plan to conversation metadata. Re-read
  // fresh metadata to avoid clobbering concurrent writes (intake-submit,
  // settings) — same pattern runStrategist + runSyntheticTrigger use.
  try {
    const { data: freshConv } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversationId)
      .eq("user_id", userId)
      .maybeSingle();
    const freshMeta = freshConv?.metadata || conversation?.metadata || {};
    // Mirror working_draft.product_id_choice onto conversation-level
    // active_product_id so the chat path's [ACTIVE PRODUCT] block stays
    // aligned with the plan's locked product. Otherwise a user who started a
    // plan via the button (product prefilled into working_draft) wouldn't
    // see active_product_id set, and the chat would fall through to the
    // [IN SCOPE] history branch instead of the cleaner ACTIVE block.
    const productLocked = advancedDraft?.user_inputs?.product_id_choice || null;
    const nextMeta = {
      ...freshMeta,
      working_draft: advancedDraft,
      mode: "plan",
      ...(productLocked && { active_product_id: productLocked }),
    };
    const { error: updateError } = await supabase
      .from("conversations")
      .update({
        metadata: nextMeta,
        updated_at: new Date().toISOString(),
      })
      .eq("id", conversationId)
      .eq("user_id", userId);
    if (updateError) {
      console.error("[intake-conversation] working_draft persist failed:", updateError.message);
    }
  } catch (err) {
    console.error("[intake-conversation] working_draft persist threw:", err?.message || err);
  }

  // Build assistant message metadata. plan_start carries the setup_card +
  // plan_continue flag (matches the existing planStart.js shape so the
  // frontend renders identically). next_step carries intake_card_request.
  // extraMessageMetadata merges underneath the runtime-set keys so callers
  // can stamp strategist-style context (phase, intent, funnel_card) without
  // clobbering setup_card / intake_card_request.
  const messageMetadata = { ...(extraMessageMetadata || {}), path: assistantMessagePath };
  if (mode === "plan_start" && setupCardRows) {
    messageMetadata.setup_card = { rows: setupCardRows };
    messageMetadata.plan_continue = true;
  } else if (intakeCardRequest) {
    messageMetadata.intake_card_request = intakeCardRequest;
  }

  // Insert assistant message. We persist synchronously so the caller can
  // emit the real DB row in the done SSE event (matches planStart / runBlot
  // pattern — the frontend keys on the real id).
  const { data: assistantMessage, error: insertError } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: prose,
      tokens_prompt: tokens.prompt || 0,
      tokens_completion: tokens.completion || 0,
      tokens_total: tokens.total || 0,
      metadata: messageMetadata,
    })
    .select()
    .single();

  if (insertError || !assistantMessage) {
    console.error("[intake-conversation] message insert failed:", insertError);
    throw new Error(`Failed to insert assistant message: ${insertError?.message || "no row returned"}`);
  }

  // Record token usage (fire-and-forget — same pattern as runBlot).
  if (tokens.total > 0 && userId) {
    recordUserUsage(userId, tokens.completion, supabase, {
      source: model || "intake_conversation",
      model,
      conversationId,
    }).catch(() => {});
    incrementUsage("chat_tokens", tokens.total);
  }

  // Final done event — caller may want to close the stream after this.
  emitSSE({ type: "done", message: assistantMessage, tokens });

  return {
    workingDraft: advancedDraft,
    assistantMessage,
    prose,
    intakeCardRequest,
    isComplete: intakeComplete,
    tokens,
  };
}

// ── Helpers ────────────────────────────────────────────────────────────────

function buildSSEEmitter(controller, encoder) {
  if (!controller || !encoder) return () => {};
  return (event) => {
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    } catch (_) {
      // stream may be closed
    }
  };
}

/**
 * Synthetic user message handed to chatStreamUnified. The model treats this
 * as the final user turn but it carries no real information — the prompt's
 * [LOCKED IN] / [JUST SUBMITTED] / [NEXT TOPIC] blocks already say everything
 * the LLM needs. We use a small directive here so the model knows what to
 * produce on this turn (a single intake beat, not a long response).
 */
function buildSyntheticUserMessage({ mode, justSubmittedField, nextField, intakeComplete }) {
  if (mode === "plan_start") {
    return "(user just clicked 'Plan a campaign'. Acknowledge that planning is starting, show them what you know about their business, point at the setup card. Per your instructions.)";
  }
  if (intakeComplete) {
    return "(user just submitted the last required value. Acknowledge it, then hand off to plan review. Per your instructions.)";
  }
  if (justSubmittedField) {
    return `(user just locked in ${justSubmittedField}. React to that specific value first, then lead into ${nextField || "the next step"}. Per your instructions.)`;
  }
  // Resuming path — used when the user clicks Continue on the setup card
  // (no justSubmittedField but mode=next_step). Treat as a Continue click.
  return `(user just clicked Continue on the setup card. Acknowledge that, then lead into ${nextField || "the next step"}. Per your instructions.)`;
}

function thinkingPhraseFor(mode, justSubmittedField) {
  if (mode === "plan_start") return "Pulling your setup...";
  if (justSubmittedField) return "Looking at what's next...";
  return "Picking up where we left off...";
}

/**
 * Programmatic fallback prose when the LLM stream fails or returns empty
 * even after the no-output retry. Plain, deterministic, never blocks the
 * user from advancing — the card still surfaces below.
 *
 * Returns go through stripBanned so any future edit that adds an em dash
 * or semicolon gets caught at runtime, not in the user's chat.
 */
function fallbackProse({ mode, justSubmittedField, nextField }) {
  if (mode === "plan_start") {
    return stripBanned("Here's what I have on file for the campaign. Tap any row below to adjust, or continue when it looks right.");
  }
  if (justSubmittedField && nextField) {
    return stripBanned("Locked that in. The next thing I need is below.");
  }
  if (nextField) {
    return stripBanned("Picking up where we left off. The next thing I need is below.");
  }
  return stripBanned("Every required field is filled. Ready to review the plan.");
}

/**
 * Short, first-person reason rendered as the intake card subtitle. The LLM's
 * prose carries the strategic framing; this is just a one-line label so the
 * card stands on its own if the user scrolls past the prose.
 *
 * Returns go through stripBanned for the same reason as fallbackProse.
 */
function reasonForCard(cardType, nextField) {
  const REASONS = {
    product_pick: "Pick the product this campaign promotes.",
    product_pricing: "Confirm price and margin so I can size the budget against real economics.",
    budget_schedule: "Set the daily spend and run length.",
    meta_pixel: "Pick the pixel I should optimize against.",
    geo: "Tell me where this should run.",
    customer_list: "Pick the audience strategy. Cold prospecting or retention against an existing list.",
    sub_niche: "Pick the Meta Special Ad Category sub-niche.",
    catalog: "Connect the catalog for richer creative.",
  };
  return stripBanned(REASONS[cardType] || `Next required: ${nextField || cardType}.`);
}
