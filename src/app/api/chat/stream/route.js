/**
 * Streaming Chat API Route
 * POST /api/chat/stream - Send a message and stream AI response via SSE
 * Thin wrapper: auth, validation, load context, then delegate to streamHandler.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { buildCampaignAnalystPrompt, buildHomeActionsPrompt } from "@/lib/ai";
import { checkUserDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";
import { fetchUserData, fetchBrandContext } from "@/services/data-context";
import { fetchCampaignContext } from "@/services/meta";
import { buildBrandKit } from "@/lib/brand";
import { runStreamController } from "./streamHandler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // Vercel Pro: allow multi-step image pipelines to complete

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

    const { conversationId, content, mentions, model, aspectRatio, layoutId, imageUrls = [] } = await request.json();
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

    const { data: history } = await supabase
      .from("chat_messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    const campaignId = conversation.metadata?.campaign_id;
    let systemPromptOverride;
    let brandKit = null;
    if (campaignId) {
      const { summary } = await fetchCampaignContext(campaignId, {});
      // TODO: Campaign prompt review
      systemPromptOverride = buildCampaignAnalystPrompt(summary || "");
      console.log("not going into campaign.")
    } else {
      // Build structured brand kit (for tools) and text context (for prompt) in parallel
      const [kit, brandContext] = await Promise.all([
        buildBrandKit(supabase, user.id),
        fetchBrandContext(supabase, user.id),
      ]);
      brandKit = kit;
      systemPromptOverride = buildHomeActionsPrompt(brandContext);
      if (conversation?.metadata?.pending_image_request) {
        systemPromptOverride += "\n\nDRAFT AVAILABLE: The user previously rejected an image request. It is saved as a draft. When they say 'continue', 'change X', or 'revise', use is_edit=true.";
      }
      if (conversation?.metadata?.campaign_draft_id) {
        systemPromptOverride += `\n\nCONFIRMED CAMPAIGN DRAFT: campaign_draft_id=${conversation.metadata.campaign_draft_id}. Creatives are auto-generated after draft approval. If the user asks to regenerate creatives or try a different angle, call propose_creative_batch with draft_id="${conversation.metadata.campaign_draft_id}".`;
      }
    }

    console.log("Built brand kit: ", brandKit);
    console.log("systempPromptOverride: ", systemPromptOverride)

    const userData = systemPromptOverride ? null : await fetchUserData(supabase, user.id, mentions);
    console.log("userData: ", userData)

    const { data: userMessage, error: userMsgError } = await supabase
      .from("chat_messages")
      .insert({
        conversation_id: conversationId,
        role: "user",
        content,
        metadata: { mentions, ...(imageUrls?.length > 0 && { image_urls: imageUrls }) },
      })
      .select()
      .single();

    if (userMsgError) {
      console.error("Failed to save user message:", userMsgError);
      return new Response(
        JSON.stringify({ error: "Failed to save message" }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        try {
          await runStreamController({
            controller,
            encoder,
            userMessage,
            content,
            history: history || [],
            systemPromptOverride: systemPromptOverride || null,
            userData,
            mentions: mentions || {},
            useTools: Boolean(systemPromptOverride),
            model: model || null,
            aspectRatio: aspectRatio || null,
            layoutId: layoutId || null,
            imageUrls: imageUrls || [],
            brandKit,
            userId: user.id,
            conversationId,
            conversation,
            supabase,
          });
        } catch (error) {
          console.error("Streaming error:", error);
          try {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ type: "error", error: error.message })}\n\n`)
            );
            controller.close();
          } catch (_) {
            // controller may already be closed (client disconnected)
          }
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

