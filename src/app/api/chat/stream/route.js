/**
 * Streaming Chat API Route
 * POST /api/chat/stream - Send a message and stream AI response via SSE
 * Thin wrapper: auth, validation, load context, then delegate to streamHandler.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { buildCampaignAnalystPrompt } from "@/lib/ai";
import { checkUserDailyLimit } from "@/lib/utils/rateLimit";
import { fetchUserData, fetchBrandContext } from "@/services/data-context";
import { fetchCampaignContext } from "@/services/meta";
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

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SSE_HEADERS = {
  "Content-Type": "text/event-stream",
  "Cache-Control": "no-cache",
  Connection: "keep-alive",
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

    // Per-user daily token cap check
    const userLimit = await checkUserDailyLimit(user.id, supabase);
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

    const { data: conversation, error: convError } = await supabase
      .from("conversations")
      .select("id, title, total_tokens, metadata")
      .eq("id", conversationId)
      .eq("user_id", user.id)
      .single();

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

    const { data: history } = await supabase
      .from("chat_messages")
      .select("role, content, metadata")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    const campaignId = conversation.metadata?.campaign_id;
    let systemPromptOverride;
    let brandKit = null;
    let businessProfile = null;
    let shouldWebSearch = false;
    let intakeOptions = null;
    let classifiedMode = MODES.CONVERSE;

    if (campaignId) {
      // ── Campaign-specific route (deterministic short-circuit) ──
      const { summary } = await fetchCampaignContext(campaignId, {});
      systemPromptOverride = buildCampaignAnalystPrompt(summary || "");
      classifiedMode = MODES.ANALYZE;
    } else if (intakeBulkAnswers) {
      // ── Bulk intake short-circuit — handled below ──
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
      // ── Run LLM classifier ──
      const classification = await classifyMode({
        content,
        recentMessages: (history || []).slice(-5),
        metadata: {
          active_plan_id: conversation.metadata?.active_plan_id,
          plan_status: conversation.metadata?.plan_status,
          campaign_id: conversation.metadata?.campaign_id,
          intakeBulkAnswers,
          intakeDeferredAnswers,
        },
      });
      classifiedMode = classification.mode;
      shouldWebSearch = classification.needs_web_search;

      // Load context (always — brand kit, business profile)
      const [kit, brandContext] = await Promise.all([
        buildBrandKit(supabase, user.id),
        fetchBrandContext(supabase, user.id),
      ]);
      brandKit = kit;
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
      });

      // Knowledge block injection from classifier topics
      for (const topic of classification.knowledge_topics || []) {
        const block = getKnowledgeBlockForTopic(topic);
        if (block) systemPromptOverride += `\n${block}`;
      }

      // ── Plan mode: intake logic ──
      if (classifiedMode === MODES.PLAN) {
        const intakeAnswerCount = Object.keys(intakeState?.answers || {}).length;
        const isActiveIntake = intakeState?.status === "active" && intakeAnswerCount < 5;

        // Compute intake options for fresh intake
        const isFreshIntake = !intakeCancel && !intakeDeferredAnswers
          && intakeAnswerCount === 0 && intakeState?.status !== "complete";
        if (isFreshIntake) {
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
          intakeOptions = computeIntakeOptions(kit, userAssets.filter((a) => a.url));
          systemPromptOverride += `\n\n[FRESH INTAKE ACTIVE] The intake questionnaire UI is about to appear below your message. Your response MUST be 1-2 sentences max. Dynamically acknowledge what the user asked for. Do NOT ask any questions — the UI handles all intake questions. Do NOT list what you'll help with or explain the process. Just a brief, confident acknowledgment.`;
        }

        // Inject deferred intake context
        if (intakeDeferredAnswers) {
          const partialState = {
            status: "partial",
            concrete_answers: intakeDeferredAnswers.concrete,
            deferred_keys: intakeDeferredAnswers.deferred,
            started_at: new Date().toISOString(),
          };
          await supabase.from("conversations").update({
            metadata: { ...conversation.metadata, intake_state: partialState },
          }).eq("id", conversationId).eq("user_id", user.id);

          const concreteEntries = Object.entries(intakeDeferredAnswers.concrete || {});
          const concreteContext = concreteEntries
            .map(([k, v]) => `- ${k}: ${v?.label || v?.value || JSON.stringify(v)}`)
            .join("\n");
          const deferredList = (intakeDeferredAnswers.deferred || []).map(k => k.replace(/_/g, " ")).join(", ");

          systemPromptOverride += `\n\n[DEFERRED INTAKE] The user answered some intake questions but needs help with others.
Concrete answers:
${concreteContext}
Deferred questions (need discussion): ${deferredList}

INSTRUCTIONS:
- Ask about the deferred questions ONE AT A TIME, starting with the first.
- Provide context, recommendations, and help the user decide.
- After ALL deferred questions are resolved, call propose_plan_document with all answers.
- Do NOT generate the plan until all questions are resolved.`;
        }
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

    // Run DB operations in parallel: mode metadata update + user message insert + userData fetch
    const existingMeta = conversation?.metadata || {};
    const metaUpdatePromise = existingMeta.mode !== classifiedMode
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
        metadata: { mentions, ...(imageUrlsForMessage?.length > 0 && { image_urls: imageUrlsForMessage }) },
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

          if (shouldWebSearch) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "thinking", step: "Searching the web..." })}\n\n`));
            const searchResults = await fetchWebSearchResults(content, {
              businessName: brandKit?.business_name,
              nicheCategory: brandKit?.industry_category || brandKit?.industry,
            });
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
            mode: classifiedMode,
            intakeOptions,
          });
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
