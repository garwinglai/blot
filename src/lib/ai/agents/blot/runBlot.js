/**
 * Unified Blot agent runner — the single LLM entry point for chat turns.
 *
 * Handles plan / analyze / converse in one loop. The only turn that does NOT
 * route here is the campaign-pinned route (conversation.metadata.campaign_id
 * set), which keeps its strict data-grounding persona via runStreamController.
 *
 * Per turn:
 *   1. computeBlotState — derive hasWorkingDraft / phase / intent.
 *   2. buildBlotPrompt — voice + behavior + conditional context blocks.
 *   3. buildBlotTools  — registry composed from strategist/analyst/converse builders.
 *   4. chatStreamUnified — generator that yields SSE-shaped events.
 *   5. Translate yields to SSE, mirror streamHandler's persistence + metadata.
 */

import { randomUUID } from "crypto";
import { debitLLM } from "@/lib/billing/credits";
import { buildBlotPrompt } from "./systemPrompt";
import { buildBlotTools } from "./toolRegistry";
import { buildSimplePrompt } from "./simple/buildSimplePrompt";
import { buildSimpleTools } from "./simple/buildSimpleTools";
import { buildSimpleCreativePrompt } from "./simple/buildSimpleCreativePrompt";
import { buildSimpleCreativeTools } from "./simple/buildSimpleCreativeTools";
import { chatStreamUnified } from "@/lib/ai/shared/chatRuntime/chatStreamUnified";
import { resolveChatModel } from "@/lib/ai/core/resolveChatModel";
import { stripXmlFromContent, stripGeneratedImageMarkdown } from "@/lib/utils/sanitizeContent";
import { toDailyBudgetCents } from "@/lib/ads/business/extractBusinessMetrics";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";
import { pickThinkingPhrase } from "@/lib/ai/shared/thinkingPhrases";
import { resolveProductImages } from "@/lib/ai/shared/productImages";
import { buildPlanAlertsText } from "@/lib/ads/business/buildPlanAlerts";
import { buildPlanStructureText } from "@/lib/ads/business/buildPlanStructure";
import { enrichIntakeCardRequest, fusedEmitPlanDocument } from "@/lib/ai/agents/strategist/sharedHelpers";
import { loadStrategistContext } from "@/lib/ai/agents/strategist/loadContext";
import { computeBudgetRecommendation } from "@/lib/ai/agents/strategist/computeBudgetRecommendation";
import { computeBudgetStrategy } from "@/lib/ai/agents/strategist/computeBudgetStrategy";
import { classifyGaps } from "@/lib/ai/agents/strategist/gapClassifier";
import { articulateProposedPlan } from "@/lib/ai/agents/strategist/proposeAndEmit";
import { nextIntakeCard } from "./stateHelpers";
import { productEconomicsIncomplete } from "@/lib/ai/agents/strategist/resolvers";
import {
  annotateMessageWithImages,
  enrichHistoryWithImages,
  annotateReferenceableImages,
  findLatestGeneratedImageUrl,
} from "@/lib/ai/shared/imageAnnotations";

/**
 * Single DB lookup for product titles, given a union of IDs.
 * Returns Map<id, title>. Empty map on error or empty input — callers
 * fall through to a null title rather than failing the turn.
 */
async function fetchProductTitles(supabase, userId, productIds) {
  if (!productIds || productIds.length === 0) return new Map();
  const { data: rows, error } = await supabase
    .from("products")
    .select("id, title")
    .eq("user_id", userId)
    .in("id", productIds);
  if (error) {
    console.warn("[blot:diag] fetch_product_titles failed:", error.message);
    return new Map();
  }
  return new Map((rows || []).map((r) => [r.id, r.title]));
}

/**
 * Mirror of fetchProductTitles for assets. The assets table has no `title`
 * column — uses file_name (e.g. "lifestyle_shot.jpg") as the human-readable
 * label so Blot can reference the file rather than the bare UUID in chat.
 */
async function fetchAssetTitles(supabase, userId, assetIds) {
  if (!assetIds || assetIds.length === 0) return new Map();
  const { data: rows, error } = await supabase
    .from("assets")
    .select("id, file_name")
    .eq("user_id", userId)
    .in("id", assetIds);
  if (error) {
    console.warn("[blot:diag] fetch_asset_titles failed:", error.message);
    return new Map();
  }
  return new Map((rows || []).map((r) => [r.id, r.file_name]));
}

/**
 * Pull bare IDs out of a mentions array. The client persists mentions as
 * bare strings (resolveMentionsFromText shape) but older annotation paths
 * write {id, title} objects — accept both.
 */
function extractMentionIds(raw) {
  return (Array.isArray(raw) ? raw : [])
    .map((m) => (typeof m === "string" ? m : m?.id))
    .filter(Boolean);
}

/**
 * Build the full mention scope for this turn — what the user @-mentioned
 * right now, what they referenced in prior turns of the same conversation,
 * and the persisted active-focus product (if any).
 *
 * Why this exists: without history mentions, the LLM sees a product by
 * name in chat scrollback but has no UUID source to pass to tools. It
 * invents slugs from titles (the "invalid_product_id" rejection in
 * dogfood). Surfacing history IDs in a single structured object means
 * every product the user has @-mentioned in this conversation stays
 * resolvable to its UUID — even on turns that don't @ it again.
 *
 * Returns:
 *   {
 *     current:  { products: [{id, title}], assets, campaigns },  // this turn
 *     history:  { products: [{id, title}], assets, campaigns },  // strictly prior, newest-first
 *     activeProductId: string | null,                             // from conversation.metadata
 *     flags:    { hasUsedProductMentions, hasUsedAssetMentions }, // tip-suppression
 *   }
 *
 * One DB query per turn (product titles only — assets/campaigns resolve by
 * id in their existing tools and don't need title hydration yet).
 */
async function buildMentionScope(supabase, userId, history, currentMentions, conversation) {
  const userTurns = (history || []).filter((m) => m?.role === "user");

  // Newest-first walk, first-seen-wins dedup. Resulting arrays are
  // recency-ordered: index 0 = most recently referenced.
  const collectKind = (kind) => {
    const seen = new Set();
    const ordered = [];
    for (let i = userTurns.length - 1; i >= 0; i--) {
      for (const id of extractMentionIds(userTurns[i]?.metadata?.mentions?.[kind])) {
        if (!seen.has(id)) {
          seen.add(id);
          ordered.push(id);
        }
      }
    }
    return ordered;
  };

  const historyProductIds = collectKind("products");
  const historyAssetIds = collectKind("assets");
  const historyCampaignIds = collectKind("campaigns");

  const currentProductIds = extractMentionIds(currentMentions?.products);
  const currentAssetIds = extractMentionIds(currentMentions?.assets);
  const currentCampaignIds = extractMentionIds(currentMentions?.campaigns);

  // "history" means strictly prior turns. Drop IDs that also appear in
  // current so the two blocks never duplicate the same product.
  const inCurrent = new Set([
    ...currentProductIds, ...currentAssetIds, ...currentCampaignIds,
  ]);
  const stripCurrent = (ids) => ids.filter((id) => !inCurrent.has(id));
  const histProductIds = stripCurrent(historyProductIds);
  const histAssetIds = stripCurrent(historyAssetIds);
  const histCampaignIds = stripCurrent(historyCampaignIds);

  const allProductIds = Array.from(new Set([...currentProductIds, ...histProductIds]));
  const allAssetIds = Array.from(new Set([...currentAssetIds, ...histAssetIds]));
  const [productTitles, assetTitles] = await Promise.all([
    fetchProductTitles(supabase, userId, allProductIds),
    fetchAssetTitles(supabase, userId, allAssetIds),
  ]);

  const hydrateProducts = (ids) =>
    ids.map((id) => ({ id, title: productTitles.get(id) || null }));
  const hydrateAssets = (ids) =>
    ids.map((id) => ({ id, title: assetTitles.get(id) || null }));
  const idOnly = (ids) => ids.map((id) => ({ id, title: null }));

  // Active product = the locked focus for this conversation. Two layers:
  //   - stored:    conversation.metadata.active_product_id (persists across turns)
  //   - effective: current-turn single @-mention overrides stored (user
  //                explicitly switched), else stored carries forward.
  // Multi-product current turn does NOT auto-switch — user could be comparing,
  // let the LLM ask via the [AMBIGUITY] block.
  const storedActiveProductId = conversation?.metadata?.active_product_id || null;
  const turnActiveProductId =
    currentProductIds.length === 1 ? currentProductIds[0] : null;
  const effectiveActiveProductId = turnActiveProductId || storedActiveProductId;

  const scope = {
    current: {
      products: hydrateProducts(currentProductIds),
      assets: hydrateAssets(currentAssetIds),
      campaigns: idOnly(currentCampaignIds),
    },
    history: {
      products: hydrateProducts(histProductIds),
      assets: hydrateAssets(histAssetIds),
      campaigns: idOnly(histCampaignIds),
    },
    activeProductId: effectiveActiveProductId,
    storedActiveProductId,
    flags: {
      hasUsedProductMentions:
        currentProductIds.length > 0 || histProductIds.length > 0,
      hasUsedAssetMentions:
        currentAssetIds.length > 0 || histAssetIds.length > 0,
    },
  };

  console.info("[blot:diag] mention_scope built", {
    current_products: scope.current.products.length,
    history_products: scope.history.products.length,
    active_product_id: scope.activeProductId,
    stored_active_product_id: scope.storedActiveProductId,
    active_changed_this_turn: scope.activeProductId !== scope.storedActiveProductId,
    has_used_product_mentions: scope.flags.hasUsedProductMentions,
    has_used_asset_mentions: scope.flags.hasUsedAssetMentions,
  });

  return scope;
}

/**
 * One conversational line that rides with a freshly proposed plan:
 *   1. Names the NON-BLOCKING defaults Blot applied (audience → cold
 *      prospecting, geo → US) so the user knows they're defaults and editable
 *      in the plan — the soft-field "nudge", surfaced once, no button.
 *   2. Asks about creatives (the assets-last ask): acknowledges a shared image
 *      if one exists, otherwise points to upload / Canva / Blot-generates.
 * Deterministic so it's consistent and never an LLM afterthought. Returns ""
 * when there's nothing to say.
 */
export function buildPlanProposalNudge(draft) {
  const ui = draft?.user_inputs || {};
  const parts = [];

  const defaulted = [];
  if (!ui.customer_list_choice) defaulted.push("cold prospecting for the audience");
  if (!ui.geo_intent) defaulted.push("US-wide targeting");
  if (defaulted.length) {
    const joined =
      defaulted.length === 1
        ? defaulted[0]
        : `${defaulted.slice(0, -1).join(", ")} and ${defaulted[defaulted.length - 1]}`;
    parts.push(`I went with ${joined} — both are easy to change in the plan.`);
  }

  const hasAssets = Array.isArray(ui.asset_ids) && ui.asset_ids.length > 0;
  parts.push(
    hasAssets
      ? "I'll use the image you shared to build the ads."
      : "Got creatives ready? You can upload them, import from Canva, or share an image and I'll help generate ad variations."
  );

  return parts.length ? `\n\n${parts.join(" ")}` : "";
}

/**
 * Compute the state slice the tool registry and prompt builder need.
 * Pure function — pulls everything from the route handler's assembled context.
 */
export function computeBlotState({ conversation, hasCampaignContext, phase, intent }) {
  const workingDraft = conversation?.metadata?.working_draft || null;
  // A plan already exists in this conversation when intake is in progress
  // (working_draft) OR a plan has already been generated (active_plan_id
  // persisted on metadata, after which working_draft is cleared to null).
  // This is the reliable signal — independent of whether the plan panel is
  // forwarding plan_data this turn — that drives the [NEW CAMPAIGN GUARD]
  // block + suggest_new_campaign tool so Blot points new-campaign pivots to a
  // fresh chat instead of starting a second intake in the same thread.
  const hasGeneratedPlan = !!conversation?.metadata?.active_plan_id;
  return {
    hasWorkingDraft: !!workingDraft,
    hasGeneratedPlan,
    hasPlanInConversation: !!workingDraft || hasGeneratedPlan,
    hasCampaignContext: !!hasCampaignContext,
    workingDraft,
    phase: phase || (workingDraft ? "gather" : null),
    intent: intent || (workingDraft ? "plan_action" : null),
  };
}

/**
 * Main entry point. Mirrors runStrategist's signature so route.js can fork.
 *
 * @param {Object} args
 * @param {ReadableStreamDefaultController} args.controller
 * @param {TextEncoder} args.encoder
 * @param {Object} args.userMessage — persisted chat_messages row
 * @param {string} args.userMessageContent — raw user message text
 * @param {Array}  [args.history]
 * @param {Object} [args.brandKit]
 * @param {Object} [args.businessProfile]
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.conversationId
 * @param {Object} args.conversation
 * @param {string} [args.userEmail]
 * @param {string} [args.mode] — "analyze" | "converse"
 * @param {string} [args.campaignContext] — pre-assembled campaign context string
 * @param {string} [args.businessContext] — pre-assembled brand context string
 * @param {string} [args.knowledgeBlocks] — concatenated knowledge blocks + web search
 * @param {string} [args.panel]
 * @param {string} [args.panelExtras]
 * @param {Object} [args.pageSwitch] — { prevLabel, nextLabel }
 * @param {boolean} [args.hasCampaignContext]
 * @param {string} [args.metaAccessToken]
 * @param {string} [args.pixelId]
 * @param {string} [args.adAccountId]
 * @param {Object} [args.activePlan]
 * @param {string} [args.activePlanId]
 * @param {Object} [args.pageContextSnapshot]
 * @param {boolean} [args.needsExtendedThinking]
 * @param {string} [args.model]
 */
export async function runBlot(args) {
  const {
    controller,
    encoder,
    userMessage,
    userMessageContent,
    history = [],
    brandKit = null,
    businessProfile = null,
    supabase,
    userId,
    conversationId,
    conversation,
    mode = "converse",
    campaignContext = "",
    businessContext = "",
    knowledgeBlocks = "",
    panel = null,
    panelExtras = "",
    pageSwitch = null,
    hasCampaignContext = false,
    metaAccessToken = null,
    pixelId = null,
    adAccountId = null,
    // Ad account the user picked in the in-chat account picker this turn.
    // Scopes list_campaigns to that account; null falls back to the resolved
    // default (first connected account).
    selectedAdAccountId = null,
    activePlan = null,
    activePlanId = null,
    pageContextSnapshot = null,
    needsExtendedThinking = false,
    model = null,
    mentions = null,
    // Dropped-image URLs for this turn + their @product labels. Surfaced to the
    // LLM as a text annotation so it can pass them to image tools (edit_image,
    // remove_background) and vision. Without this the model can't see uploads.
    imageUrls = [],
    productImages = [],
    // User-selected reel video model id ("seedance" | "kling3" | "veo3"), chosen
    // in the composer. Flows into the generate_reel tool via ctx; the LLM never
    // picks the model. Null → service default (seedance).
    videoModel = null,
    // User-selected image-gen model id ("nanobanana" | "seedream4" | "fluxkontext").
    // Flows into the image tools via ctx; LLM never picks. Null → default (nanobanana).
    imageModel = null,
    // Creative-phase context — passed in pre-assembled by the route handler
    // when a campaign-pinned conversation has an approved plan that hasn't
    // been pushed yet. Drives the [CREATIVE PHASE] system prompt block.
    creativePhase = null,
    // Simplified Chat path (SIMPLE_CHAT_ENABLED). When true, swap the phase-
    // gated prompt + 62-tool registry for ONE voice prompt + ~15 curated tools
    // and let the LLM drive. Everything else (SSE translation, persistence,
    // metadata) is shared. One-line revert: flip the env flag off.
    simpleMode = false,
  } = args;

  const safeEnqueue = (data) => {
    try {
      controller.enqueue(typeof data === "string" ? encoder.encode(data) : data);
      return true;
    } catch (_) {
      return false;
    }
  };
  const emitSSE = (event) => {
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    } catch (_) {}
  };

  // Echo the persisted user message so the client can swap its optimistic
  // bubble for the real row (carries the real id used as the React key).
  emitSSE({ type: "user_message", message: userMessage });
  // Cycling phrase under the mascot during cold-start (~10-15s on first turn).
  emitSSE({ type: "thinking", step: pickThinkingPhrase(mode) });

  const state = computeBlotState({
    conversation,
    hasCampaignContext,
  });

  // Build the conversation-wide mention scope: current-turn @-mentions,
  // history @-mentions from prior user turns, and the persisted active
  // focus. Replaces the prior current-turn-only hydration so the LLM has
  // a UUID source for every product the user has referenced in this
  // conversation, not just the ones they re-@-mentioned this turn.
  //
  // Tools read activeProductId + history off ctx.mentionScope for the
  // disambiguation rule. Prompt block reads the same to render
  // [ACTIVE PRODUCT] / [IN SCOPE] / [AMBIGUITY] in the next pass.
  const mentionScope = await buildMentionScope(supabase, userId, history, mentions, conversation);
  const hydratedMentions = mentionScope.current;
  const mentionHistory = mentionScope.flags;

  // Compute "is an intake card already pending" so request_intake_card can
  // reject duplicate requests AND so the prompt builder can surface the
  // pending-card block to the LLM. Walk history latest → oldest:
  //   - assistant message with intake_card_request → that's the pending card
  //   - user message with metadata.path === "intake-submit" → most recent
  //     intake activity was a submit, so no card is pending
  const latestPendingIntakeCardType = (() => {
    if (!Array.isArray(history)) return null;
    for (let i = history.length - 1; i >= 0; i--) {
      const m = history[i];
      if (m?.role === "user" && m?.metadata?.path === "intake-submit") return null;
      if (m?.role === "assistant") {
        const ct = m?.metadata?.intake_card_request?.card_type;
        if (ct) return ct;
      }
    }
    return null;
  })();

  // Pre-compute strategist context + budgetRec when the user is mid-plan.
  // Gives the LLM the same [NEXT TOPIC] block intakeConversation gets — so
  // when the LLM lands at an intake card via request_intake_card, the prose
  // it writes matches the structured-math mandate from runIntakeTurn (no
  // more "sometimes prose, sometimes math" drift between entry paths).
  //
  // Gated on working_draft having a product picked. Skips the load cost on
  // converse turns, analyst turns, and the cold "no plan yet" case.
  //
  // SKIPPED entirely in the creative phase — the [NEXT TOPIC] block is for
  // intake-card prefill, which doesn't apply once the plan is approved. The
  // creative phase has its own context block ([CREATIVE PHASE] via
  // loadCreativePhaseContext) and doesn't need this preload.
  let intakeContextSnapshot = null;
  let intakeBudgetRec = null;
  let intakeNextField = null;
  const productIdChoice = state.workingDraft?.user_inputs?.product_id_choice;
  // Simplified path never uses the strategist preload — there's no working_draft,
  // no [NEXT TOPIC] block, no intake-card prefill. The LLM gathers context itself
  // via tools. Guard so a stray working_draft from a prior pipeline turn doesn't
  // drag the deterministic cascade back in.
  if (productIdChoice && !creativePhase && !simpleMode) {
    try {
      const ctxResult = await loadStrategistContext({
        supabase,
        userId,
        conversationId,
        conversation,
        brandKit,
        businessProfile,
        mode: "plan",
        objective: "SALES",
        // Hint mode: fetches the chosen product + a couple alternatives
        // rather than the full catalog (~17 products + 17 signed URLs).
        // On a 17-product catalog this trims ~500-1500ms off every chat
        // turn during intake.
        chosenProductIdHint: productIdChoice,
      });
      intakeContextSnapshot = ctxResult?.context_snapshot || null;
      intakeNextField = nextIntakeCard(state.workingDraft, intakeContextSnapshot);

      // Compute budget_recommendation any turn product economics are
      // complete — not just when budget_intent is the LITERAL next gap.
      // The LLM can emit a budget_schedule card outside that step (user
      // circling back to edit budget, surfacing for visibility, etc.), and
      // runBlot doesn't persist working_draft at end of turn (see lines
      // ~745-791), so a prior turn's recommendation is lost across the
      // boundary. Without this, the card's prefill.recommendation ships
      // null and the "Use Blot's recommendation" button silently disappears
      // even though chat narrates a number. Mirrors syntheticTrigger's
      // unconditional compute. Cache hits on subsequent turns keep the
      // cascade roundtrip cheap.
      const economicsReady = intakeContextSnapshot
        && !productEconomicsIncomplete(state.workingDraft, intakeContextSnapshot);
      if (economicsReady) {
        intakeBudgetRec = await computeBudgetRecommendation({
          workingDraft: state.workingDraft,
          contextSnapshot: intakeContextSnapshot,
          cache: conversation?.metadata?.strategist_cache || {},
          cacheUpdates: {},
          supabase,
          userId,
        }).catch((err) => {
          console.warn("[runBlot] budgetRec compute failed:", err?.message);
          return null;
        });
        // Persist recommendation + derived strategy onto workingDraft so the
        // budget_schedule card prefill (enrichIntakeCardRequest →
        // decisions.budget_strategy) sees the recommended_daily_cents /
        // recommended_duration_days the LLM is about to cite in chat. Without
        // this, the card opens without a "Use Blot's recommendation" button
        // even though the recommendation exists in this turn's context.
        // Mirrors the syntheticTrigger path.
        if (intakeBudgetRec) {
          const budgetStrategy = computeBudgetStrategy({
            workingDraft: state.workingDraft,
            contextSnapshot: intakeContextSnapshot,
            budgetRecommendation: intakeBudgetRec,
            extracted: state.workingDraft?.user_inputs?.budget_extraction || null,
          });
          state.workingDraft = {
            ...state.workingDraft,
            blot_decisions: {
              ...(state.workingDraft.blot_decisions || {}),
              budget_recommendation: intakeBudgetRec,
              ...(budgetStrategy && { budget_strategy: budgetStrategy }),
            },
          };
        }
      }
    } catch (err) {
      console.warn("[runBlot] strategist context preload failed:", err?.message);
      // Non-fatal — buildBlotPrompt skips the [NEXT TOPIC] block when
      // contextSnapshot is null, same as a fresh-plan turn.
    }
  }

  // Three prompt surfaces: the simple CREATIVE phase (building the ads), the
  // simple PLANNING path, and the legacy full pipeline. The creative branch
  // only fires when the simple flag is on AND the turn is in the creative phase.
  const simpleCreative = simpleMode && !!creativePhase;
  const systemPrompt = simpleCreative
    ? buildSimpleCreativePrompt({ creativePhase, businessContext })
    : simpleMode
    ? buildSimplePrompt({
        businessContext,
        campaignContext,
        mentions: hydratedMentions,
        hasCampaignContext,
      })
    : buildBlotPrompt({
        workingDraft: state.workingDraft,
        campaignContext,
        panel,
        panelExtras,
        pageSwitch,
        notificationCtx: conversation?.metadata?.notification_context || null,
        businessContext,
        knowledgeBlocks,
        mentions: hydratedMentions,
        mentionScope,
        mentionHistory,
        latestPendingIntakeCardType,
        intakeContextSnapshot,
        intakeBudgetRec,
        intakeNextField,
        creativePhase,
        // A plan exists in this conversation (intake in progress, generated
        // plan on metadata, or panel-forwarded plan_data) — unlocks the
        // [NEW CAMPAIGN GUARD] block + suggest_new_campaign tool so Blot points
        // pivots to a fresh chat instead of mixing campaigns.
        hasPlanInConversation: state.hasPlanInConversation || !!activePlan,
      });

  const ctx = {
    supabase,
    userId,
    conversationId,
    // Full conversation row — the simplified path's propose tool needs it to
    // load strategist context + read the budget cache when it assembles the plan.
    conversation,
    brandKit,
    businessProfile,
    emitSSE,
    plan: activePlan,
    planId: activePlanId,
    mode: state.hasWorkingDraft ? "plan" : mode,
    metaAccessToken,
    pixelId,
    adAccountId,
    selectedAdAccountId,
    hasCampaignContext,
    userMessage: userMessageContent,
    mentionScope,
    latestPendingIntakeCardType,
    // User-selected reel model id; read by the generate_reel tool.
    videoModel,
    // User-selected image-gen model id; read by the image tools.
    imageModel,
    // Creative-phase signals — toolRegistry uses these to gate the
    // creative-phase tool surface (propose/revise/confirm/generate/etc.)
    // so it only registers when there's actually a plan in the creative
    // phase. activeAdIndex flows from pageContext via loadCreativePhase
    // and lets per-ad tools (propose_field_revision, regenerate_single_ad)
    // default to the focused ad when the user omits an explicit index.
    creativePhase: !!creativePhase,
    creativePhasePlanId: creativePhase?.planId || null,
    activeAdIndex: typeof creativePhase?.activeAdIndex === "number" ? creativePhase.activeAdIndex : null,
  };

  const tools = simpleCreative
    ? buildSimpleCreativeTools(ctx)
    : simpleMode
    ? buildSimpleTools(ctx)
    : buildBlotTools(ctx, state);
  if (simpleMode) {
    const mentionList = (arr) => ((arr || []).map((m) => m.title || m.id).join(", ") || "none");
    console.info(
      "\n[blot:simple] ━━━━━━━━━━ TURN ━━━━━━━━━━\n"
      + `  user: ${JSON.stringify(userMessageContent)}\n`
      + `  mentions: products=[${mentionList(hydratedMentions?.products)}] assets=[${mentionList(hydratedMentions?.assets)}]\n`
      + `  tools available: ${Object.keys(tools).length}\n`
      + `  (watch [ChatUnified] tool-call/tool-result lines below for what Blot pulled)`,
    );
  }

  // Image Studio: surface URLs the model otherwise can't see — #-mentioned
  // library assets (only id+filename reach the prompt) and the last image Blot
  // generated this conversation — so "upscale #asset" and "make the one you
  // just made warmer" have a real URL to pass to image tools. The asset query
  // only runs when assets are actually #-mentioned this turn.
  const referenceableAnnotation = { assets: [], products: [], latestGeneratedUrl: null };
  const mentionedAssetIds = (mentionScope?.current?.assets || [])
    .map((a) => a.id)
    .filter(Boolean);
  if (mentionedAssetIds.length) {
    const { data: assetRows } = await supabase
      .from("assets")
      .select("id, file_name, source_url")
      .eq("user_id", userId)
      .in("id", mentionedAssetIds);
    referenceableAnnotation.assets = (assetRows || [])
      .filter((r) => r.source_url)
      .map((r) => ({ label: r.file_name, url: r.source_url }));
  }
  // @-mentioned products no longer arrive as attached images (the composer
  // represents them as inline @mention tokens, not thumbnails), so resolve their
  // image_url here and surface it to the image tools. Without this, "edit
  // @Product" / "put @Product in a cabin" would have no URL to act on. These are
  // PRODUCT REFERENCE images — annotateReferenceableImages labels them as such
  // so the model doesn't count the product as a user-supplied creative.
  const mentionedProductIds = (mentionScope?.current?.products || [])
    .map((p) => p.id)
    .filter(Boolean);
  if (mentionedProductIds.length) {
    // Product images live in the assets table (signed storage URLs), not on
    // the products row — resolve them, then label each with its product title.
    const { data: productRows } = await supabase
      .from("products")
      .select("id, title")
      .eq("user_id", userId)
      .in("id", mentionedProductIds);
    const imageByProductId = await resolveProductImages(supabase, userId, mentionedProductIds);
    referenceableAnnotation.products = (productRows || [])
      .map((r) => ({ label: r.title, url: imageByProductId[r.id] || null }))
      .filter((p) => p.url);
  }
  referenceableAnnotation.latestGeneratedUrl = findLatestGeneratedImageUrl(history);

  let fullContent = "";
  let tokens = { prompt: 0, completion: 0, total: 0 };
  let pendingAction = null;
  let promptForChoice = null;
  let budgetClarification = null;
  let toolError = null;
  let planDocument = null;
  let analystCampaignId = null;
  let reportCard = null;
  let suggestNewChat = null;
  let recommendations = null;
  let planIntentDetected = null;
  let intakeCardRequest = null;
  let researchResults = null;
  let generatedImages = null;
  let generatedVideos = null;
  let hadThinking = false;

  // Auto chat model: when the composer sends "auto", route deterministically off
  // this turn's mode + thinking signals (Sonnet for planning/analysis/thinking,
  // Gemini Flash for light converse). Manual picks pass straight through.
  const effectiveMode = state.hasWorkingDraft ? "plan" : mode;
  const resolvedModel = model === "auto"
    ? resolveChatModel({ mode: effectiveMode, needsExtendedThinking })
    : model;

  try {
    const stream = chatStreamUnified({
      message: annotateReferenceableImages(
        annotateMessageWithImages(userMessageContent, imageUrls, productImages),
        referenceableAnnotation,
      ),
      history: enrichHistoryWithImages(history),
      systemPrompt,
      tools,
      model: resolvedModel,
      mode: effectiveMode,
      needsExtendedThinking,
    });

    for await (const chunk of stream) {
      // thinking → thinking_done transition: when the next chunk isn't a
      // thinking marker, tell the client to retire the indicator.
      if (hadThinking && !chunk.thinking_delta && !chunk.thinking) {
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_done" })}\n\n`));
        hadThinking = false;
      }

      if (chunk.thinking_delta) {
        hadThinking = true;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "thinking_delta", content: chunk.thinking_delta })}\n\n`,
          ),
        );
      } else if (chunk.thinking) {
        hadThinking = true;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "thinking", step: chunk.thinking })}\n\n`,
          ),
        );
      } else if (chunk.done) {
        fullContent = chunk.content;
        tokens = chunk.tokens || tokens;
        if (chunk.pendingAction) pendingAction = chunk.pendingAction;
        if (chunk.promptForChoice) promptForChoice = chunk.promptForChoice;
        if (chunk.budgetClarification) budgetClarification = chunk.budgetClarification;
        if (chunk.analystCampaignId) analystCampaignId = chunk.analystCampaignId;
        if (chunk.reportCard) reportCard = chunk.reportCard;
        if (chunk.suggestNewChat) suggestNewChat = chunk.suggestNewChat;
      } else if (chunk.promptForChoice) {
        promptForChoice = chunk.promptForChoice;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "prompt_for_choice", data: promptForChoice })}\n\n`,
          ),
        );
      } else if (chunk.planDocument) {
        planDocument = chunk.planDocument;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "plan_document", data: planDocument })}\n\n`,
          ),
        );
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_done" })}\n\n`));
      } else if (chunk.suggestNewChat) {
        suggestNewChat = chunk.suggestNewChat;
      } else if (chunk.tool_error) {
        toolError = chunk.tool_error;
      } else if (chunk.recommendations) {
        recommendations = chunk.recommendations;
        console.info("[blot:diag] runBlot: accumulated recommendations chunk", {
          soft_row_count: chunk.recommendations?.soft?.length || 0,
          row_keys: (chunk.recommendations?.soft || []).map((r) => r.key),
        });
      } else if (chunk.planIntentDetected) {
        planIntentDetected = chunk.planIntentDetected;
        console.info("[blot:diag] runBlot: accumulated plan_intent_detected chunk", {
          has_product_context: !!chunk.planIntentDetected.product_context,
          label: chunk.planIntentDetected.label,
        });
      } else if (chunk.intakeCardRequest) {
        intakeCardRequest = chunk.intakeCardRequest;
        console.info("[blot:diag] runBlot: accumulated intake_card_request chunk", {
          card_type: chunk.intakeCardRequest.card_type,
          product_id: chunk.intakeCardRequest.product_id || null,
        });
      } else if (chunk.researchResults) {
        researchResults = chunk.researchResults;
        console.info("[blot:diag] runBlot: accumulated research_results chunk", {
          search_term: chunk.researchResults.search_term,
          ad_count: chunk.researchResults.ads?.length || 0,
        });
      } else if (chunk.generatedImages) {
        // Image-tool results — concat across tools so multiple image calls in
        // one turn all render. Stamped onto messageMetadata.generated_images below.
        generatedImages = (generatedImages || []).concat(chunk.generatedImages);
        console.info("[blot:diag] runBlot: accumulated generated_images chunk", {
          count: chunk.generatedImages.length,
          total: generatedImages.length,
        });
      } else if (chunk.generatedVideos) {
        // generate_reel results — same accumulation as images, stamped onto
        // messageMetadata.generated_videos below.
        generatedVideos = (generatedVideos || []).concat(chunk.generatedVideos);
        console.info("[blot:diag] runBlot: accumulated generated_videos chunk", {
          count: chunk.generatedVideos.length,
          total: generatedVideos.length,
        });
      } else if (chunk.content) {
        safeEnqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: chunk.content })}\n\n`),
        );
      }
    }
  } catch (streamError) {
    console.error("[runBlot] Stream generator error:", streamError?.message || streamError);
    if (!fullContent.trim()) {
      fullContent = "I'm having trouble processing that right now. Could you try rephrasing your request?";
      safeEnqueue(
        encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: fullContent })}\n\n`),
      );
    }
  }

  // Meter the turn — debit credits for the LLM usage (post-paid, floors at 0).
  if (userId) {
    await debitLLM({ userId, model: resolvedModel, tokens, supabase, metadata: { conversationId } });
  }

  // When AI calls set_budget_clarification but not ask_budget_confirm, inject
  // budget_confirm so the UI surfaces chips — same recovery streamHandler does.
  let budgetAdequacyMessage = null;
  if (budgetClarification && !promptForChoice) {
    const { amountCents, period } = budgetClarification;
    const dailyCents = toDailyBudgetCents(amountCents, period) ?? amountCents;
    const adequacy = getBudgetAdequacySuggestion({
      budgetCents: dailyCents,
      budgetPeriod: "daily",
      objective: "OUTCOME_LEADS",
    });
    if (adequacy.message) {
      budgetAdequacyMessage = adequacy.message;
      const budgetDisplay =
        period === "weekly"
          ? `$${(amountCents / 100).toFixed(0)}/week`
          : period === "monthly"
            ? `$${(amountCents / 100).toFixed(0)}/month`
            : period === "lifetime" || period === "total"
              ? `$${(amountCents / 100).toFixed(0)} total`
              : `$${(amountCents / 100).toFixed(0)}/day`;
      promptForChoice = {
        type: "budget_confirm",
        budget_display: budgetDisplay,
        recommended_display: `$${(adequacy.recommendedCents / 100).toFixed(0)}/day`,
        budget_cents: dailyCents,
        recommended_cents: adequacy.recommendedCents,
      };
    }
  }

  let finalContent = stripXmlFromContent(fullContent);
  // Image tools surface their result as a generated-image card; if the model
  // also echoed that image into its prose as markdown, drop the duplicate so
  // the card is the single render of it. No-op when the turn produced no image.
  finalContent = stripGeneratedImageMarkdown(finalContent, generatedImages);
  if (!finalContent?.trim() && promptForChoice?.type === "budget_confirm") {
    finalContent = budgetAdequacyMessage
      ? `${budgetAdequacyMessage}\n\nWould you like to continue with this budget, or see other options?`
      : `Your budget is below our recommended range. We recommend **${promptForChoice.recommended_display || "$100/day"}** for reliable results.\n\nWould you like to continue with this budget, or see other options?`;
  }

  // ── Conversational proposal continuation ──────────────────────────────
  // When this turn closed the LAST hard gap (e.g. the LLM called set_budget
  // after the user agreed to a number in chat), articulate + fused-emit the
  // plan right here — the same deterministic pipeline the card-submit synthetic
  // trigger uses, just triggered by the conversational confirm instead of a
  // card click. Gated on a loaded context snapshot (only present once a product
  // is picked) and on no plan having been produced by a tool this turn.
  //
  // Soft gaps (geo/audience/pixel/brand) are NON-BLOCKING nudges, so we stamp
  // the review acks to skip the recommendations_review gate — derivePhase then
  // reaches plan_review and fusedEmit fires. The nudges still surface separately.
  if (!planDocument && state.workingDraft && intakeContextSnapshot) {
    try {
      const { data: freshConv } = await supabase
        .from("conversations")
        .select("metadata")
        .eq("id", conversationId)
        .single();
      const freshMeta = freshConv?.metadata || conversation.metadata || {};
      let draft = freshMeta.working_draft || state.workingDraft;
      const gaps = classifyGaps(draft, intakeContextSnapshot);
      if (gaps.hard.length === 0 && !draft?.blot_decisions?.proposed_plan) {
        emitSSE({ type: "thinking", step: "Putting your plan together..." });
        draft = {
          ...draft,
          blot_decisions: {
            ...(draft.blot_decisions || {}),
            ...(intakeBudgetRec && { budget_recommendation: intakeBudgetRec }),
          },
          user_inputs: {
            ...(draft.user_inputs || {}),
            // Soft gaps don't gate: confirming the last hard gap in chat IS the
            // acknowledgement, same as the card submit stamping these.
            warnings_acknowledged_at:
              draft.user_inputs?.warnings_acknowledged_at || new Date().toISOString(),
            recommendations_acknowledged_at:
              draft.user_inputs?.recommendations_acknowledged_at || new Date().toISOString(),
          },
        };
        const articulated = await articulateProposedPlan({
          workingDraft: draft,
          contextSnapshot: intakeContextSnapshot,
          budgetRec: intakeBudgetRec,
        });
        if (articulated.ok) {
          draft = articulated.workingDraft;
          const fused = await fusedEmitPlanDocument({
            supabase, userId, conversationId,
            brandKit, businessProfile,
            workingDraft: draft,
            contextSnapshot: intakeContextSnapshot,
          });
          if (fused.planDocument) {
            planDocument = fused.planDocument;
            // Stamp proposed_at + persist proposed_plan so the next turn reads
            // emit phase (no re-propose). The end-of-turn conv update re-reads
            // fresh metadata, so this write isn't clobbered.
            draft = {
              ...draft,
              user_inputs: { ...(draft.user_inputs || {}), proposed_at: new Date().toISOString() },
              updated_at: new Date().toISOString(),
            };
            await supabase
              .from("conversations")
              .update({ metadata: { ...freshMeta, working_draft: draft } })
              .eq("id", conversationId);
            emitSSE({ type: "plan_document", data: planDocument });
            safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_done" })}\n\n`));
            // Soft-default nudge + assets ask — one conversational line that
            // rides with the plan (audience/geo defaults editable in the plan;
            // creatives are the next thing we need). Streamed + persisted.
            const nudge = buildPlanProposalNudge(draft);
            if (nudge) {
              safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: nudge })}\n\n`));
              finalContent = `${finalContent}${nudge}`;
            }
          } else {
            console.warn("[runBlot] conversational fused-emit failed:", fused.error);
          }
        }
      }
    } catch (err) {
      console.warn("[runBlot] conversational proposal continuation failed:", err?.message);
    }
  }

  const planAlertsText = planDocument ? buildPlanAlertsText(planDocument.plan_data) : "";
  const planStructureText = planDocument ? buildPlanStructureText(planDocument.plan_data) : "";

  // Enrich the bare intake_card_request with prefill data so the card UI
  // (StrategistIntakeCustomerList, StrategistBudgetScheduleCard, etc.)
  // opens with the user's existing values populated. Without enrichment,
  // the tool returns only { card_type, product_id, reason } and the card
  // renders empty even when working_draft has values. Synthesize a partial
  // contextSnapshot from businessProfile.products so the product-prefill
  // path can resolve the chosen product row.
  let enrichedIntakeCardRequest = intakeCardRequest;
  if (intakeCardRequest) {
    const partialContextSnapshot = {
      business: { products: businessProfile?.products || [] },
      meta: {}, // audiences/pixels not loaded in runBlot path — card fetches client-side
    };
    enrichedIntakeCardRequest = enrichIntakeCardRequest(
      intakeCardRequest,
      partialContextSnapshot,
      state.workingDraft,
    );
  }

  // Suppress a tool error when the same turn still produced a usable primary
  // artifact. The LLM self-recovers within a turn (e.g. edit_image 422s then
  // generate_ad succeeds; or consult_product_catalog is called with a wrong id,
  // errors, then resolves by name and proposes the plan). Surfacing the earlier
  // failure as an error card next to the result the user actually got reads as
  // "broken" when the turn succeeded. Logged, not silent, so a swallowed failure
  // is still traceable.
  const hasGeneratedImages = !!(generatedImages && generatedImages.length);
  const turnProducedArtifact = hasGeneratedImages || !!planDocument || !!reportCard;
  const effectiveToolError = toolError && turnProducedArtifact ? null : toolError;
  if (toolError && !effectiveToolError) {
    console.info("[blot:diag] runBlot: tool_error suppressed — turn produced a usable artifact", {
      failed_tool: toolError.toolName,
      produced: hasGeneratedImages ? "images" : planDocument ? "plan" : "report",
    });
  }

  const messageMetadata = {
    ...(mode && mode !== "converse" && { mode }),
    ...(pendingAction && { pending_action: { id: randomUUID(), ...pendingAction } }),
    ...(promptForChoice && { prompt_for_choice: promptForChoice }),
    ...(effectiveToolError && { tool_error: effectiveToolError }),
    ...(planDocument && {
      plan_id: planDocument.plan_id,
      plan_data: planDocument.plan_data,
      campaign_entity_id: planDocument.campaign_entity_id,
      campaign_name: planDocument.campaign_name,
      plan_alerts_text: planAlertsText,
      plan_structure_text: planStructureText,
    }),
    // Suppress the generic "See Campaign" card when a report card is present —
    // the report link supersedes it (analystCampaignId is still set above to
    // pin the conversation to the campaign).
    ...(analystCampaignId && !reportCard && { see_campaign: { campaign_id: analystCampaignId } }),
    ...(reportCard && {
      report: {
        campaign_entity_id: reportCard.campaign_entity_id,
        campaign_id: reportCard.campaign_id,
        headline: reportCard.headline,
      },
    }),
    ...(suggestNewChat && {
      suggest_new_chat: true,
      detected_product: suggestNewChat.detected_product,
    }),
    ...(pageContextSnapshot && { page_context: pageContextSnapshot }),
    ...(recommendations && { recommendations }),
    ...(planIntentDetected && { plan_intent_detected: planIntentDetected }),
    ...(enrichedIntakeCardRequest && { intake_card_request: enrichedIntakeCardRequest }),
    ...(researchResults && { research_results: researchResults }),
    ...(generatedImages && generatedImages.length && { generated_images: generatedImages }),
    ...(generatedVideos && generatedVideos.length && { generated_videos: generatedVideos }),
    blot_unified: true,
  };
  console.info("[blot:diag] runBlot: messageMetadata assembled", {
    has_recommendations: !!recommendations,
    recommendations_row_count: recommendations?.soft?.length || 0,
    has_plan_intent_detected: !!planIntentDetected,
    has_intake_card_request: !!enrichedIntakeCardRequest,
    intake_card_type: enrichedIntakeCardRequest?.card_type || null,
    has_plan_document: !!planDocument,
    has_pending_action: !!pendingAction,
    has_prompt_for_choice: !!promptForChoice,
    has_tool_error: !!effectiveToolError,
  });
  const hasMetadata = Object.keys(messageMetadata).length > 0;

  if (simpleMode) {
    const emitted = [];
    if (planDocument) emitted.push(`plan(${planDocument.plan_id})`);
    if (generatedImages?.length) emitted.push(`images(${generatedImages.length})`);
    if (generatedVideos?.length) emitted.push(`videos(${generatedVideos.length})`);
    if (researchResults) emitted.push(`research(${researchResults.ads?.length || 0} ads)`);
    if (promptForChoice) emitted.push(`choice(${promptForChoice.type})`);
    if (pendingAction) emitted.push(`approval(${pendingAction.action})`);
    if (recommendations) emitted.push(`recs(${recommendations.soft?.length || 0})`);
    if (enrichedIntakeCardRequest) emitted.push(`intake_card(${enrichedIntakeCardRequest.card_type})`);
    if (effectiveToolError) emitted.push(`tool_error(${effectiveToolError.toolName})`);
    console.info(
      "\n[blot:simple] ━━━━━━━━━━ RESPONSE ━━━━━━━━━━\n"
      + `  model: ${resolvedModel}\n`
      + `  blot said: ${JSON.stringify(finalContent)}\n`
      + `  emitted: ${emitted.length ? emitted.join(", ") : "text only"}\n`
      + `  tokens: ${tokens.prompt} in / ${tokens.completion} out\n`
      + "[blot:simple] ━━━━━━━━━━━━━━━━━━━━━━━━━━━",
    );
  }

  // Send done + close stream immediately. DB persist runs in background.
  const optimisticMessage = {
    id: `temp-${randomUUID()}`,
    conversation_id: conversationId,
    role: "assistant",
    content: finalContent,
    created_at: new Date().toISOString(),
    ...(hasMetadata && { metadata: messageMetadata }),
  };
  try {
    safeEnqueue(
      encoder.encode(
        `data: ${JSON.stringify({ type: "done", message: optimisticMessage, tokens })}\n\n`,
      ),
    );
    controller.close();
  } catch (_) {
    // Already closed (client disconnected).
  }

  supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: finalContent,
      ...(hasMetadata && { metadata: messageMetadata }),
    })
    .select()
    .single()
    .then(({ error: aiMsgError }) => {
      if (aiMsgError) console.error("[runBlot] Failed to save assistant message:", aiMsgError);
    });

  // Active product anchor: when this turn's effective active differs from
  // what's stored, persist it. Source of the change is the current-turn
  // single @-mention rule in buildMentionScope (turnActiveProductId).
  const activeProductChanged =
    mentionScope?.activeProductId
    && mentionScope.activeProductId !== mentionScope.storedActiveProductId;

  const needsMetaUpdate =
    budgetClarification
    || (promptForChoice?.type === "product_selection" && promptForChoice?.image_urls?.length > 0)
    || promptForChoice?.type === "budget_confirm"
    || planDocument?.plan_id
    || analystCampaignId
    || activeProductChanged;

  const convUpdates = {
    updated_at: new Date().toISOString(),
  };

  if (needsMetaUpdate) {
    // Re-read fresh metadata so we don't overwrite intake_state or other
    // fields written by tools mid-stream.
    const { data: freshConv } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversationId)
      .single();
    let nextMeta = { ...(freshConv?.metadata || conversation.metadata || {}) };

    if (budgetClarification) {
      const { amountCents, period } = budgetClarification;
      const dailyCents = toDailyBudgetCents(amountCents, period);
      const storagePeriod = ["weekly", "monthly"].includes(period) ? "daily" : period;
      nextMeta.business_profile = {
        ...(nextMeta.business_profile || {}),
        budgetCents: dailyCents ?? amountCents,
        budgetPeriod: storagePeriod,
      };
    }
    if (promptForChoice?.type === "product_selection" && promptForChoice?.image_urls?.length > 0) {
      nextMeta.pending_product_selection = { image_urls: promptForChoice.image_urls };
    }
    if (promptForChoice?.type === "budget_confirm" && promptForChoice?.budget_cents != null) {
      nextMeta.pending_budget_confirm = {
        budgetCents: promptForChoice.budget_cents,
        recommendedCents: promptForChoice.recommended_cents ?? 10000,
      };
    }
    if (planDocument?.plan_id) {
      nextMeta.active_plan_id = planDocument.plan_id;
    }
    if (analystCampaignId) {
      nextMeta.campaign_id = analystCampaignId;
    }
    if (activeProductChanged) {
      nextMeta.active_product_id = mentionScope.activeProductId;
    }
    convUpdates.metadata = nextMeta;
  }

  supabase.from("conversations").update(convUpdates).eq("id", conversationId).then(() => {});
}
