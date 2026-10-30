/**
 * Streaming Chat API Route
 * POST /api/chat/stream - Send a message and stream AI response via SSE
 * Thin wrapper: auth, validation, load context, then delegate to streamHandler.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { getMetaIntegration, getAdCurrency } from "@/lib/utils/getMetaIntegration";
import { getCredits, meterForLLM } from "@/lib/billing/credits";
import { trialExpiredResponse } from "@/lib/billing/creditGate";
import { settleCreditCycle } from "@/lib/billing/creditCycle";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { TOPUP_PER_CREDIT_USD } from "@/lib/billing/creditConfig";
import { generateTitle } from "@/lib/ai";
import { loadBusinessContext } from "@/services/brand/businessContext";
import { assembleCampaignContext } from "@/services/analysis/buildCampaignContext";
import { assemblePanelContext } from "@/services/analysis/assemblePanelContext";
import { assembleLandingContext } from "@/services/analysis/assembleLandingContext";
import { buildCampaignSwapBoundary, resolveCampaignName } from "@/services/analysis/campaignSwapBoundary";
import { evaluateFreshChatNudge } from "@/services/analysis/freshChatNudge";
import { buildBrandKit } from "@/lib/brand";
import {
  buildBusinessProfile,
  requiresNicheConfirmation,
} from "@/lib/ads/business/BusinessProfile";
import { refreshBenchmarksIfStale } from "@/lib/ads/business/benchmarkRefresh";
import { runBlot } from "@/lib/ai/agents/blot/runBlot";
import { runNewCampaignChoiceTrigger } from "@/lib/ai/agents/blot/syntheticTriggers/newCampaignChoice";
import { startsBlotBuild } from "./startsBlotBuild";
import { onScreenCampaignNote } from "./onScreenCampaignNote";
import { chatIsBuildingNewCampaign } from "@/lib/ads/campaignFlow/buildingNewCampaign";
import { hasCampaignIntent } from "@/lib/ads/campaignFlow/phase";
import { CAMPAIGN_RESEARCH_KEY } from "@/lib/ads/campaignFlow/research/researchRecord";
import { captureSharedAssets } from "./captureSharedAssets";
import { loadCreativePhaseContext } from "@/lib/ai/agents/blot/contextBlocks/loadCreativePhase";
import { classifyMode, classificationForIntent } from "@/lib/ai/classification/classifyMode";
import { streamFirst, turnProgress } from "@/lib/ai/shared/streamFirst";
import { buildCampaignAnalystContext } from "@/lib/ai/agents/analyst/routeHandler";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { buildMultiActionDirective } from "@/lib/ai/shared/multiActionDetector";
import { getKnowledgeBlockForTopic } from "@/lib/ads/business/knowledgeBlocks";
import { MODES } from "@/lib/ai/classification/modeConstants";
import { CAMPAIGN_BASELINE_INTENT } from "@/constants/campaignPicker";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { relativeTime } from "@/lib/utils/dateFormat";
import { getLever } from "@/lib/ads/actions/registry";
import { buildLinkedStepsDirective, collectGroupSteps } from "./linkedSteps";
import { decidedChangeLines, cautionLines } from "./decidedChange";
import { parseFocusIntent, focusIntentLine } from "./focusIntent";
import { rememberDefaultAdAccount } from "@/lib/ads/meta/resolveAdAccount";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * When a notification is proactive-tool-backed (type = "recommend_<action>:<entity_type>:<entity_id>"),
 * inject a directive so the AI calls the matching tool immediately rather than
 * just paraphrasing the notification and waiting for user input.
 */
function buildNotificationToolDirective(notifType) {
  if (!notifType || typeof notifType !== "string") return "";
  const match = notifType.match(/^recommend_(\w+):(\w+):(.+)$/);
  if (!match) return "";
  const [, action, entity_type, entity_id] = match;
  const toolMap = {
    revert: "recommend_revert_scale",
    scale: "scale_budget",
    pause: "pause_entity",
  };
  const toolName = toolMap[action];
  if (!toolName) return "";
  return `\n\nACTION REQUIRED: Call ${toolName} IMMEDIATELY with entity_type="${entity_type}" and entity_id="${entity_id}". The user clicked the notification to review this exact recommendation — set up the change for them to approve first, then let them decide. Do NOT ask "what would you like to do" or paraphrase — call the tool first.`;
}

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

export async function POST(request) {
  const requestStarted = Date.now();
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    let {
      conversationId,
      content,
      mentions,
      model,
      aspectRatio,
      layoutId,
      imageUrls = [],
      productImages: productImagesFromRequest = [],
      // User-selected image-gen model id ("nanobanana" | "seedream4" | "fluxkontext").
      imageModel = null,
      extraMetadata,
      pageContext,
      // Hard-pin this conversation to a campaign (set by the Report tab's
      // "Chat with Blot"). Persists campaign grounding beyond the open panel.
      pin_campaign_id,
      // The exact recommendation the owner clicked on the report (a lifecycle_actions id).
      // Looked up below so the pinned analyst works THAT move precisely.
      focus_recommendation_id,
      // The exact ledger item the owner clicked (an analysis_ledger id) — threaded so the
      // record_analysis_outcome tool resolves THIS check/question/task when they answer.
      ledger_item_id,
      // WHICH button on the card: "explain" (Ask Blot) or "proceed" (Next). Same id either way,
      // and the two ask for opposite things — see focusIntentLine.
      focus_intent,
      // The browser's IANA timezone, so every human-facing date (TODAY anchor, continuity
      // dates) renders in the user's zone instead of the server's UTC.
      timeZone = null,
      // Business address the user confirmed on the inline address card (geocoded
      // {line1, city, region, lat, lng, ...}). Persisted campaign-scoped on the
      // conversation so the plan can target a local radius around it this turn
      // and beyond. When the card's "Save as default" toggle is on, save_to_brand_kit
      // is true and we ALSO write it to the durable Brand Kit business profile below
      // — server-side, because the card unmounts on confirm and would otherwise
      // cancel its own client-side debounced save before it fires.
      campaign_address = null,
      save_to_brand_kit = false,
      // What a button already knows this message is ("campaign" | "creative").
      // Skips the classifier's model call. See classificationForIntent.
      intent = null,
    } = await request.json();
    if (!conversationId || !content) {
      return new Response(JSON.stringify({ error: "conversationId and content are required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Parallelize credit check + conversation + history fetches (saves ~200-300ms)
    let [credits, { data: conversation, error: convError }, { data: history }] =
      await Promise.all([
        getCredits(user.id, supabase),
        supabase
          .from("conversations")
          .select("id, title, total_tokens, metadata")
          .eq("id", conversationId)
          .eq("user_id", user.id)
          .single(),
        supabase
          .from("chat_messages")
          .select("role, content, metadata")
          .eq("conversation_id", conversationId)
          .order("created_at", { ascending: true }),
      ]);

    // Bring a returning subscriber's credits up to date before judging them, the
    // same thing spendGate does first (see creditCycle.js — this is what replaced
    // the grant-credit-cycles cron). Chat is the most common paid action, so it is
    // usually the request where someone back after a month first gets their cycle.
    // Only re-read when something was actually granted; the fetch above is right
    // for everyone else, which is nearly everyone.
    const settled = await settleCreditCycle(user.id, supabase);
    if (settled.granted > 0) credits = await getCredits(user.id, supabase);

    // Trial first, for the same reason spendGate checks it first: an expired
    // trial user usually still HAS credits, so the credit check below would wave
    // them straight through. This route keeps its own inline checks rather than
    // calling spendGate because it must answer with a plain Response, not a
    // NextResponse, and it already has `credits` loaded from the parallel fetch.
    const trialBlock = await trialExpiredResponse(user, supabase);
    if (trialBlock) {
      const body = await trialBlock.json();
      return new Response(JSON.stringify(body), {
        status: 402,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Out of credits — block the turn and let the UI surface the upgrade CTA.
    // Gate on SPENDABLE, not total balance: an active-sub user who turned
    // auto-spend off has purchased credits that are deliberately held back, so a
    // turn they can't actually pay for must not run (and then debit nothing).
    if ((credits.spendable ?? 0) <= 0) {
      // Held back = they HAVE purchased credits but auto-spend is off, so the turn
      // can't draw from them. That's a toggle away from working, not a purchase.
      const heldBack = (credits.purchasedLeft ?? 0) > 0;
      return new Response(
        JSON.stringify({
          error: "out_of_credits",
          message: "You're out of credits.",
          balance: credits.balance ?? 0,
          plan: credits.plan || "free",
          heldBack,
          purchasedDollars: (credits.purchasedLeft ?? 0) * TOPUP_PER_CREDIT_USD,
        }),
        { status: 402, headers: { "Content-Type": "application/json" } }
      );
    }

    if (convError || !conversation) {
      return new Response(JSON.stringify({ error: "Conversation not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    /**
     * ⚠️ THE STREAM OPENS HERE, BEFORE THE TURN IS PREPARED (2026-10-09). The
     * checks above answer with a status the client acts on (401, 402, 404), so
     * they stay in front. Everything below used to run before the first byte:
     * 16s of silence measured on dev, a frozen placeholder on screen. It now
     * runs inside the open stream and names its parts as it goes. See streamFirst.
     */
    const progress = turnProgress();
    progress.step("Looking over your business...");
    const prepared = (async () => {
      // ── Capture what the owner shared, before any turn can return early ──
      // The first campaign message often carries the ads they want to run, and several
      // turns answer with a card and return without reaching the main path below. Saved
      // here, those assets are still there when research reads the creatives.
      await captureSharedAssets({
        supabase, userId: user.id, conversationId, conversation, mentions, productImages: productImagesFromRequest,
      });

      // Hard-pin to a campaign when asked (Report tab "Chat with Blot" / a recommendation card).
      // pin_campaign_id is an explicit "talk about THIS campaign" request, so re-pin even when the
      // chat is already pinned elsewhere — otherwise a card clicked from a different campaign's
      // report would carry that campaign's focused recommendation into the wrong campaign's context.
      // Mutate the in-memory metadata so this turn grounds correctly, and persist for later turns.
      const persistPin = (campaign_id) => {
        conversation.metadata = { ...(conversation.metadata || {}), campaign_id };
        supabase
          .from("conversations")
          .update({ metadata: conversation.metadata })
          .eq("id", conversationId)
          .then(() => {});
      };
      // The campaign the user is actively LOOKING at this turn (campaigns panel open on a campaign).
      const viewedCampaignId =
        pageContext?.panel === "campaigns" && typeof pageContext?.campaignId === "string" && /^[\w-]+$/.test(pageContext.campaignId)
          ? pageContext.campaignId
          : null;
      if (
        pin_campaign_id
        && /^[\w-]+$/.test(pin_campaign_id)
        && conversation
        && conversation.metadata?.campaign_id !== pin_campaign_id
      ) {
        persistPin(pin_campaign_id);
      } else if (
        conversation?.metadata?.campaign_id
        && viewedCampaignId
        && viewedCampaignId !== conversation.metadata.campaign_id
      ) {
        // Already pinned, but the user navigated to a DIFFERENT campaign — follow the view so the
        // chat grounds on what they're looking at, not the campaign pinned earlier. (Only repoints an
        // existing pin; it never creates one from mere viewing, so the pinned-vs-unpinned path is unchanged.)
        persistPin(viewedCampaignId);
      }

      // Focused LEDGER item — persist across turns. A ledger card (a check / question / manual task)
      // opens chat, but Blot usually needs several follow-up turns before it can record the outcome —
      // by then the per-request id is long gone (only the seeding turn carries it). Mirror the pin:
      // stash it on the conversation so record_analysis_outcome resolves THIS row on a later turn.
      // The tool clears it once it records, so a stale focus can't mis-record a later answer.
      const validLedgerId = ledger_item_id && /^[0-9a-f-]{36}$/i.test(ledger_item_id) ? ledger_item_id : null;
      if (validLedgerId && conversation.metadata?.focus_ledger_item_id !== validLedgerId) {
        conversation.metadata = { ...(conversation.metadata || {}), focus_ledger_item_id: validLedgerId };
        supabase
          .from("conversations")
          .update({ metadata: conversation.metadata })
          .eq("id", conversationId)
          .then(() => {});
      }
      const effectiveLedgerItemId = validLedgerId || conversation.metadata?.focus_ledger_item_id || null;

      // Which button the owner pressed on the report card. Deliberately NOT persisted on the
      // conversation like the ids above: it describes one click, not a standing scope, and carrying
      // it forward would have every later turn in the chat still behaving like a fresh "Next".
      const focusIntent = parseFocusIntent(focus_intent);

      // Campaign-scoped business address from the inline address card. Blot asks
      // for this when it decides a campaign should run on a local radius; the plan
      // handler prefers this over the durable Brand Kit address so a one-off
      // location (a pop-up in another city the user chose NOT to save) still
      // targets correctly. Validate the geocode before trusting it — it round-trips
      // through the client. Mirror the pin: mutate in-memory for THIS turn + persist.
      if (
        campaign_address &&
        typeof campaign_address === "object" &&
        campaign_address.line1 &&
        Number.isFinite(Number(campaign_address.lat)) &&
        Number.isFinite(Number(campaign_address.lng))
      ) {
        const geoAddr = {
          line1: campaign_address.line1 || null,
          line2: campaign_address.line2 || null,
          city: campaign_address.city || null,
          region: campaign_address.region || null,
          postal_code: campaign_address.postal_code || null,
          country: campaign_address.country || null,
          lat: Number(campaign_address.lat),
          lng: Number(campaign_address.lng),
          place_id: campaign_address.place_id || null,
        };
        conversation.metadata = { ...(conversation.metadata || {}), campaign_geo_address: geoAddr };
        supabase
          .from("conversations")
          .update({ metadata: conversation.metadata })
          .eq("id", conversationId)
          .then(() => {});

        // "Save as default" — persist the same geocoded address to the durable Brand
        // Kit business profile so it shows in the Business tab and is reused on future
        // campaigns. Awaited (unlike the conversation write) so it's committed before
        // the client's brand-kit cache revalidates; column mapping mirrors
        // /api/brand-kit's POST handler. Prefer the row with data (last_scraped_at).
        if (save_to_brand_kit) {
          try {
            const { data: bpRow } = await supabase
              .from("business_profiles")
              .select("id")
              .eq("user_id", user.id)
              .order("last_scraped_at", { ascending: false, nullsFirst: false })
              .limit(1)
              .maybeSingle();
            if (bpRow?.id) {
              const { error: addrErr } = await supabase
                .from("business_profiles")
                .update({
                  address_line1: geoAddr.line1,
                  address_line2: geoAddr.line2,
                  city: geoAddr.city,
                  region: geoAddr.region,
                  postal_code: geoAddr.postal_code,
                  country: geoAddr.country,
                  latitude: geoAddr.lat,
                  longitude: geoAddr.lng,
                  place_id: geoAddr.place_id,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", bpRow.id);
            }
          } catch {}
        }
      }

      // Per-conversation ad account. When the user picks an account in the
      // in-chat picker, remember it on the conversation so Blot scopes to it for
      // the rest of this chat instead of re-asking. A fresh pick overrides the
      // stored one; the value is validated since it round-trips through the client.
      const pickedAdAccountId =
        extraMetadata?.selectedAdAccountId && /^[\w-]+$/.test(extraMetadata.selectedAdAccountId)
          ? extraMetadata.selectedAdAccountId
          : null;
      /**
       * ⚠️ And it becomes their default, so the picker is a question asked once rather than
       * once per campaign. Fire and forget: a failed write costs one more picker, never the
       * turn. See rememberDefaultAdAccount.
       */
      if (pickedAdAccountId) {
        rememberDefaultAdAccount({ supabase, userId: user.id, adAccountId: pickedAdAccountId })
          .catch(() => null);
      }
      // Awaited: the campaign step re-reads this row before the turn starts, and a pick
      // still in flight would be read as missing and written over.
      if (
        pickedAdAccountId
        && conversation
        && conversation.metadata?.selected_ad_account_id !== pickedAdAccountId
      ) {
        conversation.metadata = {
          ...(conversation.metadata || {}),
          selected_ad_account_id: pickedAdAccountId,
        };
        await supabase
          .from("conversations")
          .update({ metadata: conversation.metadata })
          .eq("id", conversationId);
      }
      // A fresh pick wins, else the conversation's remembered account, else null
      // (single-account users + the first multi-account turn, which triggers the picker).
      const effectiveAdAccountId =
        pickedAdAccountId || conversation?.metadata?.selected_ad_account_id || null;

      // Who is holding the pen on this chat's campaign, when the turn already knows.
      // The "+ Campaign" modal asks the fork before a chat exists and hands the answer
      // to the first turn; a campaign asked for in chat is recorded as Blot's further
      // down, once the classifier has read the message.
      const pickedBuildMethod =
        extraMetadata?.buildMethod === "blot" || extraMetadata?.buildMethod === "manual"
          ? extraMetadata.buildMethod
          : null;
      if (pickedBuildMethod && conversation) {
        conversation.metadata = {
          ...(conversation.metadata || {}),
          build_method: {
            ...(conversation.metadata?.build_method || {}),
            choice: pickedBuildMethod,
          },
        };
        supabase
          .from("conversations")
          .update({ metadata: conversation.metadata })
          .eq("id", conversationId)
          .then(() => {});
      }

      const campaignIdForRouting = conversation?.metadata?.campaign_id || null;

      // ── Mode classification ──
      // Deterministic overrides skip the classifier:
      //   - campaign_id on conversation metadata → ANALYZE (campaign-pinned route)
      //   - mid-plan lock (working_draft has product but no proposal yet) → PLAN
      // Otherwise call classifyMode. We always run the classifier when no
      // override fires — even on @-product mentions — because the classifier's
      // verdict drives the auto-bootstrap decision below (PLAN intent with no
      // working_draft → runPlanStartTrigger, same as the "Plan" button). The
      // @-mention still nudges the mode hint toward PLAN when the classifier
      // is ambiguous, preserving prior behavior for ask-about-product turns.
      const stratWorkingDraft = conversation?.metadata?.working_draft || null;
      const midPlanLock =
        !!stratWorkingDraft?.user_inputs?.product_id_choice &&
        !stratWorkingDraft?.user_inputs?.proposed_at;
      // A plan already exists in this conversation when one was generated
      // (active_plan_id) OR an intake draft is present. Unlocks the
      // new_campaign_intent discrimination + the deterministic two-button card.
      const hasPlanInConversation =
        !!conversation?.metadata?.active_plan_id || !!stratWorkingDraft;
      const mentionedProductsForRouting = Array.isArray(mentions?.products) ? mentions.products : [];
      const hasProductMention = mentionedProductsForRouting.length > 0;

      // midPlanLock reads the old strategist's working_draft, which the campaign flow never
      // writes. This is the same idea for the flow that replaced it.
      const buildingBeforePlan = !campaignIdForRouting && !hasPlanInConversation
        && (hasCampaignIntent({ conversation }) || !!conversation?.metadata?.[CAMPAIGN_RESEARCH_KEY]);

      // ⚠️ THE BRAND KIT LOADS WHILE THE CLASSIFIER RUNS (speed audit 2026-10-11). Neither needs the
      // other, and they ran one after the other before every turn's first token. A turn that ends
      // early (the new-campaign card) just drops this read.
      const brandLoad = (async () => {
        const [kit, metaRes] = await Promise.all([
          buildBrandKit(supabase, user.id),
          // Canonical resolver — the same one the campaign-actions execute path uses — so the
          // chat read and the Meta write target the identical account. ⚠️ Do not swap in a plain
          // maybeSingle() query here: it returns null when a user has multiple active meta
          // integrations, silently starving tool-time Meta calls (e.g. set_account_spend_cap).
          //
          // ⚠️ THIS CHAT'S ACCOUNT, THEN THE DEFAULT. Every tool's token, account, pixel and
          // currency come from this one row, while research and the strategist already read
          // the chat's pick. Reading the default here instead split one turn across two
          // businesses. A pick that is no longer connected falls back to the default.
          getMetaIntegration(effectiveAdAccountId).then((res) =>
            (res?.integration || !effectiveAdAccountId ? res : getMetaIntegration())),
        ]);
        const [bpAddr, profile] = await Promise.all([
          supabase
            .from("business_profiles")
            .select("address_line1, city, region, latitude, longitude")
            .eq("user_id", user.id)
            .order("last_scraped_at", { ascending: false, nullsFirst: false })
            .limit(1)
            .maybeSingle()
            .then(({ data }) => data, () => null),
          buildBusinessProfile(supabase, user.id, { brandKit: kit, conversationMetadata: conversation?.metadata || {} }),
        ]);
        return { kit, metaRes, bpAddr, profile };
      })();
      brandLoad.catch(() => {});

      let earlyClassification = null;
      let earlyClassifiedMode;
      /**
       * ⚠️ ONLY WHERE NOTHING ELSE IS AT STAKE. With a plan already in this chat or
       * a campaign open beside it, the classifier also answers "is this a NEW
       * campaign?", which a button's intent cannot. Those turns still classify.
       */
      const intentClassification = !hasPlanInConversation && !viewedCampaignId
        ? classificationForIntent(intent)
        : null;
      if (campaignIdForRouting) {
        earlyClassifiedMode = MODES.ANALYZE;
      } else if (midPlanLock) {
        earlyClassifiedMode = MODES.PLAN;
      } else if (buildingBeforePlan) {
        // A campaign build already under way, before any plan exists. The step runBlot derives
        // from the records decides the prompt, model and effort here, so the classifier's verdict
        // changes nothing — and it was a blocking o4-mini call, seconds before every such turn.
        earlyClassifiedMode = MODES.PLAN;
      } else if (intentClassification) {
        earlyClassification = intentClassification;
        earlyClassifiedMode = intentClassification.mode;
      } else {
        // Perf timing (dogfood-only): classifyMode is a blocking pre-flight LLM
        // call that gates first-token on non-pinned turns.
        const tClassify = Date.now();
        earlyClassification = await classifyMode({
          content,
          recentMessages: (history || []).slice(-5),
          metadata: {
            active_plan_id: conversation.metadata?.active_plan_id,
            has_plan_in_conversation: hasPlanInConversation,
            // A campaign open beside the chat. Lets the classifier say whether the ask is about
            // THAT campaign or a new one (new_campaign_intent), which the build-method card needs.
            campaign_on_screen: !!viewedCampaignId,
            plan_status: conversation.metadata?.plan_status,
            campaign_id: conversation.metadata?.campaign_id,
          },
          meter: meterForLLM({ userId: user.id, supabase }, "classify"),
        }).catch(() => null);
        dogfoodLog(`[perf] classifyMode ${Date.now() - tClassify}ms (pre-flight)`);
        // Default to CONVERSE when the classifier's verdict is missing or empty.
        // Don't fall back to PLAN on a bare product mention — a plain @-mention
        // answering "which one?" auto-starting a plan reads as the chat assuming
        // intent the user never stated. Plan intent is LLM-judged via the
        // propose_campaign_start tool, which surfaces an inline button the
        // user clicks to enter the planning flow (human-in-the-loop).
        earlyClassifiedMode = earlyClassification?.mode || MODES.CONVERSE;
      }

      // ── New-campaign-while-a-plan-exists short-circuit ──
      // A plan already lives in this conversation and the classifier judged the
      // user wants a SEPARATE/new campaign (not an edit of the current plan).
      // Surface a deterministic "Edit current plan / Start new campaign" card
      // instead of running runBlot — so the decision never depends on the LLM
      // honoring a prompt guard (which it does not when intake context competes).
      // Skipped mid-intake (midPlanLock) and on campaign-pinned chats so we never
      // interrupt an in-progress flow.
      if (
        hasPlanInConversation &&
        !campaignIdForRouting &&
        !midPlanLock &&
        earlyClassification?.new_campaign_intent === true
      ) {
        const ncEncoder = new TextEncoder();
        const ncStream = new ReadableStream({
          async start(controller) {
            try {
              await runNewCampaignChoiceTrigger({
                controller,
                encoder: ncEncoder,
                supabase,
                userId: user.id,
                conversationId,
                content,
                mentions: mentions || {},
              });
            } catch (err) {
              try {
                controller.enqueue(
                  ncEncoder.encode(`data: ${JSON.stringify({ type: "error", error: err.message })}\n\n`)
                );
                controller.close();
              } catch (_) {}
            }
          },
        });
        return new Response(ncStream, { headers: SSE_HEADERS });
      }

      // ── A campaign asked for in chat is Blot's to build. ──
      // Asking Blot for a campaign IS the answer to "who builds it?", so the chat does
      // not stop to ask. It used to: a two-button card ("Have Blot generate" / "You
      // build the campaign") ran INSTEAD of runBlot and cost a round trip before the
      // work started — and, because it returned early, the turn that carried the ask
      // went unread. The manual builder is still one tap away from "+ Campaign", where
      // the modal asks the fork before a chat exists.
      // Recorded ONCE per conversation, because the intake turns that follow classify as
      // plan intent one after another and must not reset what this chat is about.
      // With a campaign open beside the chat, the words decide: work on THAT campaign is
      // copilot work and is left alone, a new campaign asked for over it is Blot's.
      if (
        startsBlotBuild({
          classifiedMode: earlyClassification?.mode,
          campaignId: campaignIdForRouting,
          midPlanLock,
          hasPlanInConversation,
          campaignOnScreen: !!viewedCampaignId,
          newCampaignIntent: earlyClassification?.new_campaign_intent === true,
          alreadyRecorded: !!conversation?.metadata?.build_method,
          pickedThisTurn: !!pickedBuildMethod,
        })
      ) {
        // `asked_at` keeps its name though nothing asks any more: hasCampaignIntent reads
        // it, and chats started before the fork was removed carry it. One shape, old and new.
        conversation.metadata = {
          ...(conversation.metadata || {}),
          build_method: { asked_at: new Date().toISOString(), choice: "blot" },
        };
        // ⚠️ AWAITED. This is next-turn state, not telemetry: hasCampaignIntent reads
        // build_method to know this chat is building a campaign, and runBlot re-reads
        // the row from the database rather than trusting what is in memory here. A write
        // still in flight is a write the rest of the flow does not see.
        await supabase
          .from("conversations")
          .update({ metadata: conversation.metadata, updated_at: new Date().toISOString() })
          .eq("id", conversationId)
          .eq("user_id", user.id);
      }

      // Normalize image URLs from request
      const imageUrlsForMessage =
        Array.isArray(productImagesFromRequest) && productImagesFromRequest.length > 0
          ? productImagesFromRequest.filter((p) => p?.url).map((p) => p.url)
          : Array.isArray(imageUrls)
            ? imageUrls
            : [];

      // The subset of those that are competitor/reference ads, flagged by the
      // composer (see buildProductImages). Persisted alongside image_urls below.
      const referenceImageUrls = (Array.isArray(productImagesFromRequest) ? productImagesFromRequest : [])
        .filter((p) => p?.url && p.isReference)
        .map((p) => p.url);

      /**
       * What the owner CALLS each of those images — the `#token` they typed, index
       * for index with image_urls.
       *
       * ⚠️ WITHOUT THIS A SHARED IMAGE HAS NO NAME ONCE THE TURN IS OVER. The url
       * is a 200-char signed string nobody can say out loud, and the position
       * ("image 2") restarts on every message, so "the first one I sent" pointed at
       * nothing resolvable. The name is the handle both the owner and Blot use to
       * mean one particular picture for the life of the conversation — see
       * buildImageManifest.
       */
      const imageNamesForMessage =
        Array.isArray(productImagesFromRequest) && productImagesFromRequest.length > 0
          ? productImagesFromRequest.filter((p) => p?.url).map((p) => p?.imageName || "image")
          : [];

      // Kick off title generation early (runs concurrently with stream)
      const shouldGenerateTitle = !conversation.title && (!history || history.length === 0);
      const titlePromise = shouldGenerateTitle
        ? runWithUsageMeter(meterForLLM({ userId: user.id, supabase }, "titler"), () => generateTitle(content)).catch(() => null)
        : null;

      const campaignId = conversation.metadata?.campaign_id;
      const notificationCtx = conversation.metadata?.notification_context || null;
      // Every turn flows into runBlot, which composes its own prompt via buildSimplePrompt and
      // grounds on structured context blocks (brandContext / knowledgeBlocks / campaignContext).
      let brandKit = null;
      let businessProfile = null;
      let needsExtendedThinking = false;
      let needsHelpResponse = false;
      let classifiedMode = earlyClassifiedMode;
      let metaIntegration = null;
      let brandContextForUnified = "";
      let knowledgeBlocksForUnified = "";

      // Load brandKit + meta integration unconditionally — both dispatch paths
      // (campaign-pinned analyst and unified Blot) consume them. Skipping this for
      // either path leaves brandKit null and businessContext empty, and Blot reads
      // that as "no brand kit on file" rather than as a load that didn't happen.
      {
        progress.step("Pulling up your brand kit...");
        const { kit, metaRes, bpAddr, profile } = await brandLoad;
        brandKit = kit;
        metaIntegration = metaRes?.integration || null;
        // One source: Business Context, the facts the ad writer reads too (businessContext.js).
        brandContextForUnified = await loadBusinessContext({ supabase, kit });
        // Surface whether a geocoded business address is on file, so Blot can DECIDE
        // geo (local radius vs national) and know whether it must ask for one via
        // the address card. Blot passes the geo decision to the plan; the plan
        // resolves the address server-side. A one-off address the user confirmed on
        // the card this conversation counts as on-file for the decision.
        try {
          const convAddr = conversation?.metadata?.campaign_geo_address || null;
          // A REAL address = a street/city line AND coords. Coords alone can be
          // orphaned leftovers from a removed address; treating those as "on file"
          // would let Blot build a local plan on a location the user cleared.
          const hasProfileGeo =
            bpAddr && (bpAddr.address_line1 || bpAddr.city) &&
            Number.isFinite(Number(bpAddr.latitude)) && Number.isFinite(Number(bpAddr.longitude));
          const place = convAddr
            ? [convAddr.city, convAddr.region].filter(Boolean).join(", ")
            : hasProfileGeo
              ? [bpAddr.city, bpAddr.region].filter(Boolean).join(", ")
              : null;
          brandContextForUnified =
            (brandContextForUnified || "") +
            (convAddr || hasProfileGeo
              ? `\nBusiness address on file${place ? `: ${place}` : ""} — for a local business, pass geo_scope "local" with a radius and the plan targets it.`
              : `\nBusiness address: NONE on file — if this is a local business, call request_business_address for the address card before building a local radius.`);
        } catch {
          /* non-fatal — Blot falls back to its general geo guidance */
        }
        businessProfile = profile;
      }

      if (campaignId) {
        // ── Campaign-pinned chat ──
        // Pinned campaigns always analyze. runBlot composes the analyst persona (the analyze-mode
        // discipline block) and grounds on the breakdown-rich analyst context built at dispatch.
        classifiedMode = MODES.ANALYZE;
      } else {
        // ── Unified Blot agent assembly ──
        // Reuse the earlier classifyMode result; no second LLM call needed.
        const classification = earlyClassification || {
          mode: earlyClassifiedMode,
          knowledge_topics: [],
          needs_extended_thinking: false,
          needs_data_consult: false,
          needs_help_response: false,
          discovery: null,
        };

        // Classification-derived flags (brandKit + metaIntegration are
        // already loaded above, unconditionally for both dispatch paths).
        needsExtendedThinking = classification.needs_extended_thinking || false;
        needsHelpResponse = classification.needs_help_response || false;
        refreshBenchmarksIfStale(supabase, user.id).catch(() => {});

        // Knowledge block injection from classifier topics
        const businessModel = inferBusinessModel(brandKit);
        for (const topic of classification.knowledge_topics || []) {
          const block = getKnowledgeBlockForTopic(topic, { businessModel });
          if (block) {
            knowledgeBlocksForUnified += `\n${block}`;
          }
        }

        // Campaign selection → open the report panel; do NOT auto-run the analysis.
        // The client opens the campaign's panel to the "Blot's Analysis" tab. Blot's
        // only job this turn is a one-line pointer to the Analyze/Reanalyze button —
        // running the report is the user's call. "Reanalyze" iff a prior analysis
        // (a campaign_health_scores row) already exists for this campaign.
        if (extraMetadata?.selectedCampaignId && !extraMetadata?.selectedIntent) {
          const pickedCid = /^[\w-]+$/.test(extraMetadata.selectedCampaignId)
            ? extraMetadata.selectedCampaignId
            : null;
          let hasPriorAnalysis = false;
          if (pickedCid) {
            const { data: priorHealth } = await supabase
              .from("campaign_health_scores")
              .select("id")
              .eq("user_id", user.id)
              .eq("campaign_id", pickedCid)
              .limit(1)
              .maybeSingle();
            hasPriorAnalysis = !!priorHealth;
          }
          const btn = hasPriorAnalysis ? "Reanalyze" : "Analyze";
          knowledgeBlocksForUnified += `\n\n[CAMPAIGN OPENED — DO NOT ANALYZE] The user picked a campaign to look at; its panel is now open to the "Blot's Analysis" tab. Do NOT call analyze_ad_performance, list_campaigns, or any analysis/data tool this turn — running the analysis is the user's call, made with the button in the panel. Reply in ONE short, plain sentence telling them to click **${btn}** in the top right to ${hasPriorAnalysis ? "refresh your read of this campaign" : "get your read of this campaign"}. No preamble, no metrics, no analysis.`;
        }

        // Ad account selection directive (analyze mode + account picker handoff).
        // The user tapped an account in the in-chat picker; list_campaigns reads
        // the chosen account from ctx and scopes to it — just point the AI at it.
        if (classifiedMode === MODES.ANALYZE && pickedAdAccountId) {
          knowledgeBlocksForUnified += `\n\n[AD ACCOUNT SELECTED] The user picked ad account ${pickedAdAccountId}. Call list_campaigns to show that account's campaigns. Do NOT ask which account again.`;
        }
      }

      // ── Notification → chat directive ──
      // Clicking a proactive notification opens this chat with the recommendation in metadata.
      // Inject the situation + a tool-forcing directive so Blot surfaces the approval card
      // immediately instead of paraphrasing.
      if (notificationCtx) {
        const nc = typeof notificationCtx === "string" ? { title: notificationCtx } : notificationCtx;
        // Notifications are severe warnings only (a campaign stopped delivering,
        // spending with no conversions, an account/ad issue). Surface the exact
        // condition that fired — trigger_key + observed value when present — so Blot
        // explains THIS problem and what to check, grounded on the campaign data.
        const triggerLine = nc.trigger_key
          ? `\nCondition: ${nc.trigger_key}${nc.observed != null ? ` (observed: ${nc.observed})` : ""}`
          : "";
        knowledgeBlocksForUnified +=
          `\n\n[NOTIFICATION CONTEXT]\nThe user opened this chat from a notification.\nType: ${nc.type || "unknown"}\nTitle: ${nc.title}\nDetails: ${nc.body || "None"}${triggerLine}\nRespond with specific, actionable advice for this situation. Do not ask what they need help with.${buildNotificationToolDirective(nc.type)}`;
      }

      // ── Focused recommendation → chat ──
      // The owner clicked a specific move on the report ("Next"/"Ask Blot"). Look up the exact
      // recommendation and tell the analyst to work THAT move — precise entity + the analysis's own
      // reasoning — so it offers the move and runs the right tool on consent instead of guessing from
      // prose. The budget setup + current_budget_cents are already in the pinned campaign context.
      if (focus_recommendation_id && /^[0-9a-f-]{36}$/i.test(focus_recommendation_id)) {
        const { data: rec } = await supabase
          .from("lifecycle_actions")
          .select("action_type, entity_type, entity_id, reasoning, signal_data, proposed_value, status, executed_at, campaign_id, priority_rank")
          .eq("id", focus_recommendation_id)
          .eq("user_id", user.id)
          .maybeSingle();
        if (rec) {
          const sd = rec.signal_data || {};
          const move = sd.title || rec.action_type;
          /**
           * ⚠️ A linked move must reach chat whole, or the card's promise breaks here.
           * The report renders a group as one decision ("both steps go together"), and the
           * owner presses Next on it — but this block loads exactly one row, so without the
           * siblings Blot would run the one step it was handed, say it was done, and leave
           * the campaign in the half-applied state the grouping exists to prevent. Load the
           * rest of the group and hand Blot the sequence.
           *
           * Steps already executed are loaded too and marked, because the owner may be
           * returning to finish a partly-done group and re-running step one would be a
           * second live change to their account.
           */
          let groupSteps = [];
          if (sd.group_id) {
            const { data: siblings } = await supabase
              .from("lifecycle_actions")
              .select("action_type, entity_type, entity_id, reasoning, signal_data, proposed_value, status, priority_rank")
              .eq("user_id", user.id)
              .eq("campaign_id", rec.campaign_id)
              .in("status", ["pending", "executed"])
              .neq("id", focus_recommendation_id);
            groupSteps = collectGroupSteps(rec, siblings);
          }
          if (rec.status === "executed") {
            // The owner is following up on a move they ALREADY approved + executed. Don't re-propose it.
            // Describe WHEN relatively (elapsed time is timezone-agnostic) — never slice the UTC
            // timestamp into a date, which reads a day off in the owner's local zone and made Blot
            // say "yesterday" for a move that just executed.
            const whenStr = rec.executed_at ? `, executed ${relativeTime(rec.executed_at)}` : "";
            knowledgeBlocksForUnified +=
              `\n\n[FOCUSED RECOMMENDATION — ALREADY DONE]\n`
              + `The owner is following up on a recommendation they ALREADY approved and executed: ${move} (${rec.action_type}) on ${rec.entity_type}${rec.entity_id ? ` (${rec.entity_id})` : ""}${whenStr}. Use that timing as authoritative — do not infer a different date. `
              + `Do NOT re-propose or re-run it. Speak to how it's tracking since (use the campaign data + any monitoring above), what to watch over the next few days, and the next move only if the data calls for one.`;
          } else if (rec.status === "dismissed") {
            // The owner is reopening a move they DISMISSED ("Not now"). Don't re-pitch it as new —
            // acknowledge they passed on it, explain it, and (only on their say-so) restore it via
            // restore_recommendation before working it. dismissed_at lives in signal_data (no schema
            // change); describe WHEN relatively so the owner's local zone never reads a day off.
            const whenStr = sd.dismissed_at ? ` ${relativeTime(sd.dismissed_at)}` : " earlier";
            const entityRef = `${rec.entity_type}${rec.entity_id ? ` ${rec.entity_id}` : ""}`;
            knowledgeBlocksForUnified +=
              `\n\n[FOCUSED RECOMMENDATION — PREVIOUSLY DISMISSED]\n`
              + `The owner is reopening a recommendation they DISMISSED${whenStr}. Work THIS move with them, but lead by acknowledging they passed on it before — do NOT re-pitch it as brand new:\n`
              + `- Move: ${move} (${rec.action_type})\n`
              + `- Applies to: ${rec.entity_type}${rec.entity_id ? ` (${rec.entity_id})` : ""}\n`
              + `- Why, from your own analysis: ${rec.reasoning || "see the analysis above"}`
              + (sd.goal ? `\n- Goal: ${sd.goal}` : "")
              + `\nOpen by noting they dismissed this${whenStr}, then talk it through like a sharp analyst — lead with the answer and ground it in THIS campaign's real numbers (the metric that drove the call, which way it's trending, what it means in dollars or customers). Show the evidence, don't assert it. This turn is explain-and-discuss ONLY: do NOT call any action tool and do NOT surface a card. The move is OFF their active list because they dismissed it. ONLY if they say they want to act on it after all, FIRST call restore_recommendation (it takes no arguments and acts on this exact card) to put it back on their recommended moves, THEN continue the normal flow — confirm the move and run it on their explicit go-ahead, for that exact entity (${entityRef}). If they're still not interested, leave it dismissed. Never restore silently or without their go-ahead. Do NOT re-run the report.`;
          } else {
            // How Blot executes this exact lever in chat comes from the registry (single source of
            // truth), so each verb steers to the right tool: budget moves → scale_budget, kill_ad/
            // kill_adset → pause_entity. A lever with no `chat` entry isn't executable from chat yet
            // (advisory levers like promote_winner) — guide the owner, don't fake an approval card.
            const chat = getLever(rec.action_type)?.chat;
            const entityRef = `${rec.entity_type}${rec.entity_id ? ` ${rec.entity_id}` : ""}`;
            // chat.tool present = one-shot (call that tool). Absent but chat.how present = an
            // orchestrated move (e.g. creative refresh) Blot runs with the tools it has.
            const doStep = chat?.tool ? `call the ${chat.tool} tool to ${chat.how}` : chat?.how;
            const groundingSteer =
              " Ground it in THIS ad's real numbers — pull the specific figures from your analysis that drove the call (the metric that's off, which way it's trending, how it compares to healthy) and tie each to what it means for their results in dollars or customers. Show the evidence, don't gesture at it: 'frequency hit 3.1 and your cost per lead climbed from $5.10 to $7.57 this week' earns the move, 'the creative is fatiguing' just asserts it. This is steering, not a script — pick the numbers that actually matter for THIS move and say them in your own voice, however the explanation naturally flows.";
            // "Next" means they are past deciding. Sending them the explain-and-ask directive spends
            // a turn re-selling a move they just accepted, and ends on "want me to set it up?" when
            // that is the exact thing they clicked to say. The approval card the tool surfaces IS
            // the consent step, so going straight to it loses no human-in-the-loop gate: nothing
            // reaches Meta until they approve that card.
            const proceedLine = chat
              ? `\nThe owner pressed "Next" on this move, so they are ready to do it. Do NOT re-explain it or ask whether they want it. ${doStep ? `${doStep.charAt(0).toUpperCase()}${doStep.slice(1)}` : "Set it up"}, for that exact entity (${entityRef}), and let the approval card carry the details. That card is where they confirm, so do not ask a separate yes/no question before it. Say in one or two sentences what you are setting up and the one number that matters, then surface it. Never ask which campaign or entity; it is this one. Do NOT re-run the report.`
              : `\nThe owner pressed "Next" on this move, so they are ready to act. There is no one-click approval for this one, so give them the shortest real path: what to change, where, and what you will watch afterwards. Do what you can with the tools you have (for example, scaling the budget so Meta concentrates spend on the winner) and say plainly which step has to happen outside Blot. Never claim THIS move ran or was set up for their approval. Do NOT re-run the report.`;
            const explainLine = chat
              ? `\nThe owner clicked to UNDERSTAND this move, not to run it. Talk it through the way a sharp analyst would in chat: lead with the answer, and let the shape of the reply fit the move, not a fixed template.${groundingSteer} Give them enough to decide — what it changes, why these numbers call for it, and the one tradeoff worth knowing. This turn is explain-and-discuss ONLY: do NOT call any action tool, do NOT generate or build anything (no images, no creative, no copy to ship), and do NOT surface a card. Generating a creative counts as building — it waits for their go-ahead, it is not part of explaining. End by asking if they want you to set it up. ONLY after they clearly say yes in a later message do you ${doStep}, for that exact entity (${entityRef}). Never ask which campaign or entity; it is this one. Do NOT re-run the report.`
              : `\nThe owner clicked to UNDERSTAND this move. Talk it through like a sharp analyst in chat — lead with the answer.${groundingSteer} Cover what it would change, why these numbers call for it, and the tradeoff. This is an insight, not a one-click action — there is no one-click approval step for it. If they want to act, help with the tools you do have (for example, scaling the budget so Meta concentrates spend on the winner), and say plainly when a step has to happen outside Blot. Never claim THIS move ran or was set up for their approval. Do NOT re-run the report.`;
            // Unknown intent keeps the explain directive: it is the safe half, since it never
            // reaches for a tool on its own.
            const execLine = focusIntent === "proceed" ? proceedLine : explainLine;
            // A linked group replaces the single-move header with the whole sequence. The
            // exec directive below is unchanged: it still describes HOW a lever runs in chat,
            // which is per-step, and each step still surfaces its own approval card.
            const groupLine = buildLinkedStepsDirective(groupSteps);
            // LEGACY CARDS ONLY. Analyses before 2026-10-28 kept a creative move that named no ad set
            // at campaign level with this flag. New ones always name it (placeCreative), but a
            // flagged card can still be open on a board, so the "never ask which entity" rule
            // below is lifted for exactly this one fact on those.
            const adSetChoiceLine = sd.needs_adset_choice
              ? `\n⚠️ This move does not name an ad set yet, and this campaign has more than one. That single fact is the only thing missing, so settle it before you build: say which ad set you would put it in and why, from the campaign data above, and let them confirm or pick another. Do NOT ask which campaign — it is this one — and do NOT guess the ad set silently.`
              : "";
            knowledgeBlocksForUnified +=
              `\n\n[FOCUSED RECOMMENDATION]\n`
              + `The owner opened this chat by clicking a specific recommendation on the campaign report. Work THIS move with them:\n`
              + groupLine
              + `- Move: ${move} (${rec.action_type})\n`
              + decidedChangeLines(rec.proposed_value, rec.action_type)
              + cautionLines(sd.cautions)
              + `- Applies to: ${rec.entity_type}${rec.entity_id ? ` (${rec.entity_id})` : ""}${adSetChoiceLine}\n`
              + `- Why, from your own analysis: ${rec.reasoning || "see the analysis above"}`
              + (sd.goal ? `\n- Goal: ${sd.goal}` : "")
              + execLine;
          }
        }
      }

      // ── Focused ledger item → chat ──
      // The owner clicked "Next" or "Ask Blot" on a report INFO card (a check, a question, or a
      // manual task). Inject its context so the analyst opens by explaining exactly what it needs and
      // why it matters for the campaign — and can COMPLETE it right here (answer + record on consent),
      // so the owner never has to bounce back to a button. Same id whether they clicked Next or Ask
      // Blot (the seed text sets the tone); this directive supports both understanding and acting.
      if (ledger_item_id && /^[0-9a-f-]{36}$/i.test(ledger_item_id)) {
        const { data: li } = await supabase
          .from("analysis_ledger")
          .select("kind, title, detail, status, answer_text, monitor_note, signal_data")
          .eq("id", ledger_item_id)
          .eq("user_id", user.id)
          .maybeSingle();
        if (li) {
          const sd = li.signal_data || {};
          /**
           * The page read this card came out of.
           *
           * ⚠️ Without it, Blot discusses a page fix from its title. "Put the price above the fold" is
           * all the card carries, so asked "why does that matter?" the only honest answer is generic
           * — and the tempting one is invented page detail stated with the report's authority. The
           * analyzer stamps `page_audit_id` on exactly the cards that came out of a read, so this
           * loads the findings themselves.
           *
           * ⚠️ Only with an id. assembleLandingContext falls back to the owner's most RECENT audit
           * when given none — correct in the panel, where they are looking at it, and wrong here: it
           * would attach an unrelated page's findings to a card that is not about a page at all.
           */
          const pageRead = sd.page_audit_id
            ? await assembleLandingContext(supabase, user.id, sd.page_audit_id, { onScreen: false })
            : "";
          const pageLine = sd.page_url ? `- The page it is about: ${sd.page_url}\n` : "";
          if (li.status === "answered" || li.status === "completed") {
            knowledgeBlocksForUnified +=
              `\n\n[FOCUSED CHECK — ALREADY HANDLED]\n`
              + `The owner is following up on a ${li.kind} they already handled: "${li.title}"${li.answer_text ? ` (they said: ${li.answer_text})` : ""}${li.monitor_note ? `, monitoring ${li.monitor_note}` : ""}. Do NOT re-ask it. Speak to what it means for the campaign now and what to watch. If it changed the read and they want a fresh one, tell them to hit the **REANALYZE** button.`;
          } else if (li.status === "dismissed") {
            knowledgeBlocksForUnified +=
              `\n\n[FOCUSED CHECK — PREVIOUSLY DISMISSED]\n`
              + `The owner is reopening a ${li.kind} they passed on: "${li.title}". Explain what it is and why it matters, and acknowledge they dismissed it — don't re-pitch it as new. If they now want to handle it, help them do it right here (answer + record on their go-ahead).`;
          } else {
            const kindLine =
              li.kind === "question"
                ? `This is a QUESTION you need answered${sd.fact_key ? ` (it captures ${sd.fact_key})` : ""}. In a sentence or two, say what number you need and why it matters for THIS campaign's economics, grounded in its real figures. If they give it, follow the save flow — restate, ask to save, record on their yes — so they can answer right here, no button needed.`
                : li.kind === "manual_task"
                  ? `This is a MANUAL TASK the owner does off Meta. Explain the specific change and why it helps${sd.monitor ? `, and that you'll watch ${sd.monitor} after` : ""}. When they report doing it, record it completed on their confirmation. They can handle it from here.`
                  : `This is a CHECK to confirm. Explain what to verify and why it matters for the campaign. When they confirm it, record it on their go-ahead. They can do it right here.`;
            knowledgeBlocksForUnified +=
              `\n\n[FOCUSED CHECK]\n`
              + `The owner opened this info card on the campaign report. Work THIS item with them:\n`
              + `- Item: "${li.title}" (${li.kind})\n`
              + pageLine
              + (li.detail ? `- Why it matters: ${li.detail}\n` : "")
              + `${kindLine}\n`
              + focusIntentLine(focusIntent)
              + `Lead with a short, direct answer (a sentence or two, no preamble or scenario math — see HOW YOU SOUND). Do NOT re-run the report — once it's recorded, point them to the **REANALYZE** button.`;
          }
          // After the directive, whatever the card's state: the findings are the same evidence whether
          // the owner is starting this fix, reopening it, or asking how it went.
          if (pageRead) knowledgeBlocksForUnified += `\n\n${pageRead}`;
        }
      }

      // ── Campaign picker → action handoff ──
      // When the user tapped a campaign in the picker (ask_campaign_for_action),
      // the client echoes selectedCampaignId + selectedIntent. Point the AI at
      // the right action tool for this turn. hasCampaignContext is set inside
      // the stream below, driven by the same selectedCampaignId.
      const ACTION_TOOL_FOR_INTENT = {
        pause: "pause_entity",
        resume: "resume_entity",
        scale: "scale_budget",
        duplicate: "duplicate_campaign",
        archive: "archive_entity",
      };
      // The past campaign the owner picked as this plan's comparison. Not an action on that
      // campaign: it is saved for the campaign research, which reads it on this turn.
      if (
        extraMetadata?.selectedCampaignId
        && extraMetadata?.selectedIntent === CAMPAIGN_BASELINE_INTENT
        && /^[\w-]+$/.test(extraMetadata.selectedCampaignId)
        && conversation
      ) {
        conversation.metadata = { ...(conversation.metadata || {}), campaign_baseline_id: extraMetadata.selectedCampaignId };
        await supabase.from("conversations").update({ metadata: conversation.metadata }).eq("id", conversationId);
      }
      if (
        extraMetadata?.selectedCampaignId
        && extraMetadata?.selectedIntent
        && ACTION_TOOL_FOR_INTENT[extraMetadata.selectedIntent]
      ) {
        const tool = ACTION_TOOL_FOR_INTENT[extraMetadata.selectedIntent];
        const actionHandoffDirective = `\n\n[ACTION HANDOFF]\nThe user picked a campaign to ${extraMetadata.selectedIntent}. Call ${tool} against that campaign immediately with the entity context loaded above. Do NOT call ask_campaign_for_action — the picker already ran.`;
        knowledgeBlocksForUnified += actionHandoffDirective;
      }

      // No speculative web search here. Blot's own `web_search` tool is the single
      // path — see the note on webSearchTool.
      // Deterministic multi-action detection — see shared/multiActionDetector.js
      const multiActionDirective = buildMultiActionDirective(content);
      knowledgeBlocksForUnified += multiActionDirective;

      // Run DB operations in parallel: mode metadata update + user message insert + userData fetch
      const existingMeta = conversation?.metadata || {};
      const metaUpdatePromise =
        existingMeta.mode !== classifiedMode
          ? supabase
              .from("conversations")
              .update({
                metadata: { ...existingMeta, mode: classifiedMode },
                updated_at: new Date().toISOString(),
              })
              .eq("id", conversationId)
              .eq("user_id", user.id)
          : Promise.resolve();

      const userMessagePromise = supabase
        .from("chat_messages")
        .insert({
          conversation_id: conversationId,
          role: "user",
          content,
          metadata: {
            mentions,
            ...(imageUrlsForMessage?.length > 0 && { image_urls: imageUrlsForMessage }),
            // Which of those urls are REFERENCE ads (a competitor ad dragged in
            // from Research) rather than the user's own creative. Only the composer
            // knows this, and a later turn needs it: "replicate it exactly" can
            // arrive with two images in play and no other way to tell which is the
            // ad to copy and which is the product to feature.
            ...(referenceImageUrls.length > 0 && { reference_image_urls: referenceImageUrls }),
            // Index-for-index with image_urls. The name is how a later turn refers
            // to this picture; see buildImageManifest.
            ...(imageNamesForMessage.length > 0 && { image_names: imageNamesForMessage }),
            // The auto-fired seed turn on a notification-opened chat is hidden from
            // the transcript (the client filters seed_hidden), so Blot reads as
            // speaking first. Persist the flag so it stays hidden after a reload.
            ...(extraMetadata?.seed_hidden && { seed_hidden: true }),
            // What a button-fired message shows in the user's own bubble, when
            // the text sent to Blot carries instructions nobody would type. The
            // stored `content` is still what Blot read, so the transcript stays
            // honest about the turn it actually ran.
            ...(typeof extraMetadata?.display_text === "string"
              && extraMetadata.display_text.trim()
              && { display_text: extraMetadata.display_text.trim().slice(0, 200) }),
          },
        })
        .select()
        .single();

      const [_, { data: userMessage, error: userMsgError }] = await Promise.all([
        metaUpdatePromise,
        userMessagePromise,
      ]);

      if (userMsgError) {
        return new Response(JSON.stringify({ error: "Failed to save message" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }

      // Client-disconnect signal. Next.js aborts request.signal when the browser
      // drops the connection (navigate away, refresh, switch chats, or Stop). Wired
      // into streamText below (via runBlot → chatStreamUnified) so the LLM stops the
      // moment the client leaves instead of running to completion for a reply nobody
      // reads. runBlot still persists whatever streamed before the cut (tagged
      // `stopped`), so a navigate-away never loses the reply — it just stops paying.
      const abortSignal = request.signal;

      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          try {
            // Page context → structured `unified*` blocks passed to buildBlotPrompt as context.
            const VALID_PANELS = ["campaigns", "products", "assets", "canvas", "brandkit", "landing", "plan"];
            // A planId alone is enough to load the plan — the server reads plan_data
            // fresh from the DB below, so we never depend on the client shipping a
            // (possibly stale or not-yet-loaded) plan_data snapshot. This keeps the
            // live plan structure in front of Blot whenever the chat is scoped to a plan.
            const hasPlanContext = pageContext?.planId && /^[\w-]+$/.test(pageContext.planId);
            const hasValidPanel = pageContext?.panel && VALID_PANELS.includes(pageContext.panel);
            const safeContext = hasPlanContext || hasValidPanel ? pageContext : null;
            let activePlan = null;
            let activePlanId = null;
            let activePlanStatus = null;
            let hasCampaignContext = false;
            let pageContextSnapshot = null;
            let unifiedCampaignContext = "";
            // Informational panel context (product/asset catalogs, campaigns/plans list overviews),
            // folded into the prompt knowledge. One string — assemblePanelContext picks the builder.
            let unifiedPanelKnowledge = "";
            // While this chat builds a new campaign, a campaign open in the panel is something Blot
            // can see, not the campaign in play. Every place below that reads the panel's campaignId
            // checks this first.
            const buildingNewCampaign = chatIsBuildingNewCampaign(conversation);
            if (safeContext) {
              if (hasPlanContext) {
                activePlanId = safeContext.planId;
                // Load plan_data FRESH from the DB by id — the source of truth. The
                // client's plan_data (if any) is only a fallback when the load misses,
                // so a direct UI edit (add / remove / rename ad set) is always
                // reflected, and the block shows even if the client shipped no snapshot.
                const { data: freshPlan } = await supabase
                  .from("campaign_plans")
                  .select("plan_data, status")
                  .eq("user_id", user.id)
                  .eq("id", activePlanId)
                  .maybeSingle();
                activePlan = freshPlan?.plan_data || safeContext.plan_data || null;
                activePlanStatus = freshPlan?.status || null;
              }
              if (hasValidPanel) {
                const safeCid =
                  safeContext.campaignId && /^[\w-]+$/.test(safeContext.campaignId)
                    ? safeContext.campaignId
                    : null;
                const safeAuditId =
                  safeContext.auditId && /^[\w-]+$/.test(safeContext.auditId) ? safeContext.auditId : null;
                const panelResult = await assemblePanelContext({
                  supabase,
                  userId: user.id,
                  panel: safeContext.panel,
                  campaignId: safeCid,
                  auditId: safeAuditId,
                  accessToken: metaIntegration?.access_token || null,
                  adAccountId: metaIntegration?.ad_account_id || null,
                  includeBreakdowns: classifiedMode === MODES.ANALYZE,
                  timeZone,
                });
                if (safeCid && buildingNewCampaign) {
                  // The chip tells the owner Blot can see this campaign, so Blot gets it, as
                  // something to read and answer about. It is not the campaign in play: no
                  // campaign context, no campaign id, so the build keeps its own subject.
                  const name = await resolveCampaignName(supabase, safeCid);
                  unifiedPanelKnowledge = onScreenCampaignNote(name, panelResult.campaignContext);
                  pageContextSnapshot = { panel: safeContext.panel, label: panelResult.snapshot?.label || "Campaign view" };
                } else {
                  unifiedCampaignContext = panelResult.campaignContext;
                  unifiedPanelKnowledge = panelResult.knowledge;
                  hasCampaignContext = panelResult.hasCampaignContext;
                  pageContextSnapshot = panelResult.snapshot;
                }
              }
            }

            // Plan fallback: when the chat is pinned to (or scoped to) a campaign
            // but the client sent no planId, the live plan structure would be
            // missing and Blot would answer setup questions ("how many ad sets?")
            // from stale chat memory. Load the campaign's latest plan so the
            // structure block is always present. For a DRAFT this is the truth; for
            // a LIVE campaign it's the plan of record (the live Meta structure stays
            // the current source). Only runs when no plan was resolved above.
            if (!activePlan) {
              const scopedCampaignId =
                campaignId
                || (!buildingNewCampaign && pageContext?.campaignId && /^[\w-]+$/.test(pageContext.campaignId) ? pageContext.campaignId : null);
              if (scopedCampaignId) {
                const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(scopedCampaignId);
                const { data: scopedCampaign } = isUuid
                  ? await supabase.from("campaigns").select("id").eq("user_id", user.id).eq("id", scopedCampaignId).maybeSingle()
                  : await supabase.from("campaigns").select("id").eq("user_id", user.id).eq("meta_campaign_id", scopedCampaignId).maybeSingle();
                if (scopedCampaign?.id) {
                  const { data: scopedPlan } = await supabase
                    .from("campaign_plans")
                    .select("id, plan_data, status")
                    .eq("user_id", user.id)
                    .eq("campaign_entity_id", scopedCampaign.id)
                    .order("created_at", { ascending: false })
                    .limit(1)
                    .maybeSingle();
                  if (scopedPlan?.plan_data) {
                    activePlan = scopedPlan.plan_data;
                    activePlanId = activePlanId || scopedPlan.id;
                    activePlanStatus = scopedPlan.status || null;
                  }
                }
              }
            }

            // Picker-driven campaign context: when the user tapped a campaign
            // in the action picker, the client echoes selectedCampaignId back.
            // Treat that as an ephemeral "campaign is now in context" signal so
            // the real action tools become available this turn.
            if (
              !hasCampaignContext
              && extraMetadata?.selectedCampaignId
              && extraMetadata?.selectedIntent
              /**
               * ⚠️ Except the planning baseline, which is not a campaign in scope.
               *
               * That picker asks which of their PAST campaigns a plan should be read
               * against. Assembling campaign context for it would set hasCampaignContext,
               * which is the one switch that buys Opus and the deep tier and swings the
               * turn onto the analyst path — so tapping "compare against this one" would
               * abandon the plan and run a report on a dead campaign instead.
               */
              && extraMetadata.selectedIntent !== CAMPAIGN_BASELINE_INTENT
            ) {
              const pickedCid = /^[\w-]+$/.test(extraMetadata.selectedCampaignId)
                ? extraMetadata.selectedCampaignId
                : null;
              if (pickedCid) {
                const campaignCtx = await assembleCampaignContext(
                  supabase,
                  user.id,
                  pickedCid,
                  metaIntegration?.access_token || null,
                  metaIntegration?.ad_account_id || null,
                  { includeBreakdowns: classifiedMode === MODES.ANALYZE, timeZone },
                );
                if (campaignCtx) {
                  hasCampaignContext = true;
                  unifiedCampaignContext = campaignCtx;
                }
              }
            }

            // ── Capture what the owner shared ──
            // Already done before the early returns above; repeated here because the
            // main path is also reached on turns those never see. captureSharedAssets
            // no-ops when nothing is new.
            await captureSharedAssets({
              supabase, userId: user.id, conversationId, conversation, mentions, productImages: productImagesFromRequest,
            });

            // ── Resolve creative-phase context ──
            // Campaign-pinned conversations with a plan in approved or
            // creatives_approved status are in the chat-driven creative editor
            // flow. Those route through runBlot (creative strategist persona,
            // cohort-editing tools) instead of the analyst path. Live/pushed
            // campaigns keep the strict data-grounded analyst persona. Loader
            // returns null when not in creative phase, making this query
            // effectively free on analyst turns.
            //
            // The campaign pin is written onto the conversation the plan was BUILT
            // in. A user who comes back in a different thread and opens the same
            // plan has no pin on the thread they're typing in, so per-ad work there
            // would fall back to the planning persona with no creative tools. The
            // plan panel being open on a campaign WITH an ad focused says exactly
            // the same thing the pin does — "they're working on ad N of this plan"
            // — so accept it too. Deliberately NOT a pin: it lifts the moment they
            // close the panel, where a pin would silently convert a general chat
            // thread into a campaign thread for good.
            const viewedPlanCampaignId =
              !buildingNewCampaign
              // ⚠️ A DRAFT OPENS IN THE "campaigns" PANEL (draft view), not "plan" (live test 2026-10-02):
              // checking "plan" alone left every ad opened on a draft unscoped, so "Regenerate ad" on Ad 7
              // got "Which ad would you like me to regenerate?". A pushed plan loads nothing, so a live
              // campaign's panel still goes to the analyst.
              && (pageContext?.panel === "plan" || pageContext?.panel === "campaigns")
              && typeof pageContext?.campaignId === "string"
              && /^[\w-]+$/.test(pageContext.campaignId)
                ? pageContext.campaignId
                : null;
            const creativePhaseCampaignId = campaignId || viewedPlanCampaignId;
            let creativePhaseContext = null;
            if (creativePhaseCampaignId) {
              try {
                const activeAdIndex = typeof pageContext?.active_ad_index === "number"
                  ? pageContext.active_ad_index
                  : null;
                // The plan is one-shot (campaign → ad sets → ads, all eager-
                // generated), which initializes the cohort phase_state. That would
                // otherwise make the MAIN planning chat drop into the old
                // conversational "let's build ad 1" creative phase right after the
                // plan renders — wrong here. Per-ad editing on the Ads page still
                // uses the creative phase, and those turns carry an active_ad_index,
                // so we only suppress it when no specific ad is in scope (i.e. the
                // general campaign chat).
                const suppressCreativePhase = activeAdIndex === null;
                creativePhaseContext = suppressCreativePhase ? null : await loadCreativePhaseContext({
                  supabase,
                  userId: user.id,
                  campaignId: creativePhaseCampaignId,
                  brandKit,
                  activeAdIndex,
                  // Live set of every image shared in this conversation (kept
                  // current by captureSharedAssets, including uploads).
                  // The loader unions this with the plan's frozen asset_ids so
                  // mid-flow shares get classified + bound too.
                  sharedAssetIds: conversation?.metadata?.working_draft?.user_inputs?.asset_ids || [],
                });
              } catch {}
            }
            const inCreativePhase = !!creativePhaseContext;

            // In creative phase, override the analyze label that classifyMode
            // forces when campaign_id is set on conversation metadata. The
            // override is right for live campaigns (analyst persona) but wrong
            // for the chat-driven creative editor — Blot is BUILDING ads, not
            // analyzing them. Show "Building ads" instead.
            if (inCreativePhase) {
              classifiedMode = MODES.BUILD;
            }

            // ── Final dispatch ──
            // Every turn runs through runBlot. A pinned campaign (not in creative phase) analyzes:
            // build the analyst's FULL post-launch context (live Meta structure + breakdowns + health
            // + the plan + change/decision ledger) here so nothing earlier can overwrite it, and force
            // analyze mode so the analyst-discipline block fires.
            {
              const unifiedKnowledge =
                knowledgeBlocksForUnified
                + (unifiedPanelKnowledge ? `\n\n${unifiedPanelKnowledge}` : "");

              let blotCampaignContext = unifiedCampaignContext;
              let blotHasCampaignContext = hasCampaignContext;
              let blotMode = classifiedMode;
              if (campaignId && !inCreativePhase) {
                const { campaignContext: analystContext } = await buildCampaignAnalystContext({
                  supabase,
                  userId: user.id,
                  campaignId,
                });
                blotCampaignContext = analystContext;
                blotHasCampaignContext = true;
                blotMode = MODES.ANALYZE;
              }

              // ── Campaign-swap boundary (covers BOTH entry modes) ──
              // The campaign in context this turn: the pin wins (analyst path), else the open panel
              // (chatScope → pageContextSnapshot). If it changed from the last turn, the chat history
              // above is about a DIFFERENT campaign — prepend a hard boundary so Blot grounds only on
              // the new campaign and never bleeds the prior one's ads/numbers in. Covers the report
              // "Chat with Blot" pin AND the panel-scoped case (open A, close, open B in one thread).
              // The active campaign is stamped on this turn's assistant message (below) so the next
              // turn can compare; a first swap right after deploy simply no-ops (self-heals).
              const activeCampaignId = (campaignId && !inCreativePhase)
                ? campaignId
                : (pageContextSnapshot?.campaignId || null);
              if (activeCampaignId && conversationId) {
                const { data: prevAssistant } = await supabase
                  .from("chat_messages")
                  .select("metadata")
                  .eq("conversation_id", conversationId)
                  .eq("role", "assistant")
                  .order("created_at", { ascending: false })
                  .limit(1)
                  .maybeSingle();
                const prevActiveCampaignId = prevAssistant?.metadata?.active_campaign_id || null;
                if (prevActiveCampaignId && prevActiveCampaignId !== activeCampaignId) {
                  const boundary = await buildCampaignSwapBoundary(supabase, prevActiveCampaignId, activeCampaignId);
                  if (boundary) {
                    blotCampaignContext = boundary + (blotCampaignContext || "");
                    blotHasCampaignContext = true;
                  }
                }
              }

              // ── Fresh-chat nudge (breadth, not length) ──
              // A thread that has juggled many campaigns is expensive (whole history re-sent each turn)
              // and hard to navigate — even though the swap boundary keeps it correct. When it's spanned
              // 3+ distinct campaigns AND run long, offer a fresh chat focused on the current campaign.
              // Because the analysis (fact sheet, read, plan, ledger) is persisted, the new chat inherits
              // full grounding — no continuity lost. Deterministic + free: distinct campaigns come from
              // the active_campaign_id stamps already on prior assistant messages. Debounced by breadth so
              // it fires once at 3, and again only if the thread keeps sprawling — never every turn, never
              // on a long single-campaign deep-dive.
              let newChatNudge = null;
              {
                const { distinctCampaigns, shouldNudge } = evaluateFreshChatNudge({
                  history: history || [],
                  activeCampaignId,
                  shownAtBreadth: conversation.metadata?.new_chat_nudge_shown_at_breadth || 0,
                });
                if (shouldNudge) {
                  const label = await resolveCampaignName(supabase, activeCampaignId);
                  newChatNudge = { campaign_count: distinctCampaigns, campaign_id: activeCampaignId, campaign_label: label };
                  // Debounce: remember the breadth we nudged at so we don't re-ask until a NEW campaign
                  // enters the thread. Fire-and-forget; a failed write just means one extra nudge later.
                  conversation.metadata = { ...(conversation.metadata || {}), new_chat_nudge_shown_at_breadth: distinctCampaigns };
                  supabase
                    .from("conversations")
                    .update({ metadata: conversation.metadata })
                    .eq("id", conversationId)
                    .then(() => {});
                }
              }

              dogfoodLog(`[perf] route → runBlot ${Date.now() - requestStarted}ms`);
              await runBlot({
                controller,
                encoder,
                userMessage,
                userMessageContent: content,
                history: history || [],
                brandKit,
                businessProfile,
                supabase,
                userId: user.id,
                conversationId,
                conversation,
                userEmail: user.email,
                mode: blotMode,
                mentions: mentions || null,
                campaignContext: blotCampaignContext,
                businessContext: brandContextForUnified,
                knowledgeBlocks: unifiedKnowledge,
                panel: safeContext?.panel || null,
                panelExtras: "",
                activeCampaignId,
                newChatNudge,
                hasCampaignContext: blotHasCampaignContext,
                metaAccessToken: metaIntegration?.access_token || null,
                pixelId: metaIntegration?.metadata?.pixel_id || null,
                adAccountId: metaIntegration?.ad_account_id || null,
                selectedAdAccountId: effectiveAdAccountId,
                // The unit every Meta figure a tool reports back is in. Meta bills
                // each ad account in its own currency, so without this the tools
                // narrated a EUR account's spend in dollars. One line here reaches
                // every analyst tool, runBlot, and buildSimpleTools.
                adCurrency: getAdCurrency(metaIntegration),
                // Meta reports the ad account's timezone; for a brand-new signup with
                // no address and no plan it is the only clue to which country this
                // business advertises in. See marketProfile.countryFromTimezone.
                adTimezone: metaIntegration?.metadata?.ad_account_timezone || null,
                activePlan,
                activePlanId,
                // "pushed" = launched to Meta → live; anything else is a draft still
                // being planned. Drives the lifecycle stage in the plan structure block
                // (no learning-phase advice on a draft).
                activePlanIsLive: activePlanStatus === "pushed",
                activePlanStatus,
                pageContextSnapshot,
                needsExtendedThinking,
                model: model || null,
                imageModel: imageModel || null,
                creativePhase: creativePhaseContext,
                imageUrls: imageUrlsForMessage || [],
                productImages: productImagesFromRequest || [],
                timeZone,
                // The exact report card the owner opened ("Ask Blot"). Lets the restore_recommendation
                // tool act on THIS recommendation without the LLM ever handling the raw id.
                focusRecommendationId:
                  focus_recommendation_id && /^[0-9a-f-]{36}$/i.test(focus_recommendation_id)
                    ? focus_recommendation_id
                    : null,
                ledgerItemId: effectiveLedgerItemId,
                abortSignal,
              });
              dogfoodLog(`[perf] route runBlot done ${Date.now() - requestStarted}ms`);
            }

            // Save title generated concurrently with the stream
            if (titlePromise) {
              const title = await titlePromise;
              if (title) {
                await supabase.from("conversations").update({ title }).eq("id", conversationId);
              }
            }
          } catch (error) {
            try {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ type: "error", error: error.message })}\n\n`)
              );
              controller.close();
            } catch (_) {}
          }
        },
      });

      return new Response(stream, { headers: SSE_HEADERS });
    })();
    return streamFirst(prepared, progress, SSE_HEADERS);
  } catch (error) {
    return new Response(
      JSON.stringify({ error: "Failed to process message", details: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
