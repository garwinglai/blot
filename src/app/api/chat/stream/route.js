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
import { fetchWebSearchResults } from "@/lib/ai/tools/webSearch";
import { runStreamController } from "./streamHandler";
import { runBulkIntakeController } from "./bulkIntakeController";
import { runStrategist } from "@/lib/ai/agents/strategist/runStrategist";
import { computeIntakeOptions } from "@/lib/ads/business/computeIntakeOptions";
import { classifyMode } from "@/lib/ai/classification/classifyMode";
import { buildUnifiedPrompt } from "@/lib/ai/prompts/buildUnifiedPrompt";
import { getKnowledgeBlockForTopic } from "@/lib/ads/business/knowledgeBlocks";
import { MODES } from "@/lib/ai/classification/modeConstants";
import {
  extractBudgetWithPeriod,
  extractObjectiveFromText,
  extractBusinessMetricsFromText,
} from "@/lib/ads/business/extractBusinessMetrics";
import { formatBudgetDisplay } from "@/lib/utils/budget";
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
      intakeBulkAnswers,
      intakeDeferredAnswers,
      intakeChatAbout,
      intakeCancel = false,
      extraMetadata,
      pageContext,
      // Synthetic-trigger signal — set by StrategistCardShell after a
      // successful intake-submit. Routes this turn to runSyntheticTrigger
      // (deterministic, no conversational LLM) instead of runStrategist.
      // See src/lib/ai/agents/strategist/syntheticTrigger/.
      source,
      card_type,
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

    // ── Strategist Path C short-circuit (URL ?s=1) ──
    // When the flag is on, bypass Path A entirely: classifier, knowledge-block
    // assembly, intake state, and unified prompt are all skipped. The agent's
    // system prompt + tiered context loader cover the same ground.
    // Path A is fully untouched when the flag is absent — zero risk of
    // regression for existing conversations.
    const reqUrl = new URL(request.url);
    const useStrategist = reqUrl.searchParams.get("s") === "1";
    if (useStrategist && !intakeBulkAnswers) {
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

      const stratEncoder = new TextEncoder();

      // Synthetic-trigger short-circuit: when the user message is an
      // intake-submit confirmation receipt (frontend signals via
      // `source: "intake-submit"` + `card_type`), bypass the conversational
      // LLM entirely. runSyntheticTrigger reuses the same state-computation
      // modules but skips the tool-stream that produced the snag/loop bugs.
      // Free-form chat (no source flag) still routes through runStrategist.
      const isSyntheticTrigger = source === "intake-submit" && !!card_type;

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
                cardType: card_type,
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
    let intakeOptions = null;
    let classifiedMode = MODES.CONVERSE;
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
    } else if (intakeBulkAnswers) {
      // ── Bulk intake short-circuit — handled below ──
      // Clear any persisted paused state
      if (conversation.metadata?.intake_paused) {
        const { intake_paused: _, ...restMeta } = conversation.metadata;
        await supabase
          .from("conversations")
          .update({ metadata: restMeta })
          .eq("id", conversationId)
          .eq("user_id", user.id);
      }
      classifiedMode = MODES.PLAN;
      const [kit] = await Promise.all([buildBrandKit(supabase, user.id)]);
      brandKit = kit;
      refreshBenchmarksIfStale(supabase, user.id).catch(() => {});
      businessProfile = await buildBusinessProfile(supabase, user.id, {
        brandKit: kit,
        conversationMetadata: conversation?.metadata || {},
      });
    } else {
      // ── Run classifier + brand kit + setup state + Meta creds IN PARALLEL ──
      const [
        classification,
        kit,
        { data: activeIntegrations },
        { count: assetCount },
        { count: campaignCount },
        { data: metaInt },
        { data: productRows, count: productCount },
      ] = await Promise.all([
        classifyMode({
          content,
          recentMessages: (history || []).slice(-5),
          metadata: {
            active_plan_id: conversation.metadata?.active_plan_id,
            plan_status: conversation.metadata?.plan_status,
            campaign_id: conversation.metadata?.campaign_id,
            intakeBulkAnswers,
            intakeDeferredAnswers,
            intakeChatAbout,
          },
        }),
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
      classifiedMode = classification.mode;
      // Override classifier when user confirmed campaign intent discovery
      const confirmStartIntake = extraMetadata?.confirmStartIntake;
      const discoveryData = extraMetadata?.discoveryData || null;
      if (confirmStartIntake) classifiedMode = MODES.PLAN;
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

      // ── Plan mode: intake logic ──
      if (classifiedMode === MODES.PLAN) {
        const intakeAnswerCount = Object.keys(intakeState?.answers || {}).length;
        const isActiveIntake = intakeState?.status === "active" && intakeAnswerCount < 5;

        // Compute intake options for fresh intake
        const isFreshIntake =
          !intakeCancel &&
          !intakeDeferredAnswers &&
          !intakeChatAbout &&
          intakeAnswerCount === 0 &&
          intakeState?.status !== "complete";
        if (isFreshIntake) {
          if (confirmStartIntake) {
            // User confirmed via discovery — persist discovery data and compute intake options
            if (discoveryData) {
              const convMeta = conversation?.metadata || {};
              await supabase
                .from("conversations")
                .update({
                  metadata: { ...convMeta, discovery_intent: discoveryData },
                })
                .eq("id", conversationId)
                .eq("user_id", user.id);
            }

            const { data: rawAssets } = await supabase
              .from("assets")
              .select(
                "id, file_name, file_type, mime_type, source_url, storage_path, asset_category"
              )
              .eq("user_id", user.id);
            const imageAssets = (rawAssets || []).filter(
              (a) => a.file_type === "image" || a.mime_type?.startsWith("image/")
            );
            const userAssets = await Promise.all(
              imageAssets.map(async (a) => {
                if (a.source_url) return { ...a, url: a.source_url };
                if (!a.storage_path) return { ...a, url: null };
                const { data: signed } = await supabase.storage
                  .from("assets")
                  .createSignedUrl(a.storage_path, 31536000);
                return { ...a, url: signed?.signedUrl || null };
              })
            );
            // Extract budget/goal/margin/URLs from trigger message + chat history for intake pre-fill
            const historyText = (history || [])
              .filter((m) => m.role === "user")
              .slice(-10)
              .map((m) => m.content)
              .join("\n");
            const extractedBudget =
              extractBudgetWithPeriod(content) || extractBudgetWithPeriod(historyText);
            intakeOptions = computeIntakeOptions(
              kit,
              userAssets.filter((a) => a.url),
              extractedBudget
            );
            const extractedObjective =
              extractObjectiveFromText(content) || extractObjectiveFromText(historyText);
            const historyMetrics = extractBusinessMetricsFromText(historyText);
            const urlMatches = (historyText.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || []).filter(
              (u) => {
                try {
                  const host = new URL(u).hostname;
                  return !/(google|facebook|instagram|meta|twitter|youtube|anthropic)\.com/.test(
                    host
                  );
                } catch {
                  return false;
                }
              }
            );
            const extracted = {};
            if (extractedBudget) {
              const amt = extractedBudget.amountCents;
              const period = extractedBudget.period;
              const amtLabel = formatBudgetDisplay(amt, period);
              let totalBudgetCents;
              let dailyCents = null;
              if (period === "lifetime" || period === "total") {
                totalBudgetCents = amt;
              } else if (period === "daily") {
                dailyCents = amt;
                totalBudgetCents = amt * 14;
              } else if (period === "weekly") {
                dailyCents = Math.round(amt / 7);
                totalBudgetCents = amt * 2;
              } else if (period === "monthly") {
                dailyCents = Math.round(amt / 30);
                totalBudgetCents = amt;
              } else {
                totalBudgetCents = null;
              }
              extracted.budget = {
                id: "budget_custom",
                totalBudgetCents,
                dailyCents,
                label: amtLabel,
                isCustom: true,
                needsReview: period === "ambiguous",
                ambiguousCadence: period === "ambiguous",
                _rawAmount: amt,
                _rawPeriod: period,
                _userRate:
                  period !== "lifetime" && period !== "total" && period !== "ambiguous"
                    ? { amountCents: amt, period }
                    : null,
              };
            }
            if (extractedObjective && intakeOptions?.goal?.options) {
              const allGoals = intakeOptions.goal.options.flatMap((o) =>
                o.isDropdown ? o.dropdownOptions || [] : [o]
              );
              const match = allGoals.find((o) => o.objectiveKey === extractedObjective);
              if (match) extracted.goal = match;
            }
            if (historyMetrics.grossMarginPercent)
              extracted._marginHint = historyMetrics.grossMarginPercent;
            if (urlMatches.length > 0) extracted._landingPageHint = urlMatches[0];
            if (historyMetrics.AOV) extracted._priceHint = historyMetrics.AOV;
            const currentProductMentions = mentions?.products || [];
            if (currentProductMentions.length > 0) {
              extracted._productHint = currentProductMentions[0];
            } else {
              const historyProductId = (history || [])
                .filter((m) => m.role === "user")
                .reverse()
                .find((m) => m.metadata?.mentions?.products?.length > 0)?.metadata?.mentions
                ?.products?.[0];
              if (historyProductId) extracted._productHint = historyProductId;
            }
            // Include discovery summary for intake review step
            if (discoveryData?.summary) {
              extracted._discoverySummary = discoveryData.summary;
            }
            if (Object.keys(extracted).length > 0) {
              intakeOptions._extracted = extracted;
            }

            systemPromptOverride += `\n\n[FRESH INTAKE ACTIVE] A visual intake questionnaire UI will appear below your message automatically.

CRITICAL RULES:
- Your response MUST be 1-2 sentences max. Just a brief, confident acknowledgment of what the user wants.
- NEVER ask questions — the UI handles ALL intake questions (budget, goal, audience, products, etc.).
- NEVER list steps, categories, questions, or anything that looks like a questionnaire in your text.
- NEVER mention "intake form", "questionnaire", or describe what the form will ask.
- NEVER use numbered lists, bullet points, or markdown headers in your response.
- Just acknowledge their intent naturally, like: "Let's build that campaign for [product]."
- The UI does the heavy lifting — your job is just a warm 1-2 sentence handoff.`;
          } else {
            // Confirm-intent mode — skip discovery Q&A, call confirm_campaign_intent immediately.
            // Pass any context the classifier already pulled so the tool args are populated.
            const disc = classification.discovery || {};
            const knownParts = [];
            if (disc.occasion) knownParts.push(`campaignContext: ${disc.occasion}`);
            if (disc.offer) knownParts.push(`offer: ${disc.offer}`);
            if (disc.has_deadline != null) {
              knownParts.push(
                `hasDeadline: ${disc.has_deadline}${disc.deadline ? `, deadline: ${disc.deadline}` : ""}`
              );
            }
            const knownBlock =
              knownParts.length > 0
                ? `\n\nContext pulled from their message (use for tool args — do not ask them again):\n${knownParts.map((p) => `- ${p}`).join("\n")}`
                : "";

            systemPromptOverride += `\n\n[CONFIRM INTENT] The user wants to create a campaign. Call confirm_campaign_intent IMMEDIATELY. Do NOT ask discovery questions — the tool surfaces a card with a 2-step plan overview and Yes/Never mind buttons.${knownBlock}

YOUR TEXT RESPONSE (alongside the tool call):
- Exactly ONE short sentence, written DIRECTLY TO THE USER in second person ("you", "your"). This sentence is the dynamic acknowledgment — the card below only shows the 2-step plan, so the acknowledgment lives here.
- Start with a phrase like "I see you want to…", "Got it, let's…", or "Sounds good — let's…". Reference their product, promo, or deadline if they mentioned one.
- NEVER write in third person. NEVER narrate the request as a log entry. NEVER start with "User wants…", "The user…", "They want…", or any variant that describes the user instead of speaking to them.

Examples (for a user who said "I want to run a Father's Day promotion for @Leo Bed"):
✅ "I see you want to run a Father's Day promotion for your Leo Bed."
✅ "Got it, let's run a Father's Day promotion for your Leo Bed."
❌ "User wants to run a Father's Day promotion for Leo Bed." (third person — forbidden)
❌ "The user wants to advertise Leo Bed for Father's Day." (third person — forbidden)

- No questions. No filler ("Nice!", "Great choice!"). No em dashes. No semicolons. No second sentence.

TOOL ARGS:
- productMention: fill from @mentions or product names they used, else null.
- summary: one concise factual sentence using only what they said — don't invent a promotion, deadline, or goal.
- Do NOT call propose_plan_document or update_plan_document.`;
          }
        }
      }

      // ── Inject focused context when user wants to chat about a specific intake question ──
      // (Outside MODES.PLAN check — classifier may not detect PLAN for "Chat more about this")
      if (intakeChatAbout) {
        const { key, question, questionData, step, answers: pausedAnswers } = intakeChatAbout;
        // Persist paused intake state + mode together to avoid the mode update
        // overwriting intake_paused (it uses stale metadata from request start)
        await supabase
          .from("conversations")
          .update({
            metadata: {
              ...conversation.metadata,
              intake_paused: { step, answers: pausedAnswers },
              mode: classifiedMode,
            },
          })
          .eq("id", conversationId)
          .eq("user_id", user.id);
        const optionsList =
          questionData?.options
            ?.map(
              (o) =>
                `- ${o.label}${o.description ? ` (${o.description})` : ""}${o.recommended ? " [recommended]" : ""}`
            )
            .join("\n") || "";

        const topicName = key.replace(/_/g, " ");
        systemPromptOverride += `\n\n[INTAKE CHAT] The user clicked "Chat more about this" on the ${topicName} question in the campaign intake questionnaire.
The intake question was: "${question}"
${optionsList ? `The options were:\n${optionsList}` : ""}

INSTRUCTIONS:
- Your FIRST response must be a short, friendly question asking what they'd like to chat about regarding ${topicName}. Example: "Sure! What about ${topicName} would you like to discuss?"
- Do NOT explain the options, give recommendations, or answer anything yet.
- Do NOT repeat or list the options from the questionnaire.
- WAIT for the user to tell you what they need, THEN help them.
- Keep responses concise and conversational.
- Do NOT try to collect all intake answers or generate a campaign plan.
- The user will return to the questionnaire when ready (via a "Continue campaign plan" button).`;
      }

      // ── Inject active plan context (for plan mode) ──
      if (classifiedMode === MODES.PLAN) {
        const activePlanId = conversation?.metadata?.active_plan_id;
        if (activePlanId) {
          const { data: activePlan } = await supabase
            .from("campaign_plans")
            .select("id, status, plan_data")
            .eq("id", activePlanId)
            .eq("user_id", user.id)
            .single();
          if (activePlan) {
            const pd = activePlan.plan_data;
            systemPromptOverride += `\n\nACTIVE PLAN (id=${activePlan.id}, status=${activePlan.status}):
- Name: ${pd.campaign_name || "—"}
- Objective: ${pd.objective || "—"}
- Budget: ${pd.budget_display || "—"}
- Audience: ${pd.audience?.description || "—"} (${pd.audience?.type || "—"})
- Ad Sets: ${(pd.ad_sets || []).map((a) => `${a.name} (${a.budget_split_pct}%)`).join(", ") || "—"}
When the user asks to change anything about this plan, call propose_plan_edit with the plan_id="${activePlan.id}" and the changed fields. NEVER call propose_plan_document or create_campaign for plan changes — those create brand new plans/campaigns and will not edit this draft. propose_plan_edit surfaces a HITL approval card; the plan is not mutated until the user clicks Apply.`;
          }
        }

        // Inject learning signals from past campaigns (Phase 6).
        // Even when empty, the read path exists so future post-test review
        // writes flow automatically without code changes.
        const signals = brandKit?.learning_signals;
        if (signals && typeof signals === "object") {
          const parts = [];
          if (signals.winning_angles?.length)
            parts.push(`Winning creative angles: ${signals.winning_angles.join(", ")}`);
          if (signals.losing_angles?.length)
            parts.push(`Losing creative angles (avoid): ${signals.losing_angles.join(", ")}`);
          if (signals.winning_audiences?.length)
            parts.push(`Best-performing audiences: ${signals.winning_audiences.join(", ")}`);
          if (signals.losing_audiences?.length)
            parts.push(`Underperforming audiences: ${signals.losing_audiences.join(", ")}`);
          if (signals.notes?.length) parts.push(`Learnings: ${signals.notes.join("; ")}`);
          if (parts.length > 0) {
            systemPromptOverride += `\n\nLEARNINGS FROM PAST CAMPAIGNS:\n${parts.join("\n")}\nUse these when generating creative strategy, selecting angles, and writing hooks/headlines.`;
          }
        }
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
    // Skip mode update when intakeChatAbout — mode was already included in the
    // intake_paused persist above to avoid overwriting it with stale metadata.
    const existingMeta = conversation?.metadata || {};
    const metaUpdatePromise =
      existingMeta.mode !== classifiedMode && !intakeChatAbout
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
          ...(intakeCancel && { intakeCancel: true }),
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

    // ── Bulk intake short-circuit: skip normal streaming, go straight to plan generation ──
    if (intakeBulkAnswers) {
      const bulkEncoder = new TextEncoder();
      const bulkStream = new ReadableStream({
        async start(controller) {
          try {
            await runBulkIntakeController({
              controller,
              encoder: bulkEncoder,
              userMessage,
              intakeBulkAnswers,
              brandKit,
              businessProfile,
              supabase,
              userId: user.id,
              conversationId,
              conversation,
              userEmail: user.email,
              history: history || [],
              discoveryData: conversation?.metadata?.discovery_intent || null,
            });
          } catch (error) {
            console.error("Bulk intake error:", error);
            try {
              controller.enqueue(
                bulkEncoder.encode(
                  `data: ${JSON.stringify({ type: "error", error: error.message })}\n\n`
                )
              );
              controller.close();
            } catch (_) {}
          }
        },
      });
      return new Response(bulkStream, { headers: SSE_HEADERS });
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
            // Fresh intake only needs a 1-2 sentence greeting — skip tools
            // so the stream finishes fast and IntakeQuestionBlock appears instantly.
            useTools: Boolean(systemPromptOverride) && !intakeOptions,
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
            intakeOptions,
            needsExtendedThinking: intakeOptions ? false : needsExtendedThinking,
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
