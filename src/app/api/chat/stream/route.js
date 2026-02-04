/**
 * Streaming Chat API Route
 * POST /api/chat/stream - Send a message and stream AI response via SSE
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { chatStream, generateTitle, buildCampaignAnalystPrompt } from "@/lib/ai";
import { fetchUserData } from "@/services/data-context";
import { fetchCampaignContext } from "@/services/meta";
import { checkDailyLimit, incrementUsage } from "@/lib/utils/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    // Check rate limit before processing
    const tokenLimit = checkDailyLimit("chat_tokens");
    if (!tokenLimit.allowed) {
      return new Response(
        JSON.stringify({
          error: "Daily token limit reached",
          message: `Platform has used ${tokenLimit.current.toLocaleString()} of ${tokenLimit.limit.toLocaleString()} daily tokens. Try again tomorrow.`,
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      );
    }

    // Authenticate user
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Parse request body
    const { conversationId, content, mentions } = await request.json();

    if (!conversationId || !content) {
      return new Response(
        JSON.stringify({ error: "conversationId and content are required" }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }

    // Verify conversation belongs to user (include metadata for campaign-scoped chats)
    const { data: conversation, error: convError } = await supabase
      .from("conversations")
      .select("id, title, metadata")
      .eq("id", conversationId)
      .eq("user_id", user.id)
      .single();

    if (convError || !conversation) {
      return new Response(
        JSON.stringify({ error: "Conversation not found" }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }

    // Get conversation history
    const { data: history } = await supabase
      .from("chat_messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    const campaignId = conversation.metadata?.campaign_id;
    let systemPromptOverride;

    if (campaignId) {
      const { summary } = await fetchCampaignContext(campaignId, {});
      systemPromptOverride = buildCampaignAnalystPrompt(summary || "");
    }

    // Fetch user data for context (only used when not campaign-scoped)
    const userData = systemPromptOverride ? null : await fetchUserData(supabase, user.id, mentions);

    // Save user message first
    const { data: userMessage, error: userMsgError } = await supabase
      .from("chat_messages")
      .insert({
        conversation_id: conversationId,
        role: "user",
        content,
        metadata: { mentions },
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

    // Create readable stream for SSE
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          // Send user message ID first
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "user_message", message: userMessage })}\n\n`)
          );

          let fullContent = "";
          let tokens = { prompt: 0, completion: 0, total: 0 };

          // Stream AI response (campaign-scoped uses analyst system prompt; else default mention-based)
          const responseStream = chatStream({
            message: content,
            mentions,
            userData,
            history: history || [],
            ...(systemPromptOverride && { systemPrompt: systemPromptOverride }),
          });

          for await (const chunk of responseStream) {
            if (chunk.done) {
              fullContent = chunk.content;
              tokens = chunk.tokens || tokens;
            } else {
              // Send each chunk as it arrives
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ type: "chunk", content: chunk.content })}\n\n`)
              );
            }
          }

          // Track token usage for rate limiting
          if (tokens.total > 0) {
            incrementUsage("chat_tokens", tokens.total);
          }

          // Save complete assistant message
          const { data: assistantMessage, error: aiMsgError } = await supabase
            .from("chat_messages")
            .insert({
              conversation_id: conversationId,
              role: "assistant",
              content: fullContent,
              tokens_prompt: tokens.prompt,
              tokens_completion: tokens.completion,
              tokens_total: tokens.total,
            })
            .select()
            .single();

          if (aiMsgError) {
            console.error("Failed to save assistant message:", aiMsgError);
          }

          // Update conversation total tokens
          await supabase
            .from("conversations")
            .update({
              total_tokens: (conversation.total_tokens || 0) + tokens.total,
              updated_at: new Date().toISOString(),
            })
            .eq("id", conversationId);

          // Generate title if first message
          if (!conversation.title && history?.length === 0) {
            try {
              const title = await generateTitle(content);
              await supabase
                .from("conversations")
                .update({ title })
                .eq("id", conversationId);
            } catch (titleError) {
              console.error("Failed to generate title:", titleError);
            }
          }

          // Send done event with assistant message
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "done", message: assistantMessage, tokens })}\n\n`)
          );

          controller.close();
        } catch (error) {
          console.error("Streaming error:", error);
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ type: "error", error: error.message })}\n\n`)
          );
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
      },
    });
  } catch (error) {
    console.error("Chat Stream API Error:", error);
    return new Response(
      JSON.stringify({ error: "Failed to process message", details: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}

