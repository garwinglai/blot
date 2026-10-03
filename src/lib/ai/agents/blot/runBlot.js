/**
 * Unified Blot agent runner — the single LLM entry point for chat turns.
 *
 * One free-thinking LLM loop: ONE voice prompt + a curated tool set, no phase
 * machine. The LLM drives the conversation; tools ground numbers and keep
 * mutations behind approval. EVERY chat turn routes here. A campaign-pinned
 * conversation (conversation.metadata.campaign_id set) runs in analyze mode with
 * the strict-analyst discipline block + breakdown-rich campaign context.
 *
 * Per turn:
 *   1. computeBlotState — derive hasWorkingDraft / mode.
 *   2. buildSimplePrompt / buildSimpleCreativePrompt — voice + context blocks.
 *   3. buildSimpleTools / buildSimpleCreativeTools — curated tool set.
 *   4. chatStreamUnified — generator that yields SSE-shaped events.
 *   5. Translate yields to SSE, mirror streamHandler's persistence + metadata.
 */

import { creativeV2On } from "@/lib/ads/creative/v2/flag";
import { randomUUID } from "crypto";
import { logEvent } from "@/lib/utils/eventLog";
import { debitLLM } from "@/lib/billing/credits";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { buildSimplePromptParts } from "./simple/buildSimplePrompt";
import { resolveMarket } from "@/lib/ads/business/marketProfile";
import { renderPlanStructure } from "@/lib/ads/plan/renderPlanStructure";
import { renderPlanPromise } from "@/lib/ads/plan/renderPlanPromise";
import { collectPriorResearch } from "@/lib/ads/research/priorResearch";
import { readApprovedScenes } from "@/lib/ads/creative/approvedScenes";
import { readFormatCoverage } from "@/lib/ads/creative/formatCoverage";
import { resolveShotMenu } from "@/lib/ads/creative/shotMenu";
import { resolvePeopleSource, canDepictPerson } from "@/lib/ads/creative/resolvePeopleSource";
import { resolveProofInventory, hasUsableProof } from "@/lib/ads/creative/proofInventory";
import { readChatDrafts } from "@/lib/ads/creative/chatPromptDrafts";
import { primeSpeed } from "@/services/analysis/pageSpeedCache";
import { readVideoJobs } from "@/lib/ads/creative/videoJobs";
import { fetchPriorKnowledgeForProduct } from "@/services/analysis/fetchPriorKnowledge";
import { resolveGatherImageVision } from "./simple/resolveGatherImageVision";
import { buildSimpleTools } from "./simple/buildSimpleTools";
import { extractMentionIds, resolveTurnProductAnchor } from "./activeProductAnchor";
import { buildSimpleCreativePrompt } from "./simple/buildSimpleCreativePrompt";
import { isButtonRedraw, isButtonBuild } from "./creativePhase/tools/buttonRequests";
import { buildSimpleCreativeTools } from "./simple/buildSimpleCreativeTools";
import { chatStreamUnified } from "@/lib/ai/shared/chatRuntime/chatStreamUnified";
import { createStrategyWriteProgress } from "@/lib/ads/campaignFlow/strategy/strategyWriteProgress";
import {
  shouldSurfaceToolError,
  applyStreamFailureCorrection,
} from "@/lib/ai/shared/chatRuntime/streamFailure";
import { resolveChatModel } from "@/lib/ai/core/resolveChatModel";
import { MODELS, QUALITY } from "@/lib/ai/core/modelRegistry";
import { resolveEffortTier, EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { withCurrentUserMessage } from "./simple/ownerQuote";
import {
  PHASES, hasCampaignIntent, resolveCampaignPhase, phaseSettings, inCampaignFlow,
} from "@/lib/ads/campaignFlow/phase";
import { advanceCampaignFlow } from "@/lib/ads/campaignFlow/advanceCampaignFlow";
import { currentStrategy } from "@/lib/ads/campaignFlow/strategy/strategyRecord";
import { readCampaignRecords, mergeCampaignRecords, noCampaignRecordsYet } from "@/lib/ads/campaignFlow/campaignRecords";
import { renderCampaignTail } from "@/lib/ads/campaignFlow/prompt/renderCampaignTail";
import { composeStepDocument, stepSnapshot } from "@/lib/ads/campaignFlow/prompt/composeStepDocument";
import { renderMatchupBlock } from "@/lib/ads/campaignFlow/prompt/renderMatchupBlock";
import { renderAdCountDocument } from "@/lib/ads/campaignFlow/prompt/renderAdCountDocument";
import { creativePlan } from "@/lib/ads/campaignFlow/ownAds/creativePlan";
import { persistReconcileAsked } from "@/lib/ads/campaignFlow/ownAds/ownAdsRecord";
import { withStepWayOut } from "@/lib/ads/campaignFlow/prompt/stepWayOut";
import { renderTradeoffs } from "@/lib/ads/campaignFlow/prompt/renderTradeoffs";
import { gapPickerCard } from "@/lib/ads/campaignFlow/gapPicker";
import { splitAskedGaps } from "@/lib/ads/campaignFlow/research/gaps";
import { collectReferenceImageUrls } from "@/lib/ai/shared/referenceImages";
import { stripXmlFromContent, stripGeneratedImageMarkdown } from "@/lib/utils/sanitizeContent";
import { createStreamedImageFilter } from "@/lib/utils/streamedImageFilter";
import { createStreamedPunctuationFilter } from "@/lib/utils/streamedPunctuationFilter";
import { toDailyBudgetCents } from "@/lib/ads/business/extractBusinessMetrics";
import { getBudgetAdequacySuggestion } from "@/playbooks/budgetAdequacyPlaybook";
import { resolveProductImages } from "@/lib/ai/shared/productImages";
import { resolveCreativeSeedImages } from "./creativePhase/generation/resolveCreativeSeedImages";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { buildImageManifest, renderImageManifest } from "@/lib/ai/shared/imageManifest";
import { refreshProductBands } from "@/services/benchmarks/refreshProductBands";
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
/** A turn whose message is assembled in code: it ends at once, having called no model. */
async function* assembledTurn() {
  yield { done: true, content: "" };
}

async function fetchProductTitles(supabase, userId, productIds) {
  if (!productIds || productIds.length === 0) return new Map();
  const { data: rows, error } = await supabase
    .from("products")
    .select("id, title")
    .eq("user_id", userId)
    .in("id", productIds);
  if (error) {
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
    return new Map();
  }
  return new Map((rows || []).map((r) => [r.id, r.file_name]));
}

/**
 * Start measuring a product's landing page in the background.
 *
 * Best effort in every direction: no product, no URL, or a failed lookup all mean
 * nothing happens. The cache skips the work when a recent reading already exists,
 * so this costs one indexed row read on the turns where it does nothing.
 */
function primeProductSpeed(supabase, userId, productId) {
  if (!supabase || !userId || !productId) return;
  try {
    supabase
      .from("products")
      .select("product_url")
      .eq("id", productId)
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data }) => primeSpeed(data?.product_url || null))
      .catch(() => {});
  } catch {}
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
  // ⚠️ THE SAME RULE THE BUILD-METHOD FORK USES, FROM ONE PLACE. That fork runs instead of this
  // function and has to anchor the product itself; when the two rules were separate copies, one of
  // them was simply missing. See activeProductAnchor.
  const turnActiveProductId = resolveTurnProductAnchor(currentMentions);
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

  return scope;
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
 * @param {boolean} [args.hasCampaignContext]
 * @param {string} [args.metaAccessToken]
 * @param {string} [args.pixelId]
 * @param {string} [args.adAccountId]
 * @param {Object} [args.activePlan]
 * @param {string} [args.activePlanId]
 * @param {Object} [args.pageContextSnapshot]
 * @param {string} [args.activeCampaignId] — campaign in context this turn (pin or open panel); stamped on the assistant message so the next turn can detect a swap
 * @param {Object} [args.newChatNudge] — { campaign_count, campaign_id, campaign_label }; when set, renders the fresh-chat suggestion card
 * @param {boolean} [args.needsExtendedThinking]
 * @param {string} [args.model]
 */
/**
 * Establish the request-scoped usage meter so EVERY LLM call made while this turn
 * runs — the strategist stack, creative copy/vision, the analyst tool's analyzer —
 * is metered for COGS by the router, without threading `meter` through each deep
 * signature. The chat STREAM itself is metered separately below (debitLLM), and
 * streamTextWithFallback deliberately ignores this store, so there's no double
 * charge. Unauthenticated turns (no userId) run unmetered — same rule as images.
 */
export async function runBlot(args) {
  return runWithUsageMeter(
    args?.userId && args?.supabase
      ? { userId: args.userId, supabase: args.supabase, action: "chat" }
      : null,
    () => runBlotImpl(args),
  );
}

async function runBlotImpl(args) {
  // When this turn began: a drawing tool spends what is left of the 300s (chatRenderBudget).
  const turnStartedAt = Date.now();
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
    hasCampaignContext = false,
    metaAccessToken = null,
    pixelId = null,
    adAccountId = null,
    // The ad account's billing currency, from the chat route. Every Meta figure
    // in this turn is in it.
    adCurrency = "USD",
    adTimezone = null,
    // Ad account the user picked in the in-chat account picker this turn.
    // Scopes list_campaigns to that account; null falls back to the resolved
    // default (first connected account).
    selectedAdAccountId = null,
    activePlan = null,
    activePlanId = null,
    activePlanIsLive = false,
    // The plan row's own status. Distinct from activePlanIsLive, which folds
    // "pushed" into a single flag — the fill tool needs the raw value so a
    // pushed plan stops being writable.
    activePlanStatus = null,
    pageContextSnapshot = null,
    activeCampaignId = null,
    newChatNudge = null,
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
    // The user's IANA timezone (from the browser) so the TODAY anchor renders in their zone,
    // not the server's UTC. null falls back to the server zone.
    timeZone = null,
    // The report recommendation the owner opened ("Ask Blot"). Threaded into ctx so the
    // restore_recommendation tool can un-dismiss THIS exact card on the owner's say-so.
    focusRecommendationId = null,
    // The ledger item the owner opened (a check / question / manual task). Threaded into
    // ctx so record_analysis_outcome resolves THIS exact row when they answer.
    ledgerItemId = null,
    // Client-disconnect signal (request.signal). When it fires — navigate away,
    // refresh, switch chats, Stop — streamText stops the model instead of running
    // to completion. On abort we persist whatever streamed (tagged `stopped`) so
    // the reply isn't lost. null = legacy run-to-completion behavior.
    abortSignal = null,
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

  // Perf timing (dogfood-only, BLOT_DOGFOOD_LOGS=1): runBlot's own pre-stream
  // setup (system prompt, tools, shared-image vision, plan-state block) is silent
  // dead time before the model even starts — measured up to the stream handoff.
  const runBlotStart = Date.now();

  // Echo the persisted user message so the client can swap its optimistic
  // bubble for the real row (carries the real id used as the React key).
  emitSSE({ type: "user_message", message: userMessage });
  // A real label from the first moment: the checklist keeps every label as a row, so a
  // filler phrase here would stay on it for the whole of the context load.
  emitSSE({ type: "thinking", step: "Reading your message..." });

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

  // Two prompt surfaces: the CREATIVE phase (building the ads) and the
  // PLANNING / converse path. The creative branch fires when the turn is in
  // the creative phase (campaign-pinned conversation with an approved plan).
  const simpleCreative = !!creativePhase;
  // The product locked in focus for this conversation, resolved WITH its title so
  // the prompt can render an [ACTIVE PRODUCT] block. This is what carries a product
  // the user @-mentioned a few turns ago into the current turn — without it, the
  // per-turn [MENTIONS] block is empty on later turns and the model invents a
  // product_id (e.g. "mentioning Ellie Pad"). Look the id up in this turn's mentions
  // first, then history (both hydrated with titles), else fall back to id-only.
  const activeProductId = mentionScope?.activeProductId || null;
  const activeProduct = activeProductId
    ? ([...(mentionScope?.current?.products || []), ...(mentionScope?.history?.products || [])]
        .find((p) => p?.id === activeProductId) || { id: activeProductId, title: null })
    : null;
  // ⚠️ THE ONE MOMENT MEASURING A PAGE'S SPEED IS GENUINELY FREE. A cold Lighthouse
  // pass takes 17-35 seconds, which is why load time only ever surfaced in the Analyze
  // report and never in chat or before launch — the two places it is worth most. But
  // the instant a product comes into focus we know its URL and nobody is waiting on a
  // speed number, so measuring it HERE means every later surface reads a stored row
  // instead of stalling. Fire and forget by contract: it must never delay this turn.
  primeProductSpeed(supabase, userId, activeProductId);
  // ── FOUR INDEPENDENT READS, RUN CONCURRENTLY ────────────────────────────────
  //
  // These were four sequential awaits and nothing connects them: none reads
  // another's output, and each is best-effort by contract (a failure costs its own
  // block, never the turn). Serially they stacked a vision call on top of three
  // round trips, all of it in front of the first token. Promise.all makes the wall
  // time the SLOWEST of them rather than the sum.
  //
  // ⚠️ EACH ONE KEEPS ITS OWN CATCH. A single rejection in a Promise.all rejects
  // the whole array, which would turn a missing format-coverage row into a dead
  // chat turn. Every entry resolves to its empty value instead of throwing — same
  // contract each of them had when it stood alone.

  // GATHER-TIME IMAGE VISION. In the pre-plan gather (not the creative phase,
  // which has its own catalog), run a vision pass over the images the user has
  // shared so Blot can SEE them at angle time — telling a finished "money vs
  // disposables" ad from a lifestyle shot, and aligning a drop-in ad's angle to
  // what the image actually argues instead of guessing blind. Best-effort +
  // cached per conversation; [] on any failure (Blot falls back to URL-only).
  const gatherAssetIds = simpleCreative
    ? []
    : [
        ...new Set([
          ...(state.workingDraft?.user_inputs?.asset_ids || []),
          // Durable per-conversation shared assets (persistSharedAssetIds) — survives
          // across turns even when there's no working_draft (the build_campaign flow),
          // so an asset shared on turn 1 is still seen on the "build it" turn.
          ...(conversation?.metadata?.shared_asset_ids || []),
          ...(productImages || []).map((p) => p?.assetId).filter(Boolean),
        ]),
      ];
  const sharedImagesPromise = gatherAssetIds.length
    ? resolveGatherImageVision({
        supabase, userId, conversationId, conversation, assetIds: gatherAssetIds,
      }).catch(() => [])
    : Promise.resolve([]);

  // Prior knowledge for the CONVERSATIONAL planning voice — so the chat reflects
  // this product's own history (the same read-back the plan decision + brief card
  // use) instead of free-forming "no past winners". Best-effort; null → no block.
  // No objective yet at conversation time, so buildPriorKnowledge blends all priors.
  const priorKnowledgePromise = !simpleCreative && activeProductId
    ? fetchPriorKnowledgeForProduct({ adminClient: supabase, userId, productId: activeProductId }).catch(() => null)
    : Promise.resolve(null);

  // The ad boxes on this plan, for the STILL MISSING half of the structure block.
  // An ad missing its image or its headline is a gap the owner has to close
  // before launch, and it lives on the cohort row rather than on plan_data — so
  // without this read Blot can only report what the campaign and ad sets are
  // short of, and answers "what's left?" with half the list.
  //
  // One indexed read by plan_id, best-effort: a failure costs the ad lines, not
  // the turn. Skipped on a live campaign (nothing left to fill in) and in the
  // creative phase, which loads the cohort itself.
  const planCreativesPromise = activePlanId && !activePlanIsLive && !creativePhase
    ? supabase
        .from("creative_cohort_drafts")
        .select("creatives")
        .eq("user_id", userId)
        .eq("plan_id", activePlanId)
        .maybeSingle()
        .then(({ data }) => (Array.isArray(data?.creatives) ? data.creatives : []))
        .catch(() => [])
    : Promise.resolve([]);

  // Which formats this product has already been tested in. Blot is meant to pick
  // format like a strategist ("three statics on that angle, no video yet") and
  // could not, because the format menu carried no memory — so every campaign
  // started blank and defaulted to static. Derived from past plans, so it cannot
  // drift from what was actually built. Best-effort: null omits the block rather
  // than asserting nothing was tested.
  const formatCoveragePromise = !simpleCreative && activeProductId
    ? readFormatCoverage(supabase, userId, activeProductId).catch(() => null)
    : Promise.resolve(null);

  const [sharedImages, priorKnowledge, planCreatives, formatCoverage] = await Promise.all([
    sharedImagesPromise,
    priorKnowledgePromise,
    planCreativesPromise,
    formatCoveragePromise,
  ]);

  // The live plan structure — the authoritative CURRENT setup (ad-set count,
  // targeting, budget, objective) and, on a draft, what it is still short of.
  // Injected at the TAIL of the turn (right before the user's message) so
  // recency beats stale "2 ad sets" claims in the chat history; the system
  // prompt only carries the RULE to trust it (see buildSimplePrompt).
  const planStateBlock = renderPlanStructure(activePlan, {
    isLive: activePlanIsLive,
    creatives: planCreatives,
  });
  /**
   * ...and what that plan PROMISED, which the structure block does not carry and a review turn
   * cannot work without. The goal, what it rests on, break-even, what the test asks and what Blot
   * said to fix all lived in the handoff message and nowhere a later turn reads — so an owner
   * correcting the number the whole plan is priced on got agreement and no arithmetic. Renders
   * nothing for a plan built before commitments existed. See renderPlanPromise.
   */
  const planPromiseBlock = renderPlanPromise(activePlan, {
    isLive: activePlanIsLive,
    currency: adCurrency,
  });

  // Competitor searches this conversation has already paid for, read back off the
  // messages that carry them. A tool result never survives into the next turn's
  // history, so without this Blot re-runs the same Ad Library search mid-build —
  // buying the same page twice and dropping a second "View N competitor ads" card
  // onto a turn where the user never asked for research. Feeds the prompt (so it
  // doesn't need to re-search) and ctx (so a re-search is served from the thread).
  const priorResearch = collectPriorResearch(history);

  // Pictures approved in a conversation from before the build became one shot. Nothing
  // writes these now — generateOneCreative art-directs each ad as it renders — but their
  // presence still says this chat asked for a campaign, which is all this reads them for.
  const adScenes = readApprovedScenes(conversation);

  // ── WHERE THE CAMPAIGN IS ───────────────────────────────────────────────────
  //
  // Read from what is saved on the conversation, then moved by this turn's own work:
  // reading the owner's intake, researching, recording their go. The phase is resolved
  // again after that work, because the model should do the step that is now open, not
  // the one the owner's message just closed.
  const transcript = withCurrentUserMessage(history, userMessageContent);
  const referenceImageUrls = (productImages || []).filter((p) => p?.isReference && p?.url).map((p) => p.url);
  // ⚠️ READ AS ONE THING AND SPREAD, NEVER NAMED RECORD BY RECORD. See campaignRecords.js:
  // hand-threading these is how the angles record went missing from three of its six call
  // sites with nothing failing. Every consumer below takes them by the same names.
  let records = readCampaignRecords(conversation, { productId: activeProductId });
  /**
   * ⚠️ CAPTURED HERE, BEFORE THE FLOW STEP WRITES ANYTHING. The turn an owner asks for a
   * campaign is the turn the product check and the research are saved, so read after
   * `advanceCampaignFlow` this is false on the one turn that needs it. It is what tells the
   * step brief that whatever it writes is the first thing the owner will read about this
   * campaign — see openingBrief.
   */
  const firstFlowTurn = noCampaignRecordsYet(records);
  // Same moment, same reason: whether research existed before this turn's work. When it did not,
  // a gaps step this turn opens has questions the owner has never seen (see gapsBrief).
  const researchBefore = Boolean(records.research);
  const campaignIntent = hasCampaignIntent({
    conversation, activePlanId, hasCampaignContext, ...records, scenes: adScenes,
  });
  const phaseOf = () => (simpleCreative ? null : resolveCampaignPhase({
    hasCampaignContext, activePlanId, activeProductId, campaignIntent, ...records,
  }));

  let flowStep = {};
  /**
   * ⚠️ THE REVIEW STEP IS IN HERE TOO, AND IS NOT PART OF `inCampaignFlow`. That set is what gates
   * the campaign TOOLS and the consult tools that research has already answered; adding review to
   * it would take `consult_budget_assessment` away from the one step that needs it most. So the
   * step runs here by name: the draft exists, and the owner coming back with a number they have
   * worked out or a thing they have fixed is the last piece of work a campaign turn can do.
   */
  const flowPhase = phaseOf();
  if (inCampaignFlow(flowPhase) || flowPhase === PHASES.REVIEW) {
    flowStep = await advanceCampaignFlow({
      supabase, userId, conversationId, conversation, emitSSE, transcript, phase: flowPhase,
      productId: activeProductId, productTitle: activeProduct?.title || null, currency: adCurrency,
      gatherArgs: {
        brandKit, businessProfile, sharedImages, selectedAdAccountId,
        // The library images attached to THIS message: at the own-ads step, attaching them is
        // the answer (advanceOwnAds). References dragged from Research carry no asset id.
        turnAssetIds: (productImages || []).filter((p) => p?.assetId && !p?.isReference).map((p) => p.assetId),
        referenceUrls: collectReferenceImageUrls({ history: transcript, referenceImageUrls }),
        pinnedCampaignId: conversation?.metadata?.campaign_baseline_id || null,
      },
    }).catch((err) => {
      console.error("[runBlot] campaign flow step failed:", err?.message || err);
      return {};
    });
    records = mergeCampaignRecords(records, flowStep);
  }
  const phase = phaseOf();
  const phaseRun = phaseSettings(phase, { ...records, said: userMessageContent });
  /**
   * ⚠️ THE OWN-ADS QUESTION IS BLOT'S TO WRITE ON THE TURN RESEARCH RAN. It is the first thing
   * the owner reads after giving their budget and goal, and it owes them a line on what was
   * read (openingBrief), which an assembled message cannot say. See composeStepDocument.
   */
  if (phase === PHASES.OWN_ADS && flowStep.gathered) phaseRun.assembles = false;
  /**
   * ⚠️ AND SO IS THE COUNT STEP, WHEN WHAT THEY PROVIDED EARLIER TAKES THE QUESTION'S PLACE. An
   * owner who tagged their ads in the same message as their budget lands here on the research
   * turn, which still owes them its opening line. Blot writes that, and the count message
   * (what it found, how each will be used, the question) is appended from the record.
   */
  if (phase === PHASES.AD_COUNT && flowStep.gathered && phaseRun.assembles) {
    phaseRun.assembles = false;
    phaseRun.appendsAdCount = true;
  }
  const gapsFirstAsk = phase === PHASES.GAPS && !researchBefore;
  const campaignTail = renderCampaignTail({
    phase, ...records,
    intake: flowStep.intake, closedGaps: flowStep.closedGaps, intakeUnread: flowStep.intakeUnread,
    moved: flowStep.moved, claimedAFix: flowStep.claimedAFix,
    productTitle: activeProduct?.title || null, productType: activeProduct?.product_type || null,
    sharedImages, currency: adCurrency, firstFlowTurn,
    creativeV2: creativeV2On(userId),
    gapsFirstAsk,
  });
  // The awareness stage the set is written for, so the shot menu sorts toward what this
  // buyer already knows.
  const agreedAwareness = currentStrategy(records.strategy)?.strategy?.awareness || null;

  // Chat image prompts shown to the user and not yet approved. Same reason as above:
  // the draft_id lived in a tool result, which the next turn never sees.
  const chatDrafts = readChatDrafts(conversation);
  // Clips submitted to Fal that have not been collected yet. Same reason as the drafts: the
  // tool result carrying the handle never survives into the next turn.
  const videoJobs = readVideoJobs(conversation);

  // (formatCoverage is resolved above, in the concurrent read batch.)

  // Which PICTURES this advertiser can take, so the shot is chosen from a real menu
  // with real guidance instead of 28 bare labels pooled across four business types
  // (see shotMenu.js — that pooling is why a chat product shipped two flat fields of
  // type and never once reached for `conversation`).
  //
  // ⚠️ NO EXTRA QUERIES. buildBrandKit already fetches assets and ad_guidance, which
  // is everything the person gate reads, so this is arithmetic on data already in
  // hand. Mirrors propose_ad_scenes' own gate exactly — a menu here that the tool
  // then filters differently would advertise a shot Blot cannot take.
  let shotMenu = null;
  if (!simpleCreative && brandKit) {
    try {
      shotMenu = resolveShotMenu({
        brandKit,
        hasProductPhoto: Boolean(brandKit.has_product_images),
        allowPersonIdentity: canDepictPerson(resolvePeopleSource({
          assets: brandKit.assets || [],
          adGuidance: brandKit.ad_guidance || null,
        })),
        // ⚠️ MUST MATCH propose_ad_scenes' OWN GATE. Listing the proof shot here and
        // filtering it there would have Blot offer a picture it cannot take. Proof
        // points live on ad_guidance, which the brand kit already carries, so this
        // costs nothing — unlike the review side, which reads voice_anchors.
        allowProof: hasUsableProof(resolveProofInventory({
          adGuidance: brandKit.ad_guidance || null,
        })),
        // The agreed strategy's awareness stage sorts the shots toward what its buyer already knows.
        awareness: agreedAwareness,
      });
    } catch (err) {
      // Best-effort, like formatCoverage: no menu is a thinner prompt, never a failure.
      console.warn("[runBlot] shot menu resolve failed:", err?.message);
    }
  }

  // Built as { stable, volatile } so chatStreamUnified can put the cache
  // breakpoint on the half that does not change between turns. The creative-phase
  // prompt is a plain string; chatStreamUnified accepts either.
  const systemPrompt = simpleCreative
    ? buildSimpleCreativePrompt({ creativePhase, businessContext, timeZone, priorResearch })
    : buildSimplePromptParts({
        businessContext,
        // Where this business advertises and in what currency, plus the two
        // market answers Blot has to ask for rather than assume. Renders
        // nothing for a plain US/USD advertiser.
        market: resolveMarket({
          campaignDefaults: businessProfile?.campaign_defaults || null,
          integration: { metadata: { ad_account_currency: adCurrency, ad_account_timezone: adTimezone } },
          planData: activePlan?.plan_data || null,
          profileCountry: businessProfile?.country || null,
          // Decides only whether local advertising law is worth raising — see
          // REGULATED_INDUSTRY. Null industry simply means Blot stays quiet.
          industry: businessProfile?.industry || null,
        }),
        campaignContext,
        timeZone,
        sharedImages,
        priorKnowledge,
        // What competitor research already ran in this chat, so Blot answers from
        // it instead of paying to pull the same page again.
        priorResearch,
        formatCoverage,
        // The shots available for this business, with what each one proves.
        shotMenu,
        // A campaign step owns its own context; the planning blocks above stay out of it.
        inCampaignFlow: inCampaignFlow(phase),
        // Pending chat image prompts, so a "go" renders the picture they read.
        chatDrafts,
        // Clips still rendering, so Blot says "it's coming" instead of buying a second one.
        videoJobs,
        // Per-turn directives + web-search + product context the route assembled (notification /
        // action / focused-recommendation handoffs, picker selections, multi-action). Previously
        // dropped here — buildSimplePrompt never received it — so those handoffs were silent.
        knowledgeBlocks,
        mentions: hydratedMentions,
        activeProduct,
        hasCampaignContext,
        // Active plan_data — lets the prompt add the Instant Form guidance only
        // for a leads campaign set to the in-ad form destination.
        plan: activePlan,
        // Whether that plan is launched (live) or still a draft — drives the plan
        // awareness directive (no learning-phase advice on a draft).
        planIsLive: activePlanIsLive,
        // A draft the OWNER is filling in by hand. Swaps the build guidance for
        // the copilot block — see buildSimplePrompt.
        planIsManual: activePlan?.source === "manual" && !activePlanIsLive,
        // Whether a live plan-state block is attached to this turn — buildSimplePrompt
        // renders the "trust the attached state, not the chat history" directive.
        hasPlanState: !!planStateBlock,
        // Has a campaign been asked for: decides the ad fork and whether the campaign block ships.
        campaignIntent,
        // Mid-plan turns analyze nothing — they plan. Otherwise pass the classified mode so the
        // analyst discipline fires on "analyze" turns over a live campaign.
        mode: state.hasWorkingDraft ? "plan" : mode,
      });

  /**
   * Every image the owner has shared this conversation, named once so Blot can
   * point at one. It spans the WHOLE conversation, which the per-message
   * annotations never could — they can only describe the message they are
   * stapled to, which is why "the first one I sent" had nothing to resolve
   * against.
   *
   * ⚠️ BUILT BEFORE ctx AND CARRIED ON IT, NOT ASSIGNED LATER. Every tool that
   * resolves a name reads ctx.imageManifest at execute time, and assigning it
   * after the tools are built works only for as long as nothing else starts a
   * stream in between. It did not: a creative-phase turn ran generate_creative
   * against an EMPTY manifest, so a named image resolved to nothing. Anything on
   * ctx that a tool depends on belongs in this literal.
   */
  const imageManifest = buildImageManifest({
    history,
    imageUrls,
    imageNames: (productImages || []).filter((p) => p?.url).map((p) => p?.imageName),
    referenceImageUrls,
  });
  const imageManifestBlock = renderImageManifest(imageManifest);

  const ctx = {
    turnStartedAt,
    // The named list every image-resolving tool reads (generate_creative's
    // use_images, replicate_ad's reference_image_name).
    imageManifest,
    supabase,
    userId,
    conversationId,
    // Full conversation row — the propose tool needs it to load strategist
    // context + read the budget cache when it assembles the plan.
    conversation,
    brandKit,
    businessProfile,
    emitSSE,
    plan: activePlan,
    planId: activePlanId,
    // Whether that plan has already been pushed. fill_campaign_draft is offered
    // only on a draft that is still being built — a pushed plan is a record.
    planStatus: activePlanStatus,
    mode: state.hasWorkingDraft ? "plan" : mode,
    metaAccessToken,
    pixelId,
    adAccountId,
    selectedAdAccountId,
    hasCampaignContext,
    // The campaign in scope this turn. inspect_landing_page resolves a destination from it when
    // no ad supplies one: a campaign imported from Meta has no Blot plan to carry a landing URL,
    // so its hand-linked product row is the only place one exists.
    activeCampaignId,
    timeZone,
    userMessage: userMessageContent,
    mentionScope,
    // The vision read of every shared asset this turn (image + video rows).
    // build_campaign reads it to deterministically force-bind a shared VIDEO the
    // model forgot to map (a video can't be generated, so if shared it must run
    // as-is — never left to LLM adherence).
    sharedImages,
    // User-selected reel model id; read by the generate_reel tool.
    videoModel,
    // User-selected image-gen model id; read by the image tools.
    imageModel,
    // Raw material for replicate_ad's server-side role resolution, so the model
    // never has to retype a signed url from an earlier turn to say "replicate
    // that ad". referenceImageUrls is the composer's flag for "this one is a
    // competitor ad" — the only reliable way to tell it apart from the user's
    // own product once both are just urls sitting in history.
    /**
     * ⚠️ THE TRANSCRIPT, NOT THE RAW history — it includes what the owner just typed.
     * Every confirm tool gates on owner evidence drawn from this, and the raw array stops
     * at Blot's previous reply, so those gates were checking the wrong last message and
     * could not see the quote they were being handed.
     */
    history: transcript,
    // Which campaign step this turn is on; decides which campaign tools are offered.
    campaignPhase: phase,
    adCurrency,
    // Read by research_competitor_ads to short-circuit a repeat of a search this
    // conversation already ran (no second paid pull, no duplicate research card).
    priorResearch,
    imageUrls,
    referenceImageUrls,
    // Creative-phase signals — the creative tool surface only registers when
    // there's actually a plan in the creative phase. activeAdIndex flows from
    // pageContext via loadCreativePhase and lets per-ad tools
    // (propose_ad_regeneration) default to the focused ad when the user omits an
    // explicit index.
    creativePhase: !!creativePhase,
    creativePhasePlanId: creativePhase?.planId || null,
    activeAdIndex: typeof creativePhase?.activeAdIndex === "number" ? creativePhase.activeAdIndex : null,
    // In-focus report recommendation — gates + targets the restore_recommendation tool.
    focusRecommendationId,
    // In-focus ledger item — default target for the record_analysis_outcome tool.
    ledgerItemId,
  };

  const tools = simpleCreative ? buildSimpleCreativeTools(ctx) : buildSimpleTools(ctx);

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

  // Product images for replicate_ad's role resolver, spanning CURRENT AND PRIOR
  // turns. The annotation above is deliberately current-turn-only (so an old
  // @-mention can't hijack "edit @Product"), but replication needs the wider
  // window: Blot asks "exact or similar?", the user answers a turn later, and by
  // then the @-mention that named their product has scrolled into history. Roles
  // resolve server-side from this; the model never handles the urls.
  const replicationProductIds = [
    ...new Set([
      ...(mentionScope?.current?.products || []).map((p) => p?.id),
      ...(mentionScope?.history?.products || []).map((p) => p?.id),
    ].filter(Boolean)),
  ];
  if (replicationProductIds.length) {
    const [{ data: titleRows }, imageByProductId] = await Promise.all([
      supabase.from("products").select("id, title").eq("user_id", userId).in("id", replicationProductIds),
      resolveProductImages(supabase, userId, replicationProductIds),
    ]);
    const titleById = new Map((titleRows || []).map((r) => [r.id, r.title]));
    ctx.referenceableProducts = replicationProductIds
      .map((id) => ({ url: imageByProductId[id] || null, label: titleById.get(id) || null }))
      .filter((p) => p.url);
  }

  // Creative phase: resolve the seed images server-side from what the user has
  // shared this conversation (uploads + @-mentioned products + #-mentioned
  // assets). generate_creative builds around THESE — the model never echoes the
  // (200-char signed) URLs into its tool call, which is what corrupted the
  // tool_use JSON and 400'd the turn. ctx is captured by reference in the tool
  // closures, so attaching here (before the stream) is visible at execute time.
  if (simpleCreative) {
    ctx.creativeSeedImages = await resolveCreativeSeedImages({
      supabase, userId, imageUrls, history, mentionScope,
    });
  }

  let fullContent = "";
  let tokens = { prompt: 0, completion: 0, total: 0 };
  // Which model actually served the stream. Defaults to the one we asked for and
  // is overwritten on `done` when the router fell back to another chain entry.
  let servedByModel = null;
  let pendingAction = null;
  // A gap fixed by a choice gets its card on the gaps message itself, not via a tool call.
  // ⚠️ ASKED GAPS ONLY, matching what the gaps message actually asks. The record keeps
  // every gap for the handoff to report, so passing it whole here would put up a picker
  // for a question this turn is not asking.
  let promptForChoice = phase === PHASES.GAPS
    ? gapPickerCard({ ...records.research, gaps: splitAskedGaps(records.research?.gaps).asked })
    : null;
  let budgetClarification = null;
  let toolError = null;
  let planDocument = null;
  // The owner asked for a page analysis and was handed the door to the panel (open_page_analysis).
  // Distinct from the pill: this is how an analysis STARTS, the pill is how a finished one opens.
  let pageAnalysisOffer = null;
  let analystCampaignId = null;
  let reportCard = null;
  let suggestNewChat = null;
  let recommendations = null;
  let planIntentDetected = null;
  let researchResults = null;
  let generatedImages = null;
  let generatedVideos = null;
  let hadThinking = false;

  // Auto chat model: when the composer sends "auto", route deterministically off
  // this turn's mode + thinking signals (Sonnet for planning/analysis/thinking,
  // Gemini Flash for light converse). Manual picks pass straight through.
  const effectiveMode = state.hasWorkingDraft ? "plan" : mode;
  // How hard this turn reasons: the classifier and analyze mode can force the deep
  // tier, otherwise the campaign step decides. Resolved here because it needs
  // effectiveMode, which is not known until now.
  const effortTier = resolveEffortTier({
    mode: effectiveMode,
    needsExtendedThinking,
    tier: simpleCreative ? EFFORT_TIERS.BASE : phaseRun.effortTier,
    // The evidence half of "analyze". See resolveEffortTier: the label alone no
    // longer buys the deep tier, because the label is a guess about one message.
    hasCampaignContext,
  });
  // Campaign analysis is the crown jewel: force the analyst's brain (Opus 4.8) on analyze turns
  // REGARDLESS of the user's chat-model pick or the Auto toggle, so the report and the follow-up
  // conversation are one analyst. Auto's smart routing already maps analyze→opus, but Auto defaults
  // OFF, so a manual pick would otherwise silently downgrade the analysis to Sonnet/Flash.
  // An analyze turn also lands in the DEEP effort tier (shared/chatThinking.js), so this is Opus
  // with adaptive thinking at max effort. That is the expensive corner of the product on purpose.
  // ⚠️ Forcing a model here is exactly why the thinking dialect is resolved PER CANDIDATE in the
  // router: Opus 4.8 400s on Sonnet's `enabled` dialect, so a single static providerOptions block
  // for the whole chain cannot be correct.
  // ⚠️ AND `hasCampaignContext`, WHICH IS THE HALF THAT WAS MISSING. Everything the
  // paragraph above describes — the report, the analyst, the follow-up conversation —
  // needs a campaign in front of it, and the prompt and every campaign tool already
  // refuse to appear without one. This line asked only for the classifier's label, so
  // a misread word bought Opus for a turn that had no campaign to analyse and no tool
  // to analyse it with. Live 2026-09-11: one "yes" about ad pictures, $2.08, 488s.
  // The strategy step runs on Opus whatever the composer is set to; see phaseSettings.
  // The rest of a campaign build runs on Auto's pick when the composer holds a fast, cheap
  // model: Gemini Flash Lite ran a whole gaps step live on 2026-09-15, lost the question it
  // was asking, and narrated drafting ads it had no tool to draft.
  const liftedModel = inCampaignFlow(phase) && (MODELS[model]?.capabilities?.quality ?? QUALITY.TOP) < QUALITY.HIGH ? "auto" : model;
  const resolvedModel = effectiveMode === "analyze" && hasCampaignContext
    ? "claude-opus"
    : phaseRun.forcedModel || (liftedModel === "auto"
      ? resolveChatModel({
          // Any tier above base means this turn matters, which is all the model
          // picker wants to know — it uses the flag only to RAISE its quality floor.
          needsExtendedThinking: effortTier !== EFFORT_TIERS.BASE,
          mode: effectiveMode,
          // Attachments are HARD constraints on the pick, not hints: the wrong
          // modality breaks the turn outright. `hasImages` covers both dropped
          // uploads and @product references, since both reach the model as image
          // parts. We do NOT pass needsTools — the image tools are registered on
          // every turn, so the flag is always true and would carry no signal.
          hasImages: imageUrls.length > 0 || productImages.length > 0,
        })
      : model);

  // Partial-persist bookkeeping for the client-disconnect abort path. We
  // accumulate streamed text into streamedSoFar (SEPARATE from fullContent,
  // which stays set-on-`done`-only so the real-error fallback below is
  // unchanged). gotDone marks a natural stream end. On a genuine abort with no
  // `done`, streamedSoFar becomes the persisted content so a navigate-away /
  // refresh keeps what the user saw instead of losing the reply.
  let streamedSoFar = "";
  let gotDone = false;
  let streamThrew = false;
  // Holds back text that could be a markdown image until it can be judged, so
  // an image the model echoed from a tool result never streams as a raw URL.
  // Reads generatedImages live — the tool result always lands before the
  // narration that references it.
  const imageFilter = createStreamedImageFilter(() => generatedImages || []);
  // After the image filter: the stream shows the punctuation the saved reply has.
  const punctuation = createStreamedPunctuationFilter();
  dogfoodLog(`[perf] runBlot setup → stream ${Date.now() - runBlotStart}ms (context assembly)`);
  if (promptForChoice) emitSSE({ type: "prompt_for_choice", data: promptForChoice });
  /**
   * ⚠️ BEFORE THE STREAM, NOT AFTER THE PLAN. This turn writes the whole strategy and
   * then builds the draft, which is minutes of work that writes nothing anyone can see
   * until it lands. The campaign panel used to open once the plan existed, so the owner
   * spent those minutes watching a cursor with no sign that anything was being made.
   * Saying it up front is the whole point — a promise the client can put a loading state
   * behind, made at the moment the work starts.
   */
  if (phaseRun.buildsCampaign) emitSSE({ type: "plan_pending", product: activeProduct?.title || null });
  /**
   * The product's cost bands, started now rather than inside the plan emit. On a product's first
   * plan they are a 10-30s web-search read the emit used to wait on after the whole strategy was
   * written; they read only the product row, so they run while Opus writes, and the emit's own
   * call joins this one (refreshProductBands shares a run per product). Awaited by that call in
   * this same request, so nothing is left running after the response. No cache bust from here:
   * see refreshProductBands for why it waits for the emit.
   */
  if (phaseRun.writesStrategy && activeProductId) {
    refreshProductBands({ supabase, productId: activeProductId, bust: false }).catch((err) => console.warn("[runBlot] early band refresh failed:", err?.message || err));
  }

  /**
   * ⚠️ WHAT THIS TURN IS DOING, HELD FOR THE WHOLE TURN. The indicator's header used to be
   * whatever label arrived last, so on a three-minute ads turn it read "Checking the ads
   * hold up..." — the name of a two-second validation — while the work everyone was
   * actually waiting on had scrolled into the list below it. The header answers "what is
   * Blot doing", which does not change between tool calls; the rows answer "what is it
   * doing right now", which does.
   *
   * The step's resting status is already exactly that sentence, so it is sent once, up
   * front, and nothing else overwrites it. Absent on an ordinary chat turn, where the
   * cycling phrase is still the right filler.
   */
  if (phaseRun.restingStatus) emitSSE({ type: "thinking_headline", step: phaseRun.restingStatus });

  /**
   * ⚠️ A CHOICE STEP'S MESSAGE IS ASSEMBLED FROM THE RECORD, NOT WRITTEN BY THE MODEL. What
   * the owner picks from has to be what gets built. What Blot streams on these steps is
   * held back and only goes out if nothing got recorded, so a turn that just answers a
   * question still answers. See composeStepDocument.
   *
   * ⚠️ AND THE PICTURE QUESTION NEEDS NO MODEL AT ALL. When the concepts were settled by a
   * tap or a list of ids, the next message is fixed, so the turn skips the model: no wait,
   * no charge.
   */
  const assembles = Boolean(phaseRun.assembles);
  const composes = assembles || Boolean(phaseRun.composes);
  const stepBefore = stepSnapshot(records);

  try {
    const stream = assembles ? assembledTurn() : chatStreamUnified({
      message: annotateReferenceableImages(
        annotateMessageWithImages(userMessageContent, imageUrls, productImages),
        referenceableAnnotation,
      ),
      history: enrichHistoryWithImages(history),
      systemPrompt,
      // Live plan state and the campaign's step at the tail, the most recent context the
      // model reads, so they outrank anything older in the chat.
      groundingBlock: [planStateBlock, planPromiseBlock, campaignTail, imageManifestBlock].filter(Boolean).join("\n\n"),
      tools,
      model: resolvedModel,
      mode: effectiveMode,
      // Already resolved above, so chatStreamUnified forwards it rather than
      // deciding again. resolveEffortTier is idempotent on an explicit tier.
      effortTier,
      hasCampaignContext,
      // What the status line says between tool calls: the step being worked.
      restingStatus: phaseRun.restingStatus,
      progress: phaseRun.writesStrategy ? createStrategyWriteProgress() : null,
      abortSignal,
      // The one tool this step exists to call, forced on the first model step. Null on
      // every turn but the one that opens the ads or the build. See phaseSettings.
      // ⚠️ A BUTTON PRESS ASKS FIRST (owner call 2026-10-03): the Regenerate drawer, the redraw button
      // and "Ask Blot to build it" open with the one quick question. Forced, because Blot otherwise
      // wrote "Generating a new Ad 6 now" before the tool turned it back (buttonRequests.js).
      mustCall: phaseRun.mustCall || (simpleCreative && (isButtonRedraw(userMessageContent) || isButtonBuild(userMessageContent)) ? "ask_redraw_options" : null),
      // And the build, made the step after the strategy records. See phaseSettings.
      thenCall: phaseRun.thenCall || null,
    });

    for await (const chunk of stream) {
      // thinking → thinking_done transition: when the next chunk isn't a
      // thinking marker, tell the client to retire the indicator. Only the STEP
      // label marks thinking now — the raw reasoning stays on the server (see
      // chatStreamUnified's reasoning-delta branch).
      // ⚠️ ONLY REPLY TEXT RETIRES IT. Any other chunk used to (a tool error, an image
      // result), and a label followed by one of those in the same network read never
      // rendered at all: the client batched the label and the clear into one update.
      // That is how "Checking the strategy's numbers..." vanished on 2026-10-02 and left
      // a fully ticked checklist over 31s of work. The plan card clears it on its own.
      if (hadThinking && chunk.content) {
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_done" })}\n\n`));
        hadThinking = false;
      }

      if (chunk.progress) {
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "pipeline_plan", steps: chunk.progress })}\n\n`));
      } else if (chunk.thinking) {
        hadThinking = true;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "thinking", step: chunk.thinking })}\n\n`,
          ),
        );
      } else if (chunk.done) {
        gotDone = true;
        fullContent = chunk.content;
        tokens = chunk.tokens || tokens;
        if (chunk.servedByModel) servedByModel = chunk.servedByModel;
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
      } else if (chunk.pageAnalysisOffer) {
        pageAnalysisOffer = chunk.pageAnalysisOffer;
      } else if (chunk.planDocument) {
        planDocument = chunk.planDocument;
        safeEnqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "plan_document", data: planDocument })}\n\n`,
          ),
        );
        // The plan card has arrived — retire the build checklist (build_campaign
        // streams pipeline_plan steps while it works) so a completed checklist doesn't
        // linger beside the closing text until onDone.
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "pipeline_plan", steps: [] })}\n\n`));
        safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking_done" })}\n\n`));
      } else if (chunk.suggestNewChat) {
        suggestNewChat = chunk.suggestNewChat;
      } else if (chunk.tool_error) {
        toolError = chunk.tool_error;
      } else if (chunk.recommendations) {
        recommendations = chunk.recommendations;
      } else if (chunk.planIntentDetected) {
        planIntentDetected = chunk.planIntentDetected;
      } else if (chunk.researchResults) {
        researchResults = chunk.researchResults;
      } else if (chunk.generatedImages) {
        // Image-tool results — concat across tools so multiple image calls in
        // one turn all render. Stamped onto messageMetadata.generated_images below.
        generatedImages = (generatedImages || []).concat(chunk.generatedImages);
      } else if (chunk.generatedVideos) {
        // generate_reel results — same accumulation as images, stamped onto
        // messageMetadata.generated_videos below.
        generatedVideos = (generatedVideos || []).concat(chunk.generatedVideos);
      } else if (chunk.content) {
        // Accumulate the streamed text so an aborted turn (no `done` chunk) can
        // still persist what the user saw. fullContent stays untouched here —
        // it's the `done`-chunk-only source the real-error fallback depends on.
        // Raw on purpose: the persisted copy is cleaned by
        // stripGeneratedImageMarkdown below, the same way the `done` path is.
        streamedSoFar += chunk.content;
        // What goes ON THE WIRE is filtered, so a URL the model parroted back
        // never types itself across the bubble before the card replaces it.
        const visible = composes ? "" : punctuation.feed(imageFilter.feed(chunk.content));
        if (visible) {
          safeEnqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: visible })}\n\n`),
          );
        }
      }
    }
    // Release anything the filters were still holding (an "![" that never closed).
    const tail = composes ? "" : punctuation.feed(imageFilter.flush()) + punctuation.flush();
    if (tail) {
      safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: tail })}\n\n`));
    }
  } catch {
    streamThrew = true;
    if (abortSignal?.aborted) {
      // Client left mid-stream (navigate away / refresh / switch / Stop). streamText
      // aborted; this is expected, not a failure. Keep the partial (handled below) —
      // do NOT overwrite it with the error fallback.
    } else {
      if (!fullContent.trim()) {
        fullContent = "I'm having trouble processing that right now. Could you try rephrasing your request?";
        safeEnqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: fullContent })}\n\n`),
        );
      }
    }
  }

  // Truncated = the client disconnected AND the stream didn't finish naturally
  // (it threw, or no `done` chunk arrived). A stream that completed cleanly right
  // as the client left is NOT truncated — its content is whole, so we don't flag
  // it. When truncated with no `done`, promote the streamed partial to the
  // persisted content so the reply survives the navigate-away / refresh.
  const truncated = !!abortSignal?.aborted && (streamThrew || !gotDone);
  if (truncated && !fullContent.trim() && streamedSoFar.trim()) {
    fullContent = streamedSoFar;
  }

  // Meter the turn — debit credits for the LLM usage (post-paid, floors at 0).
  //
  // Bill the model that SERVED the turn, not the one we asked for. The router
  // walks its chain on a 529 or a rate limit without telling the caller, so an
  // Opus turn quietly answered by Sonnet was being priced at Opus rates ($5/$25
  // against $3/$15) — and the reverse undercharges us.
  if (userId && !assembles) {
    const billedModel = servedByModel || resolvedModel;
    await debitLLM({
      userId,
      model: billedModel,
      tokens,
      supabase,
      metadata: {
        conversationId,
        // What this turn actually bought, recorded where it can be joined to
        // duration and token counts. Both the step mapping and the classifier have
        // already been caught spending on the wrong turns, and a rule nobody can
        // measure is a rule that silently stops matching the moments it exists for.
        mode: effectiveMode,
        phase,
        effort_tier: effortTier,
        // The gaps questions appeared on this turn (gapsBrief's first-ask line was in the prompt).
        ...(gapsFirstAsk && { gaps_first_ask: true }),
        // Kept beside effort_tier so queries written against the earlier two-tier
        // version still split the same way.
        deep_think: effortTier === EFFORT_TIERS.DEEP,
        // WHICH signal raised the tier, so the two can be judged apart.
        // Matches resolveEffortTier's own condition, so the stamp keeps naming the
        // signal that actually raised the tier rather than the one that used to.
        deep_source: effectiveMode === "analyze" && hasCampaignContext
          ? "analyze"
          : needsExtendedThinking
            ? "classifier"
            : effortTier !== EFFORT_TIERS.BASE
              ? "phase"
              : null,
        ...(servedByModel && servedByModel !== resolvedModel && { requested_model: resolvedModel }),
      },
    });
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

  // The step's message, drawn from the record. Empty when nothing was recorded, and then
  // the held text goes out instead so the turn still says something.
  const adsDocument = composes
    ? await composeStepDocument({
      io: { supabase, userId, conversationId, conversation }, productId: activeProductId, before: stepBefore, assembles, phase, reshow: Boolean(ctx.reshowPicker),
    }).catch((err) => { console.error("[runBlot] step document failed:", err?.message || err); return ""; })
    : "";
  if (composes) {
    const shown = adsDocument || (streamThrew ? "" : imageFilter.feed(streamedSoFar) + imageFilter.flush());
    if (shown) safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: shown })}\n\n`));
  }

  let finalContent = adsDocument || stripXmlFromContent(fullContent);

  // propose_ad_ideas: the ideas and their buttons, printed in code under Blot's own line, so the
  // numbers the owner taps are the ones on record (see proposeAdIdeas).
  if (ctx.adIdeasDocument && !composes) {
    safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: `\n\n${ctx.adIdeasDocument}` })}\n\n`));
    finalContent = `${(finalContent || "").trimEnd()}\n\n${ctx.adIdeasDocument}`.trim();
  }

  /**
   * ⚠️ THE TRADEOFFS ARE APPENDED, NOT REQUESTED. They reached the model as text under the
   * heading "TRADEOFFS THE OWNER HAS TO HEAR" and it still shipped two of four, dropping
   * both of the ones that undercut the campaign it had just built. Everything upstream was
   * right; the unreliable step was asking. See renderTradeoffs.
   *
   * After the model's own words, because the handoff is the part only it can write and
   * this is the part it must not be able to edit. Nothing is added when the plan has none.
   */
  if (phaseRun.buildsCampaign && finalContent?.trim()) {
    const tradeoffs = renderTradeoffs(readCampaignRecords(conversation, { productId: activeProductId }).strategy);
    if (tradeoffs) finalContent = `${finalContent.trimEnd()}\n\n${tradeoffs}`;
  }

  /**
   * ⚠️⚠️ AND THE STEP'S WAY OUT, FOR THE SAME REASON AS THE TRADEOFFS ABOVE.
   *
   * The offer, gaps and assets steps each end by telling the model to print a tab, and a
   * prose instruction gets dropped. The scenario harness graded "reply without the tab it
   * needed" on the offer step in every run of 2026-09-25: the step asked its question with
   * no button under it, so the common answer — most campaigns run no offer — had to be
   * typed instead of tapped. A typed answer is read by a model where a tap is matched
   * exactly, which is how "Continue without an offer" reached a research step that had not
   * asked anything yet.
   *
   * Added only when it is genuinely absent, so a turn that printed it keeps the one it
   * wrote. The steps that ASSEMBLE their message (angles, angle_pick) never reach this —
   * their tab is part of the document.
   */
  // An assembled message carries its own tab. Adding the phase's too put two under the
  // concepts on the turn the angles were picked (live 2026-09-28): the angle step's tab
  // beside the concepts' own, both reading as "let Blot pick".
  /**
   * ⚠️ THE MATCHUP IS APPENDED, NOT REQUESTED, for the reason the tradeoffs are: what the owner
   * confirms has to be exactly what the record holds. Blot's words say how it read what they
   * shared; this list, with its thumbnails and the tab, is what "Confirm and build" agrees to.
   */
  if (phaseRun.appendsMatchup && finalContent?.trim()) {
    const now = readCampaignRecords(conversation, { productId: activeProductId });
    const matchup = renderMatchupBlock({ concepts: now.concepts, images: now.images, research: now.research });
    if (matchup) finalContent = `${finalContent.trimEnd()}\n\n${matchup}`;
  }
  if (phaseRun.appendsAdCount && finalContent?.trim()) {
    const now = readCampaignRecords(conversation, { productId: activeProductId });
    const countDoc = renderAdCountDocument({ ownAds: now.ownAds, research: now.research });
    const plan = creativePlan({ ownAds: now.ownAds, research: now.research });
    if (countDoc) {
      finalContent = `${finalContent.trimEnd()}\n\n${countDoc}`;
      await persistReconcileAsked({ supabase, userId, conversationId, conversation, ownCount: plan.own, target: plan.target })
        .catch((err) => console.error("[runBlot] count step not recorded:", err?.message || err));
    }
  }
  if (finalContent?.trim() && !adsDocument) finalContent = withStepWayOut(finalContent, phase, { sharedImages });
  // Image tools surface their result as a generated-image card; if the model
  // also echoed that image into its prose as markdown, drop the duplicate so
  // the card is the single render of it. No-op when the turn produced no image.
  finalContent = stripGeneratedImageMarkdown(finalContent, generatedImages);
  if (!finalContent?.trim() && promptForChoice?.type === "budget_confirm") {
    finalContent = budgetAdequacyMessage
      ? `${budgetAdequacyMessage}\n\nWould you like to continue with this budget, or see other options?`
      : `Your budget is below our recommended range. We recommend **${promptForChoice.recommended_display || "$100/day"}** for reliable results.\n\nWould you like to continue with this budget, or see other options?`;
  }
  // The address card carries its own prompt text, but never let a choice-only
  // turn persist as an empty assistant message — fall back to the tool's reason.
  if (!finalContent?.trim() && promptForChoice?.type === "business_address") {
    finalContent = promptForChoice.reason || "What's your business address? I'll target your ads around it.";
  }

  // Suppress a tool error when the same turn still produced a usable primary
  // artifact. The LLM self-recovers within a turn (e.g. edit_image 422s then
  // generate_ad succeeds; or consult_product_catalog is called with a wrong id,
  // errors, then resolves by name and proposes the plan). Surfacing the earlier
  // failure as an error card next to the result the user actually got reads as
  // "broken" when the turn succeeded. Logged, not silent, so a swallowed failure
  // is still traceable.
  const hasGeneratedImages = !!(generatedImages && generatedImages.length);
  // A substantive assistant reply is ALSO a usable artifact: when Blot self-recovers
  // from a tool error (e.g. consult_product_catalog by a wrong id → errors → resolves
  // by NAME) and still writes a real answer, surfacing the earlier failure as a
  // "Couldn't complete" card next to that answer reads as broken when the turn
  // worked. Excludes the stream-failure fallback text (set on a hard stream error),
  // so a turn that genuinely produced nothing still surfaces the error.
  const STREAM_FALLBACK = "I'm having trouble processing that right now";
  const reply = (finalContent || "").trim();
  const hasSubstantiveReply = reply.length >= 160 && !reply.startsWith(STREAM_FALLBACK);
  // A REAL artifact is something that exists outside the sentence describing it.
  // Prose is not on this list on purpose: see streamFailure.js. The model narrates
  // what it is about to do and THEN calls the tool, so on a stream failure the
  // confident paragraph is always there and the work never happened.
  const producedRealArtifact = hasGeneratedImages || !!planDocument || !!reportCard;
  const turnProducedArtifact = producedRealArtifact || hasSubstantiveReply;
  const effectiveToolError = shouldSurfaceToolError(toolError, { turnProducedArtifact })
    ? toolError
    : null;
  /**
   * ⚠️ THE ONE THING THE OWNER SEES AND NOBODY CAN LOOK UP. A tool error was captured
   * here, streamed to the card, and written nowhere — the only logEvent in this file
   * fires on a failed message persist. So when the owner hit "Couldn't complete" on
   * 2026-08-19 the raw reason existed solely in their local dev terminal: not in
   * event_logs, and not in Vercel either, because localhost never reaches it.
   *
   * ToolErrorCard's last branch is an UNKNOWN bucket — a catch-all for anything its
   * patterns miss — which is exactly the class most worth reading and the one that
   * leaves the least behind. Logged with the tool name and the raw message so the next
   * one is a query rather than a reconstruction.
   *
   * Backgrounded: this is diagnostics, and a logging failure must never cost the turn.
   */
  if (effectiveToolError) {
    logEvent({
      level: "error",
      source: "chat",
      eventType: "chat.tool_error_surfaced",
      message: `${effectiveToolError.toolName || "unknown tool"}: ${effectiveToolError.error || "no message"}`,
      userId,
      context: {
        conversationId,
        tool: effectiveToolError.toolName || null,
        error: effectiveToolError.error || null,
        produced_artifact: turnProducedArtifact,
      },
    }).catch(() => {});
  }
  // The error card sits BESIDE the claim. The claim is what gets read, so when the
  // stream died with nothing to show for it, correct the text itself.
  finalContent = applyStreamFailureCorrection({
    toolError,
    producedRealArtifact,
    content: finalContent,
    atBuild: phase === PHASES.BUILD,
  });

  /**
   * The page analysis this turn leaves behind.
   *
   * ⚠️ THE BUILD'S ID LIVES INSIDE plan_data, NOT IN A FIELD OF ITS OWN. checkPlanDestination
   * stamps it on `destination_check` because that is the record the Review step and the launch
   * advisories already read, and threading a second copy out through build_campaign,
   * proposeCampaignPlan and the stream would be four places to forget it. Read it here instead:
   * one line, and the plan is the only thing that has to carry it.
   *
   * Analyses the owner runs from the PANEL are not stamped here at all, and do not need to be —
   * they are already looking at the report, and the panel's own history is where they come back
   * to it. This is only about the read a campaign build did on their behalf.
   */
  const resolvedPageAuditId = planDocument?.plan_data?.destination_check?.audit_id || null;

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
    }),
    // What the "View Page Analysis" pill opens. On the message as well as on the conversation so
    // that scrolling back to the turn that produced it still knows which read it was talking
    // about, rather than always resolving to the newest one.
    ...(resolvedPageAuditId && { page_audit_id: resolvedPageAuditId }),
    // The button that opens the analyzer with the address filled in. ChatMessage draws it.
    ...(pageAnalysisOffer && { page_analysis_offer: pageAnalysisOffer }),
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
    // The campaign in context this turn (pin or open panel) — read by the next turn's swap detector
    // so a mid-thread campaign change injects a hard boundary. Covers pinned AND panel-scoped chats.
    ...(activeCampaignId && { active_campaign_id: activeCampaignId }),
    // Deterministic breadth nudge: this thread has spanned many campaigns + run long, so the card
    // offers a fresh chat focused on the current campaign (grounding is preserved via persisted analysis).
    ...(newChatNudge && { new_chat_nudge: newChatNudge }),
    ...(recommendations && { recommendations }),
    ...(planIntentDetected && { plan_intent_detected: planIntentDetected }),
    ...(researchResults && { research_results: researchResults }),
    ...(generatedImages && generatedImages.length && { generated_images: generatedImages }),
    ...(generatedVideos && generatedVideos.length && { generated_videos: generatedVideos }),
    // Client left mid-stream and the model was cut short. Renders the subtle
    // "Response stopped early / Continue" affordance so a partial never reads as
    // a finished reply.
    ...(truncated && finalContent.trim() && { stopped: true }),
    // Which model actually served this turn, and whether Auto chose it. With Auto
    // on by default the user no longer knows what ran, so a reply that reads
    // wrong is otherwise untraceable — the credit ledger records the model too,
    // but only findable by cross-referencing timestamps. Recording it on the
    // message makes a misroute a one-glance answer.
    // "served_by" means SERVED BY, so it names the model that answered — which is
    // the fallback, not the request, whenever the router had to walk the chain.
    served_by: { model: servedByModel || resolvedModel, auto: model === "auto" },
    blot_unified: true,
  };
  const hasMetadata = Object.keys(messageMetadata).length > 0;

  // ── Persist BEFORE `done`. `done` means durable, not "finished talking". ──
  //
  // chat_messages is not a log, it is Blot's only memory: every turn rebuilds
  // history by reading this table (api/chat/stream/route.js), and the browser
  // never sends prior turns back. So a reply that streams but doesn't commit is
  // not a missing log line, it is amnesia — and the next turn cannot tell the
  // difference between "I never said that" and "I said it and it wasn't saved".
  //
  // This used to close the stream first and fire the insert unawaited, for
  // latency. Vercel freezes the function the moment the response completes, so
  // that write landed only if it happened to flush in time. Dogfooded
  // 2026-08-14, live account: a 4-turn campaign chat billed 4 turns and
  // persisted 2. Blot proposed three angles, the row never committed, and the
  // next turn — reading history from this table — could not see them. "Run
  // those" pointed at nothing, so it invented two. Asked for three, it invented
  // three different ones in a different order. It read as Blot changing its
  // mind mid-conversation; it was Blot with no memory of its own reply.
  //
  // One round trip (~30-80ms) buys that back, at a moment when the user has
  // already read the whole reply. Same reason streamFailure.js exists: prose is
  // never proof of work, and `done` is prose.
  //
  // Skipped only when the client aborted before anything streamed — nothing to
  // show, so an empty "stopped" row would just be noise. A truncated turn WITH
  // partial content still persists (tagged `stopped`) so the reply survives the
  // navigate-away / refresh.
  let persistedMessage = null;
  let persistError = null;
  if (!(truncated && !finalContent.trim())) {
    const { data, error } = await supabase
      .from("chat_messages")
      .insert({
        conversation_id: conversationId,
        role: "assistant",
        content: finalContent,
        ...(hasMetadata && { metadata: messageMetadata }),
      })
      .select()
      .single();
    persistedMessage = data || null;
    persistError = error || null;
  }

  // The write failed. The user has already read a reply that no longer exists
  // anywhere, and the next turn will be blind to it. Never let that pass as a
  // completed turn: say so in the transcript the same way a dead stream does,
  // and log it so a silent memory hole is traceable.
  if (persistError) {
    // Awaited on purpose. logEvent opens its own admin client, so backgrounding
    // it here would lose the record of a lost message to the exact same freeze.
    await logEvent({
      level: "error",
      source: "chat",
      eventType: "chat.assistant_message_persist_failed",
      message: "Assistant reply streamed but was not saved — the next turn will not see it.",
      userId,
      context: {
        conversationId,
        error: persistError.message || String(persistError),
        content_length: finalContent?.length || 0,
        truncated,
      },
    });
  }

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
    // Re-read fresh metadata so we don't overwrite fields written by tools
    // mid-stream.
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
    // Survives a reload and a scroll, exactly like active_plan_id: the pill is chrome on the
    // composer, not a card in the thread, so it cannot depend on a particular message being
    // rendered to know what it opens.
    if (resolvedPageAuditId) {
      nextMeta.active_page_audit_id = resolvedPageAuditId;
    }
    if (analystCampaignId) {
      nextMeta.campaign_id = analystCampaignId;
    }
    if (activeProductChanged) {
      nextMeta.active_product_id = mentionScope.activeProductId;
    }
    convUpdates.metadata = nextMeta;
  }

  // Awaited, and before `done`, for the same reason as the message above: this
  // is next-turn state, not telemetry. active_plan_id, campaign_id and
  // active_product_id are read back on the following turn to decide what Blot is
  // even looking at, so losing this write to the post-response freeze strands the
  // next turn on a plan or campaign it can no longer find.
  await supabase.from("conversations").update(convUpdates).eq("id", conversationId);

  // ── Only now is the turn done. ──
  // Everything the next turn needs is committed, so `done` is a durability
  // claim the client can trust: the id below is a real row it can fetch, edit,
  // and hang an approval card on.
  const doneMessage = persistedMessage || {
    // Unsaved: id stays null so nothing downstream mistakes this for a row that
    // can be fetched, edited, or approved against.
    id: null,
    conversation_id: conversationId,
    role: "assistant",
    content: finalContent,
    created_at: new Date().toISOString(),
    ...(hasMetadata && { metadata: messageMetadata }),
  };

  try {
    safeEnqueue(
      encoder.encode(
        `data: ${JSON.stringify({
          type: "done",
          message: doneMessage,
          tokens,
          // The reply is on screen but not in the transcript. The client shows
          // it as unsaved rather than letting it read as a normal turn.
          ...(persistError && { not_saved: true }),
        })}\n\n`,
      ),
    );
    controller.close();
  } catch (_) {
    // Already closed (client disconnected).
  }
}
