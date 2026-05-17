/**
 * Streaming Chat API Route
 * POST /api/chat/stream - Send a message and stream AI response via SSE
 * Thin wrapper: auth, validation, load context, then delegate to streamHandler.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { buildCampaignAnalystPrompt, generateTitle } from "@/lib/ai";
import { checkUserDailyLimit } from "@/lib/utils/rateLimit";
import { fetchUserData, formatBrandKitAsContext } from "@/services/data-context";
import { fetchCampaignContext } from "@/services/meta";
import {
  buildCampaignContext,
  assembleCampaignContext,
} from "@/services/analysis/buildCampaignContext";
import { assembleProductContext } from "@/services/analysis/assembleProductContext";
import { buildBrandKit } from "@/lib/brand";
import {
  buildBusinessProfile,
  requiresNicheConfirmation,
} from "@/lib/ads/business/BusinessProfile";
import { refreshBenchmarksIfStale } from "@/lib/ads/business/benchmarkRefresh";
import { fetchWebSearchResults } from "@/lib/ai/shared/webSearch";
import { runStreamController } from "./streamHandler";
import { runStrategist } from "@/lib/ai/agents/strategist/runStrategist";
import { classifyMode } from "@/lib/ai/classification/classifyMode";
import { buildUnifiedPrompt } from "@/lib/ai/prompts/buildUnifiedPrompt";
import { getKnowledgeBlockForTopic } from "@/lib/ads/business/knowledgeBlocks";
import { MODES } from "@/lib/ai/classification/modeConstants";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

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
  return `\n\nACTION REQUIRED: Call ${toolName} IMMEDIATELY with entity_type="${entity_type}" and entity_id="${entity_id}". The user clicked the notification to review this exact recommendation — surface the approval card first, then let them decide. Do NOT ask "what would you like to do" or paraphrase — call the tool first.`;
}

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
};

export async function POST(request) {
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
      extraMetadata,
      pageContext,
      // Synthetic-trigger signal — set by StrategistCardShell after a
      // successful intake-submit. Routes this turn to runSyntheticTrigger
      // (deterministic, no conversational LLM) instead of runStrategist.
      // See src/lib/ai/agents/strategist/syntheticTrigger/.
      source,
      card_type,
      // Wizard batch counterpart — StrategistWizardCard sends an ordered
      // array of card_types after /api/strategist/intake-submit-wizard.
      // The last entry is the "I just finished this" signal for next-gap
      // surfacing in runSyntheticTrigger.
      card_types,
    } = await request.json();
    if (!conversationId || !content) {
      return new Response(JSON.stringify({ error: "conversationId and content are required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Parallelize rate limit + conversation + history fetches (saves ~200-300ms)
    const [userLimit, { data: conversation, error: convError }, { data: history }] =
      await Promise.all([
        checkUserDailyLimit(user.id, supabase),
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

    if (!userLimit.allowed) {
      return new Response(
        JSON.stringify({
          error: "daily_limit_reached",
          message: `You've used ${userLimit.used.toLocaleString()} of your ${userLimit.cap.toLocaleString()} daily tokens.`,
          used: userLimit.used,
          cap: userLimit.cap,
          plan: userLimit.plan,
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      );
    }

    if (convError || !conversation) {
      return new Response(JSON.stringify({ error: "Conversation not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    // ── Classify intent first ──
    // The strategist agent owns all plan-mode turns (campaign creation, plan
    // edits, plan questions). Path A handles ANALYZE (live-campaign Qs +
    // pause/scale/etc.) and CONVERSE (general questions, education, off-topic).
    //
    // Deterministic overrides skip the classifier:
    //   - campaign_id on conversation metadata → ANALYZE
    //   - source: intake-submit + card_type → strategist will handle as
    //     a synthetic trigger (skip classify; it's already plan-mode by design)
    //   - source: intake-submit-wizard + card_types[] → same, wizard batch
    const reqUrl = new URL(request.url);
    const campaignIdForRouting = conversation?.metadata?.campaign_id || null;
    const wizardCardTypes = Array.isArray(card_types) ? card_types.filter(Boolean) : [];
    const effectiveCardType = card_type || wizardCardTypes[wizardCardTypes.length - 1] || null;
    const isIntakeSubmit =
      (source === "intake-submit" && !!card_type) ||
      (source === "intake-submit-wizard" && wizardCardTypes.length > 0);

    let earlyClassification = null;
    let earlyClassifiedMode;
    if (campaignIdForRouting) {
      earlyClassifiedMode = MODES.ANALYZE;
    } else if (isIntakeSubmit) {
      earlyClassifiedMode = MODES.PLAN;
    } else {
      earlyClassification = await classifyMode({
        content,
        recentMessages: (history || []).slice(-5),
        metadata: {
          active_plan_id: conversation.metadata?.active_plan_id,
          plan_status: conversation.metadata?.plan_status,
          campaign_id: conversation.metadata?.campaign_id,
        },
      }).catch(() => null);
      earlyClassifiedMode = earlyClassification?.mode || MODES.CONVERSE;
    }

    // ── Strategist short-circuit (replaces the old ?s=1 toggle) ──
    // All plan-mode turns route here. The strategist owns campaign creation,
    // working_draft state, intake card surface, and plan emission. Path A
    // never sees plan-mode turns after this point.
    if (earlyClassifiedMode === MODES.PLAN) {
      const [stratBrandKit, stratBusinessProfile] = await (async () => {
        const kit = await buildBrandKit(supabase, user.id);
        const profile = await buildBusinessProfile(supabase, user.id, {
          brandKit: kit,
          conversationMetadata: conversation?.metadata || {},
        });
        return [kit, profile];
      })();

      // Persist the user message before streaming so message order stays
      // correct. Pull the full row back via .select().single() so the SSE
      // user_message event carries a real id — frontend uses message.id as
      // a React key when it replaces the optimistic message.
      const { data: stratUserMessage } = await supabase
        .from("chat_messages")
        .insert({
          conversation_id: conversationId,
          role: "user",
          content,
          metadata: { path: "strategist" },
        })
        .select()
        .single();

      // Title generation (parallel with stream). Path A persists title at
      // the end of streamHandler; we mirror that here so strategist convs
      // also get a non-null title — otherwise they show up titleless in the
      // chat library and were previously eligible for the orphan-cleanup
      // sweep at conversation creation time.
      const stratShouldGenerateTitle =
        !conversation.title && (!history || history.length === 0) && !isIntakeSubmit;
      const stratTitlePromise = stratShouldGenerateTitle
        ? generateTitle(content).catch((err) => {
            console.error("[strategist] title gen failed:", err);
            return null;
          })
        : null;
      if (stratTitlePromise) {
        stratTitlePromise.then(async (title) => {
          if (!title) return;
          try {
            await supabase
              .from("conversations")
              .update({ title })
              .eq("id", conversationId)
              .eq("user_id", user.id);
          } catch (e) {
            console.warn("[strategist] title persist failed:", e?.message);
          }
        });
      }

      const stratEncoder = new TextEncoder();

      // Synthetic-trigger short-circuit: when the user message is an
      // intake-submit confirmation receipt (frontend signals via
      // `source: "intake-submit"` + `card_type`, or the wizard equivalent
      // `source: "intake-submit-wizard"` + `card_types[]`), bypass the
      // conversational LLM entirely. runSyntheticTrigger reuses the same
      // state-computation modules but skips the tool-stream that produced
      // the snag/loop bugs. Free-form chat (no source flag) still routes
      // through runStrategist.
      const isSyntheticTrigger = isIntakeSubmit;

      const stratStream = new ReadableStream({
        async start(controller) {
          try {
            if (isSyntheticTrigger) {
              const { runSyntheticTrigger } = await import("@/lib/ai/agents/strategist/syntheticTrigger");
              await runSyntheticTrigger({
                controller,
                encoder: stratEncoder,
                userMessage: stratUserMessage || { id: `temp-${reqUrl}`, role: "user", content },
                userMessageContent: content,
                cardType: effectiveCardType,
                brandKit: stratBrandKit,
                businessProfile: stratBusinessProfile,
                supabase,
                userId: user.id,
                conversationId,
                conversation,
                userEmail: user.email,
                objective: "SALES",
                pageContext: pageContext || null,
                mentions: mentions || {},
              });
              return;
            }
            await runStrategist({
              controller,
              encoder: stratEncoder,
              userMessage: stratUserMessage || { id: `temp-${reqUrl}`, role: "user", content },
              userMessageContent: content,
              history: history || [],
              brandKit: stratBrandKit,
              businessProfile: stratBusinessProfile,
              supabase,
              userId: user.id,
              conversationId,
              conversation,
              userEmail: user.email,
              mode: pageContext?.plan_data ? "analyze" : "plan",
              objective: "SALES",
              plan: pageContext?.plan_data || null,
              planId: pageContext?.planId || null,
              pageContext: pageContext || null,
              mentions: mentions || {},
            });
          } catch (err) {
            console.error("[strategist route] error:", err);
            try {
              controller.enqueue(
                stratEncoder.encode(
                  `data: ${JSON.stringify({ type: "error", error: err.message })}\n\n`
                )
              );
              controller.close();
            } catch (_) {}
          }
        },
      });
      return new Response(stratStream, { headers: SSE_HEADERS });
    }

    // Normalize image URLs from request
    const imageUrlsForMessage =
      Array.isArray(productImagesFromRequest) && productImagesFromRequest.length > 0
        ? productImagesFromRequest.filter((p) => p?.url).map((p) => p.url)
        : Array.isArray(imageUrls)
          ? imageUrls
          : [];

    // Kick off title generation early (runs concurrently with stream)
    const shouldGenerateTitle = !conversation.title && (!history || history.length === 0);
    const titlePromise = shouldGenerateTitle
      ? generateTitle(content).catch((err) => {
          console.error("Title gen failed:", err);
          return null;
        })
      : null;

    const campaignId = conversation.metadata?.campaign_id;
    const notificationCtx = conversation.metadata?.notification_context || null;
    let systemPromptOverride;
    let brandKit = null;
    let businessProfile = null;
    let shouldWebSearch = false;
    let needsExtendedThinking = false;
    let needsDataConsult = false;
    let needsHelpResponse = false;
    let classifiedMode = earlyClassifiedMode;
    let metaIntegration = null;

    if (campaignId) {
      // ── Campaign-specific route (deterministic short-circuit) ──
      const [{ summary }, healthContext] = await Promise.all([
        fetchCampaignContext(campaignId, {}),
        buildCampaignContext(supabase, user.id, campaignId),
      ]);
      systemPromptOverride = buildCampaignAnalystPrompt(summary || "") + (healthContext || "");
      if (notificationCtx) {
        const nc = typeof notificationCtx === "string" ? { title: notificationCtx } : notificationCtx;
        systemPromptOverride = `\n[NOTIFICATION CONTEXT]\nThe user opened this chat from a notification.\nType: ${nc.type || "unknown"}\nTitle: ${nc.title}\nDetails: ${nc.body || "None"}\nRespond with specific, actionable advice for this situation. Do not ask what they need help with.${buildNotificationToolDirective(nc.type)}\n\n` + systemPromptOverride;
      }
      classifiedMode = MODES.ANALYZE;
    } else {
      // Reuse `earlyClassification` from before the strategist routing decision
      // — classifyMode already ran once; no need to call it again.
      const classification = earlyClassification || {
        mode: earlyClassifiedMode,
        knowledge_topics: [],
        needs_web_search: false,
        needs_extended_thinking: false,
        needs_data_consult: false,
        needs_help_response: false,
        discovery: null,
      };

      // ── Brand kit + setup state + Meta creds in parallel ──
      const [
        kit,
        { data: activeIntegrations },
        { count: assetCount },
        { count: campaignCount },
        { data: metaInt },
        { data: productRows, count: productCount },
      ] = await Promise.all([
        buildBrandKit(supabase, user.id),
        supabase
          .from("user_integrations")
          .select("platform")
          .eq("user_id", user.id)
          .eq("is_active", true),
        supabase.from("assets").select("*", { count: "exact", head: true }).eq("user_id", user.id),
        supabase
          .from("campaign_plans")
          .select("*", { count: "exact", head: true })
          .eq("user_id", user.id),
        supabase
          .from("user_integrations")
          .select("access_token, ad_account_id, metadata")
          .eq("user_id", user.id)
          .eq("platform", "meta")
          .eq("is_active", true)
          .not("ad_account_id", "is", null)
          .maybeSingle(),
        supabase
          .from("products")
          .select("id, title", { count: "exact" })
          .eq("user_id", user.id)
          .eq("selected_for_import", true)
          .order("created_at", { ascending: false })
          .limit(4),
      ]);
      metaIntegration = metaInt || null;
      const setupStatus = {
        hasBrandKit: !!kit?.business_name,
        hasMetaConnected: activeIntegrations?.some((i) => i.platform === "meta") || false,
        hasShopifyConnected: activeIntegrations?.some((i) => i.platform === "shopify") || false,
        hasCanvaConnected: activeIntegrations?.some((i) => i.platform === "canva") || false,
        assetCount: assetCount || 0,
        hasCampaigns: (campaignCount || 0) > 0,
        campaignCount: campaignCount || 0,
        productCount: productCount || 0,
        productThumbnails: productRows || [],
        hasPixel: !!metaInt?.metadata?.pixel_id,
      };
      // classifiedMode was already set from earlyClassifiedMode above; the
      // strategist branch returned earlier for PLAN, so here it's ANALYZE or
      // CONVERSE. confirmStartIntake/discoveryData (the old "confirm campaign
      // intent" flow) is dead — strategist owns campaign starts now.
      shouldWebSearch = classification.needs_web_search;
      needsExtendedThinking = classification.needs_extended_thinking || false;
      needsDataConsult = classification.needs_data_consult || false;
      needsHelpResponse = classification.needs_help_response || false;
      brandKit = kit;
      const brandContext = formatBrandKitAsContext(kit);
      refreshBenchmarksIfStale(supabase, user.id).catch(() => {});
      businessProfile = await buildBusinessProfile(supabase, user.id, {
        brandKit: kit,
        conversationMetadata: conversation?.metadata || {},
      });

      const sensitiveNiche = requiresNicheConfirmation(businessProfile?.nicheCategory);
      const intakeState = conversation?.metadata?.intake_state || null;
      systemPromptOverride = buildUnifiedPrompt(classifiedMode, {
        brandContext,
        sensitiveNiche,
        businessProfile: businessProfile || undefined,
        intakeState,
        setupStatus,
        needsDataConsult,
        needsHelpResponse,
        brandKit: kit,
      });

      if (notificationCtx) {
        const nc = typeof notificationCtx === "string" ? { title: notificationCtx } : notificationCtx;
        systemPromptOverride = `\n[NOTIFICATION CONTEXT]\nThe user opened this chat from a notification.\nType: ${nc.type || "unknown"}\nTitle: ${nc.title}\nDetails: ${nc.body || "None"}\nRespond with specific, actionable advice for this situation. Do not ask what they need help with.${buildNotificationToolDirective(nc.type)}\n\n` + systemPromptOverride;
      }

      // Knowledge block injection from classifier topics
      const businessModel = inferBusinessModel(kit);
      for (const topic of classification.knowledge_topics || []) {
        const block = getKnowledgeBlockForTopic(topic, { businessModel });
        if (block) systemPromptOverride += `\n${block}`;
      }

      // ── Inject campaign selection for analyze mode ──
      if (classifiedMode === MODES.ANALYZE && extraMetadata?.selectedCampaignId) {
        systemPromptOverride += `\n\n[CAMPAIGN SELECTED] The user selected campaign_id: ${extraMetadata.selectedCampaignId}. Call analyze_ad_performance with this campaign_id directly. Do NOT call list_campaigns again.`;
      }
    }

    // ── Phase 4I.4: campaign picker → action handoff ──
    // When the user tapped a campaign in the picker (ask_campaign_for_action),
    // the client echoes back selectedCampaignId + selectedIntent. Point the AI
    // at the right action tool for this turn. hasCampaignContext gets set
    // below inside the stream, driven by the same selectedCampaignId.
    const ACTION_TOOL_FOR_INTENT = {
      pause: "pause_entity",
      resume: "resume_entity",
      scale: "scale_budget",
      duplicate: "duplicate_campaign",
      archive: "archive_entity",
    };
    if (
      extraMetadata?.selectedCampaignId
      && extraMetadata?.selectedIntent
      && ACTION_TOOL_FOR_INTENT[extraMetadata.selectedIntent]
    ) {
      const tool = ACTION_TOOL_FOR_INTENT[extraMetadata.selectedIntent];
      systemPromptOverride += `\n\n[ACTION HANDOFF]\nThe user picked a campaign to ${extraMetadata.selectedIntent}. Call ${tool} against that campaign immediately with the entity context loaded above. Do NOT call ask_campaign_for_action — the picker already ran.`;
    }

    // Kick off web search early so it overlaps with DB writes below
    const searchResultsPromise = shouldWebSearch
      ? fetchWebSearchResults(content, {
          businessName: brandKit?.business_name,
          nicheCategory: brandKit?.industry,
        }).catch(() => null)
      : null;

    // Phase 4E.3: deterministic multi-action detection.
    // The LLM often sequences multi-action requests across turns ("I'll pause
    // first, then scale"). Prompt prose alone isn't reliable. Regex-detect
    // the verbs in the user message; if 2+ distinct action verbs appear,
    // inject a structured [MULTI_ACTION_DETECTED] tag that the model treats
    // more literally than free-text guidance. This is complemented by
    // disable_parallel_tool_use: false in chat.js so Claude is free to
    // emit multiple tool calls in one step.
    if (systemPromptOverride && content && typeof content === "string") {
      const ACTION_VERBS_RE = /\b(pause|stop|turn\s*off|kill|resume|unpause|restart|turn\s*on|scale|increase|decrease|bump|raise|lower|duplicate|clone|copy|archive|revert)\b/gi;
      const matches = (content.match(ACTION_VERBS_RE) || []).map((v) => v.toLowerCase().replace(/\s+/g, " "));
      // Normalize synonyms to canonical action names
      const VERB_TO_ACTION = {
        "pause": "pause", "stop": "pause", "turn off": "pause", "kill": "pause",
        "resume": "resume", "unpause": "resume", "restart": "resume", "turn on": "resume",
        "scale": "scale", "increase": "scale", "decrease": "scale", "bump": "scale",
        "raise": "scale", "lower": "scale",
        "duplicate": "duplicate", "clone": "duplicate", "copy": "duplicate",
        "archive": "archive",
        "revert": "revert",
      };
      const detected = [...new Set(matches.map((v) => VERB_TO_ACTION[v] || v).filter(Boolean))];
      if (detected.length >= 2) {
        systemPromptOverride += `\n\n[MULTI_ACTION_DETECTED: ${detected.join(", ")}]\nThe user's message names ${detected.length} distinct actions. Your FIRST response MUST include a tool call for EACH action in this same turn. Do NOT sequence them across turns ("I'll pause first, then..." is wrong). Tools don't block each other — a paused campaign can be budget-changed in the same turn, a resumed campaign can be duplicated. The UI merges the proposals into one approval card with per-row approve/deny.`;
      }
    }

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
          ...(extraMetadata?._hidden && { _hidden: true }),
        },
      })
      .select()
      .single();

    const userDataPromise = systemPromptOverride
      ? Promise.resolve(null)
      : fetchUserData(supabase, user.id, mentions);

    const [_, { data: userMessage, error: userMsgError }, userData] = await Promise.all([
      metaUpdatePromise,
      userMessagePromise,
      userDataPromise,
    ]);

    if (userMsgError) {
      console.error("Failed to save user message:", userMsgError);
      return new Response(JSON.stringify({ error: "Failed to save message" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          let finalSystemPrompt = systemPromptOverride;

          // Inject page context from the client. Plan context is independent
          // of panel state — when the conversation has an active plan, we
          // inject it whether or not the side panel is open.
          const VALID_PANELS = ["campaigns", "products", "assets", "canvas", "brandkit", "plan"];
          const hasPlanContext = pageContext?.plan_data && pageContext?.planId;
          const hasValidPanel = pageContext?.panel && VALID_PANELS.includes(pageContext.panel);
          const safeContext = hasPlanContext || hasValidPanel ? pageContext : null;
          let activePlan = null;
          let activePlanId = null;
          let hasCampaignContext = false;
          let pageContextSnapshot = null;
          if (safeContext && finalSystemPrompt) {
            if (hasPlanContext) {
              finalSystemPrompt += buildPlanContextBlock(safeContext);
              activePlan = safeContext.plan_data;
              activePlanId = /^[\w-]+$/.test(safeContext.planId) ? safeContext.planId : null;
            }
            if (hasValidPanel && safeContext.panel !== "plan") {
              const safeCid =
                safeContext.campaignId && /^[\w-]+$/.test(safeContext.campaignId)
                  ? safeContext.campaignId
                  : null;
              if (safeContext.panel === "campaigns" && safeCid) {
                const campaignCtx = await assembleCampaignContext(supabase, user.id, safeCid, metaIntegration?.access_token || null);
                finalSystemPrompt += campaignCtx || `\n\n[PAGE CONTEXT]\nThe user currently has the campaigns panel open. They are viewing campaign ID: ${safeCid}`;
                if (campaignCtx) hasCampaignContext = true;
                // Snapshot for panel-switch detection — fetch a human-readable campaign name for the "Previously:" label.
                const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(safeCid);
                const { data: camp } = isUuid
                  ? await supabase.from("campaigns").select("name").eq("id", safeCid).maybeSingle()
                  : await supabase.from("campaigns").select("name").eq("meta_campaign_id", safeCid).maybeSingle();
                pageContextSnapshot = {
                  panel: "campaigns",
                  campaignId: safeCid,
                  label: camp?.name ? `Campaign "${camp.name}"` : "Campaign view",
                };
              } else if (safeContext.panel === "products") {
                const productCtx = await assembleProductContext(supabase, user.id);
                finalSystemPrompt += productCtx || `\n\n[PAGE CONTEXT]\nThe user currently has the products panel open.`;
                // Intentionally does NOT set hasCampaignContext — products do not have scale/pause/etc actions.
                pageContextSnapshot = { panel: "products", label: "Products catalog" };
              } else {
                finalSystemPrompt += `\n\n[PAGE CONTEXT]\nThe user currently has the ${safeContext.panel} panel open.${safeCid ? ` They are viewing campaign ID: ${safeCid}` : ""}`;
              }
            }
          }

          // ── Phase 4I.4: picker-driven campaign context ──
          // When the user tapped a campaign in the picker (ask_campaign_for_action)
          // on the previous turn, the client echoes selectedCampaignId back. Treat
          // that as an ephemeral "campaign is now in context" signal so the real
          // action tools become available for this turn — equivalent to opening
          // the campaigns panel, but for a single message.
          if (
            !hasCampaignContext
            && extraMetadata?.selectedCampaignId
            && extraMetadata?.selectedIntent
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
              );
              if (campaignCtx) {
                finalSystemPrompt += campaignCtx;
                hasCampaignContext = true;
              }
            }
          }

          // ── Panel-switch detection ──
          // When the user moves between a campaign and a product (or between two campaigns)
          // mid-conversation, inject a short note so the AI can cross-reference both contexts.
          // Compare the current snapshot with the one stored on the last assistant message.
          if (pageContextSnapshot && conversationId) {
            const { data: prevMsg } = await supabase
              .from("chat_messages")
              .select("metadata")
              .eq("conversation_id", conversationId)
              .eq("role", "assistant")
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            const prevCtx = prevMsg?.metadata?.page_context || null;
            const switched =
              prevCtx &&
              (prevCtx.panel !== pageContextSnapshot.panel ||
                prevCtx.campaignId !== pageContextSnapshot.campaignId);
            if (switched) {
              finalSystemPrompt += [
                "",
                "",
                "[PAGE CONTEXT SWITCH]",
                `Previously: ${prevCtx.label || "a different view"}`,
                `Now: ${pageContextSnapshot.label}`,
                'If the user references "that," "the other one," or something from before, they may mean the previous context. You have the full current context above — when relevant, cross-reference both.',
              ].join("\n");
            }
          }

          if (searchResultsPromise) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ type: "thinking", step: "Searching the web..." })}\n\n`
              )
            );
            const searchResults = await searchResultsPromise;
            if (searchResults) {
              finalSystemPrompt += searchResults;
            }
          }

          await runStreamController({
            controller,
            encoder,
            userMessage,
            content,
            history: history || [],
            systemPromptOverride: finalSystemPrompt || null,
            userData,
            mentions: mentions || {},
            useTools: Boolean(systemPromptOverride),
            model: model || null,
            aspectRatio: aspectRatio || null,
            layoutId: layoutId || null,
            imageUrls: imageUrlsForMessage || [],
            productImages: productImagesFromRequest || [],
            brandKit,
            businessProfile,
            userId: user.id,
            conversationId,
            conversation,
            supabase,
            userEmail: user.email,
            metaAccessToken: metaIntegration?.access_token || null,
            pixelId: metaIntegration?.metadata?.pixel_id || null,
            adAccountId: metaIntegration?.ad_account_id || null,
            mode: classifiedMode,
            needsExtendedThinking,
            needsDataConsult,
            activePlan,
            activePlanId,
            hasCampaignContext,
            pageContextSnapshot,
          });

          // Save title generated concurrently with the stream
          if (titlePromise) {
            const title = await titlePromise;
            if (title) {
              await supabase.from("conversations").update({ title }).eq("id", conversationId);
            }
          }
        } catch (error) {
          console.error("Streaming error:", error);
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
  } catch (error) {
    console.error("Chat Stream API Error:", error);
    return new Response(
      JSON.stringify({ error: "Failed to process message", details: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

function buildPlanContextBlock(ctx) {
  const pd = ctx.plan_data || {};
  const bk = ctx.brand_kit_summary || {};
  const planId = ctx.planId && /^[\w-]+$/.test(ctx.planId) ? ctx.planId : null;
  const dollars = (cents) => (cents == null ? null : `$${Math.round(cents / 100)}`);
  // Strip newlines, control chars, and bracket sequences from user-controlled
  // fields before interpolating them into the system prompt. Prevents prompt
  // injection via fields like campaign_name and audience.description that may
  // echo intake answers from the user.
  const sanitize = (val) => {
    if (val == null) return val;
    return String(val)
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\[(SYSTEM|USER|ASSISTANT|TOOL)/gi, "(\u200B$1")
      .replace(/[\x00-\x1F\x7F]/g, "")
      .slice(0, 800)
      .trim();
  };
  const budgetLine = pd.budget_display || dollars(pd.budget_cents) || "unset";
  const durationDays = pd.schedule?.duration_days || null;
  const targetRoas = pd.success_metrics?.target_roas;
  const targetCpa = pd.success_metrics?.target_cpa_cents;
  const audience = sanitize(pd.audience?.description || pd.audience?.type) || "unset";
  const decisionWhys = pd.decision_whys || {};
  const learning = pd.learning_phase || {};
  const viability = pd.viability || {};
  const predictions = pd.predictions || null;
  const metricsSource = pd.metrics_source || null;
  const metricsPastWeight = pd.metrics_past_weight;
  const sourceLabel =
    metricsSource === "past_campaigns"
      ? `your past Meta campaign data (${Math.round((metricsPastWeight || 1) * 100)}% your data)`
      : metricsSource === "blend"
        ? `a blend of your past Meta data (${Math.round((metricsPastWeight || 0) * 100)}%) and industry averages`
        : metricsSource === "industry_benchmark"
          ? "industry averages for the user's category"
          : null;

  const lines = [
    "",
    "",
    "[PAGE CONTEXT — PLAN OPEN]",
    `The user has a campaign plan open in the side panel${planId ? ` (plan_id: ${planId})` : ""}. Use the values and reasoning below to ground every answer.`,
    "",
    "PLAN VALUES:",
    `- Campaign: ${sanitize(pd.campaign_name) || "Untitled"}`,
    `- Objective: ${sanitize(pd.objective) || "unset"}`,
    `- Budget: ${budgetLine} (${pd.budget_period || "daily"})${durationDays ? ` over ${durationDays} days` : ""}`,
    `- Audience: ${audience}`,
    pd.aov_cents ? `- Product price (AOV): ${dollars(pd.aov_cents)}` : null,
    targetRoas ? `- Target ROAS: ${targetRoas}x` : null,
    targetCpa ? `- Target CPA: ${dollars(targetCpa)}` : null,
    pd.product_focus ? `- Product focus: ${sanitize(pd.product_focus)}` : null,
    "",
    "WHY THIS PLAN LOOKS THIS WAY (from rationale ledger):",
    decisionWhys.objective ? `- Objective: ${sanitize(decisionWhys.objective)}` : null,
    decisionWhys.targeting ? `- Targeting: ${sanitize(decisionWhys.targeting)}` : null,
    decisionWhys.budget_split ? `- Budget split: ${sanitize(decisionWhys.budget_split)}` : null,
    decisionWhys.creative_mix ? `- Creative mix: ${sanitize(decisionWhys.creative_mix)}` : null,
    decisionWhys.refresh_cadence
      ? `- Refresh cadence: ${sanitize(decisionWhys.refresh_cadence)}`
      : null,
    learning.explanation ? `- Learning phase: ${sanitize(learning.explanation)}` : null,
    viability.warning ? `- Viability warning: ${sanitize(viability.warning)}` : null,
    "",
    predictions ? "PROFITABILITY VERDICT (computed from CPM/CTR/CVR funnel math):" : null,
    predictions
      ? `- Verdict: ${predictions.verdict} (${predictions.gapPct >= 0 ? "+" : ""}${predictions.gapPct}% vs break-even)`
      : null,
    predictions
      ? `- Projected ROAS: ${predictions.projectedRoas}x  |  Break-even ROAS: ${predictions.breakEvenRoas}x`
      : null,
    predictions
      ? `- Projected funnel: ${predictions.projectedConversions} conversions, ${dollars(predictions.projectedRevenueCents)} revenue, ${dollars(predictions.projectedProfitCents)} net`
      : null,
    predictions && sourceLabel ? `- Math source: ${sourceLabel}` : null,
    predictions ? "" : null,
    "BRAND KIT CONTEXT:",
    bk.business_name ? `- Business: ${sanitize(bk.business_name)}` : null,
    bk.industry ? `- Industry: ${sanitize(bk.industry)}` : null,
    (bk.profit_margin_percent ?? bk.margin_percent) != null
      ? `- Profit margin: ${bk.profit_margin_percent ?? bk.margin_percent}%`
      : null,
    "",
    "RULES WHEN A PLAN IS OPEN:",
    '1. ROUTING. When the user asks a question about this plan, answer using the rationale above and cite the specific reason — never invent. When the user asks to CHANGE anything about this plan (budget, duration, audience, objective, creative angles, targets, etc.), call propose_plan_edit. This is the ONLY tool you should call for plan changes. Never call propose_plan_document — that tool is for first-time plan creation only and will error here. Never call create_campaign or any other proposal tool — those tools push BRAND NEW campaigns LIVE to Meta and do not edit this draft plan. "Change the budget to X" means edit the plan, not create a new campaign.',
    '2. ADVISORY VOICE. Be direct, confident, and caring — like a senior media buyer who wants the user to succeed. Acknowledge what they asked for in one sentence. Honestly evaluate it using the rationale and viability data above. If a change is risky, say so plainly. If it is fine, say so plainly. End with a short prompt like "What do you want to do?" Plain language only. No em dashes. No semicolons. Write like a human, not an AI.',
    "3. CITE SOURCES. Every claim about whether a change is sound must reference a playbook, benchmark, or brand-kit fact. Never claim something you cannot cite. The propose_plan_edit tool returns a sources list — quote it.",
    "4. NEVER REFUSE. The user has final say on their own campaign. Surface honest concerns, then surface the approval card with their requested values. Only the deterministic guardrails (config/blotGuardrails) are hard stops.",
    '5. BUNDLING. If the user asks for multiple changes in one message ("change budget to $200 and audience to women 35+"), pass them as ONE propose_plan_edit call with all changes in the array. One card, one approval.',
    "6. RESURFACE LOGIC. If the conversation already has a previous propose_plan_edit call that the user did not act on, look at the user's most recent message and decide:",
    '   - Refining the same change ("ok but what about $600?") — call propose_plan_edit again with the new value, bundling everything still in flight.',
    "   - Asking a follow-up question about the change — answer it, then call propose_plan_edit again at the end with the original or refined proposal.",
    "   - Pivoted to a new topic entirely — drop the proposal, do not call propose_plan_edit.",
    '   - Said "yes do it" or "go ahead" — still call propose_plan_edit. The button click is the only valid HITL signal. Never apply silently just because the user said yes in chat.',
  ];
  return lines.filter((l) => l !== null).join("\n");
}
