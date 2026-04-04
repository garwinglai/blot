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
import { buildCampaignContext } from "@/services/analysis/buildCampaignContext";
import { buildBrandKit } from "@/lib/brand";
import { buildBusinessProfile, requiresNicheConfirmation } from "@/lib/ads/business/BusinessProfile";
import { refreshBenchmarksIfStale } from "@/lib/ads/business/benchmarkRefresh";
import { fetchWebSearchResults } from "@/lib/ai/tools/webSearch";
import { runStreamController } from "./streamHandler";
import { runBulkIntakeController } from "./bulkIntakeController";
import { computeIntakeOptions } from "@/lib/ads/business/computeIntakeOptions";
import { classifyMode } from "@/lib/ai/classification/classifyMode";
import { buildUnifiedPrompt } from "@/lib/ai/prompts/buildUnifiedPrompt";
import { getKnowledgeBlockForTopic } from "@/lib/ads/business/knowledgeBlocks";
import { MODES } from "@/lib/ai/classification/modeConstants";
import { extractBudgetWithPeriod, extractObjectiveFromText, extractBusinessMetricsFromText } from "@/lib/ads/business/extractBusinessMetrics";
import { inferBusinessModel } from "@/playbooks/businessModelMap";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
    } = await request.json();
    if (!conversationId || !content) {
      return new Response(
        JSON.stringify({ error: "conversationId and content are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Parallelize rate limit + conversation + history fetches (saves ~200-300ms)
    const [userLimit, { data: conversation, error: convError }, { data: history }] = await Promise.all([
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
      return new Response(
        JSON.stringify({ error: "Conversation not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    // Normalize image URLs from request
    const imageUrlsForMessage = Array.isArray(productImagesFromRequest) && productImagesFromRequest.length > 0
      ? productImagesFromRequest.filter((p) => p?.url).map((p) => p.url)
      : Array.isArray(imageUrls) ? imageUrls : [];

    // Kick off title generation early (runs concurrently with stream)
    const shouldGenerateTitle = !conversation.title && (!history || history.length === 0);
    const titlePromise = shouldGenerateTitle
      ? generateTitle(content).catch((err) => { console.error("Title gen failed:", err); return null; })
      : null;

    const campaignId = conversation.metadata?.campaign_id;
    let systemPromptOverride;
    let brandKit = null;
    let businessProfile = null;
    let shouldWebSearch = false;
    let needsExtendedThinking = false;
    let needsDataConsult = false;
    let needsHelpResponse = false;
    let intakeOptions = null;
    let confirmIntakePrompt = false;
    let classifiedMode = MODES.CONVERSE;
    let metaIntegration = null;

    if (campaignId) {
      // ── Campaign-specific route (deterministic short-circuit) ──
      const [{ summary }, healthContext] = await Promise.all([
        fetchCampaignContext(campaignId, {}),
        buildCampaignContext(supabase, user.id, campaignId),
      ]);
      systemPromptOverride = buildCampaignAnalystPrompt(summary || "") + (healthContext || "");
      classifiedMode = MODES.ANALYZE;
    } else if (intakeBulkAnswers) {
      // ── Bulk intake short-circuit — handled below ──
      // Clear any persisted paused state
      if (conversation.metadata?.intake_paused) {
        const { intake_paused: _, ...restMeta } = conversation.metadata;
        await supabase.from("conversations").update({ metadata: restMeta })
          .eq("id", conversationId).eq("user_id", user.id);
      }
      classifiedMode = MODES.PLAN;
      const [kit] = await Promise.all([
        buildBrandKit(supabase, user.id),
      ]);
      brandKit = kit;
      refreshBenchmarksIfStale(supabase, user.id).catch(() => {});
      businessProfile = await buildBusinessProfile(supabase, user.id, {
        brandKit: kit,
        conversationMetadata: conversation?.metadata || {},
      });
    } else {
      // ── Run classifier + brand kit + setup state + Meta creds IN PARALLEL ──
      const [classification, kit, { data: activeIntegrations }, { count: assetCount }, { count: campaignCount }, { data: metaInt }, { data: productRows, count: productCount }] = await Promise.all([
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
        supabase.from("user_integrations").select("platform").eq("user_id", user.id).eq("is_active", true),
        supabase.from("assets").select("*", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("campaign_plans").select("*", { count: "exact", head: true }).eq("user_id", user.id),
        supabase.from("user_integrations")
          .select("access_token, ad_account_id, metadata")
          .eq("user_id", user.id).eq("platform", "meta").eq("is_active", true)
          .not("ad_account_id", "is", null).maybeSingle(),
        supabase.from("products")
          .select("id, title", { count: "exact" })
          .eq("user_id", user.id).eq("selected_for_import", true)
          .order("created_at", { ascending: false }).limit(4),
      ]);
      metaIntegration = metaInt || null;
      const setupStatus = {
        hasBrandKit: !!kit?.business_name,
        hasMetaConnected: activeIntegrations?.some(i => i.platform === "meta") || false,
        hasShopifyConnected: activeIntegrations?.some(i => i.platform === "shopify") || false,
        hasCanvaConnected: activeIntegrations?.some(i => i.platform === "canva") || false,
        assetCount: assetCount || 0,
        hasCampaigns: (campaignCount || 0) > 0,
        campaignCount: campaignCount || 0,
        productCount: productCount || 0,
        productThumbnails: productRows || [],
        hasPixel: !!metaInt?.metadata?.pixel_id,
      };
      classifiedMode = classification.mode;
      // Override classifier when user explicitly confirmed campaign creation
      const confirmCreateCampaign = extraMetadata?.confirmCreateCampaign;
      if (confirmCreateCampaign) classifiedMode = MODES.PLAN;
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
        const isFreshIntake = !intakeCancel && !intakeDeferredAnswers && !intakeChatAbout
          && intakeAnswerCount === 0 && intakeState?.status !== "complete";
        if (isFreshIntake) {
          if (confirmCreateCampaign) {
            // User confirmed — compute intake options (existing flow)
            const { data: rawAssets } = await supabase
              .from("assets")
              .select("id, file_name, file_type, mime_type, source_url, storage_path, asset_category")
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
            const extractedBudget = extractBudgetWithPeriod(content) || extractBudgetWithPeriod(historyText);
            intakeOptions = computeIntakeOptions(kit, userAssets.filter((a) => a.url), extractedBudget);
            const extractedObjective = extractObjectiveFromText(content) || extractObjectiveFromText(historyText);
            const historyMetrics = extractBusinessMetricsFromText(historyText);
            const urlMatches = (historyText.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [])
              .filter((u) => {
                try {
                  const host = new URL(u).hostname;
                  return !/(google|facebook|instagram|meta|twitter|youtube|anthropic)\.com/.test(host);
                } catch { return false; }
              });
            const extracted = {};
            if (extractedBudget) {
              const amt = extractedBudget.amountCents;
              const period = extractedBudget.period;
              const amtLabel = `$${(amt / 100).toFixed(0)}${period === "daily" ? "/day" : period === "total" ? " total" : ""}`;
              extracted.budget = {
                id: "budget_custom",
                dailyCents: period === "daily" ? amt : period === "total" ? null : amt,
                totalCents: period === "total" ? amt : null,
                durationDays: 14,
                label: amtLabel,
                isCustom: true,
                needsReview: period === "ambiguous",
                ambiguousCadence: period === "ambiguous",
                _rawAmount: amt,
                _rawPeriod: period,
              };
            }
            if (extractedObjective && intakeOptions?.goal?.options) {
              const allGoals = intakeOptions.goal.options.flatMap(o => o.isDropdown ? (o.dropdownOptions || []) : [o]);
              const match = allGoals.find(o => o.objectiveKey === extractedObjective);
              if (match) extracted.goal = match;
            }
            // Hints from chat history for landing page, margin, price
            if (historyMetrics.grossMarginPercent) extracted._marginHint = historyMetrics.grossMarginPercent;
            if (urlMatches.length > 0) extracted._landingPageHint = urlMatches[0];
            if (historyMetrics.AOV) extracted._priceHint = historyMetrics.AOV;
            // Extract product hint from @mentions in current message or chat history
            const currentProductMentions = mentions?.products || [];
            if (currentProductMentions.length > 0) {
              extracted._productHint = currentProductMentions[0];
            } else {
              const historyProductId = (history || [])
                .filter((m) => m.role === "user")
                .reverse()
                .find((m) => m.metadata?.mentions?.products?.length > 0)
                ?.metadata?.mentions?.products?.[0];
              if (historyProductId) extracted._productHint = historyProductId;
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
            // No confirmation yet — show confirmation button instead of intake
            confirmIntakePrompt = true;
            systemPromptOverride += `\n\n[CAMPAIGN CREATION SUGGESTED] A "Create a campaign" button is rendered by the UI below your message automatically — you do NOT need to provide any link, button, or call-to-action. Your response MUST be 1-2 sentences max — a brief, confident acknowledgment of their intent. Do NOT include markdown links, URLs, or any text that says "click here" or "create a campaign". Do NOT give budget advice, strategy breakdowns, or ask questions. The intake questionnaire handles all of that.`;
          }
        }

      }

      // ── Inject focused context when user wants to chat about a specific intake question ──
      // (Outside MODES.PLAN check — classifier may not detect PLAN for "Chat more about this")
      if (intakeChatAbout) {
        const { key, question, questionData, step, answers: pausedAnswers } = intakeChatAbout;
        // Persist paused intake state + mode together to avoid the mode update
        // overwriting intake_paused (it uses stale metadata from request start)
        await supabase.from("conversations").update({
          metadata: {
            ...conversation.metadata,
            intake_paused: { step, answers: pausedAnswers },
            mode: classifiedMode,
          },
        }).eq("id", conversationId).eq("user_id", user.id);
        const optionsList = questionData?.options
          ?.map((o) => `- ${o.label}${o.description ? ` (${o.description})` : ""}${o.recommended ? " [recommended]" : ""}`)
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

      // ── Inject active plan context (for plan and execute modes) ──
      if (classifiedMode === MODES.PLAN || classifiedMode === MODES.EXECUTE) {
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
- Ad Sets: ${(pd.ad_sets || []).map(a => `${a.name} (${a.budget_split_pct}%)`).join(", ") || "—"}
When the user asks to change something, call update_plan_document with plan_id="${activePlan.id}" and only the changed fields.`;
          }
        }
      }

      // ── Inject campaign selection for analyze mode ──
      if (classifiedMode === MODES.ANALYZE && extraMetadata?.selectedCampaignId) {
        systemPromptOverride += `\n\n[CAMPAIGN SELECTED] The user selected campaign_id: ${extraMetadata.selectedCampaignId}. Call analyze_ad_performance with this campaign_id directly. Do NOT call list_campaigns again.`;
      }
    }

    // Kick off web search early so it overlaps with DB writes below
    const searchResultsPromise = shouldWebSearch
      ? fetchWebSearchResults(content, {
          businessName: brandKit?.business_name,
          nicheCategory: brandKit?.industry_category || brandKit?.industry,
        }).catch(() => null)
      : null;

    // Run DB operations in parallel: mode metadata update + user message insert + userData fetch
    // Skip mode update when intakeChatAbout — mode was already included in the
    // intake_paused persist above to avoid overwriting it with stale metadata.
    const existingMeta = conversation?.metadata || {};
    const metaUpdatePromise = existingMeta.mode !== classifiedMode && !intakeChatAbout
      ? supabase.from("conversations").update({
          metadata: { ...existingMeta, mode: classifiedMode },
          updated_at: new Date().toISOString(),
        }).eq("id", conversationId).eq("user_id", user.id)
      : Promise.resolve();

    const userMessagePromise = supabase
      .from("chat_messages")
      .insert({
        conversation_id: conversationId,
        role: "user",
        content,
        metadata: { mentions, ...(imageUrlsForMessage?.length > 0 && { image_urls: imageUrlsForMessage }), ...(intakeCancel && { intakeCancel: true }) },
      })
      .select()
      .single();

    const userDataPromise = systemPromptOverride ? Promise.resolve(null) : fetchUserData(supabase, user.id, mentions);

    const [_, { data: userMessage, error: userMsgError }, userData] = await Promise.all([
      metaUpdatePromise,
      userMessagePromise,
      userDataPromise,
    ]);

    if (userMsgError) {
      console.error("Failed to save user message:", userMsgError);
      return new Response(
        JSON.stringify({ error: "Failed to save message" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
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
            });
          } catch (error) {
            console.error("Bulk intake error:", error);
            try {
              controller.enqueue(bulkEncoder.encode(`data: ${JSON.stringify({ type: "error", error: error.message })}\n\n`));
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

          // Inject page context from the client
          const VALID_PANELS = ["campaigns", "assets", "canvas", "brandkit"];
          const safeContext = pageContext?.panel && VALID_PANELS.includes(pageContext.panel) ? pageContext : null;
          if (safeContext && finalSystemPrompt) {
            const safeCid = safeContext.campaignId && /^[\w-]+$/.test(safeContext.campaignId) ? safeContext.campaignId : null;
            finalSystemPrompt += `\n\n[PAGE CONTEXT]\nThe user currently has the ${safeContext.panel} panel open.${safeCid ? ` They are viewing campaign ID: ${safeCid}` : ""}`;
          }

          if (searchResultsPromise) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", step: "Searching the web..." })}\n\n`));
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
            // When showing the "Create Campaign" button (confirmIntakePrompt), use converse
            // mode so the AI can't call propose_plan_document and bypass the intake wizard.
            mode: confirmIntakePrompt ? MODES.CONVERSE : classifiedMode,
            intakeOptions,
            confirmIntakePrompt,
            needsExtendedThinking: intakeOptions ? false : needsExtendedThinking,
            needsDataConsult,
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
