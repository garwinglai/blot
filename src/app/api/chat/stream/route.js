/**
 * Streaming Chat API Route
 * POST /api/chat/stream - Send a message and stream AI response via SSE
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { chatStream, generateTitle } from "@/lib/ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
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

    // Verify conversation belongs to user
    const { data: conversation, error: convError } = await supabase
      .from("conversations")
      .select("id, title")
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

    // Fetch user data for context
    const userData = await fetchUserData(supabase, user.id, mentions);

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

          // Stream AI response
          const responseStream = chatStream({
            message: content,
            mentions,
            userData,
            history: history || [],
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

/**
 * Fetch user data needed for context injection
 */
async function fetchUserData(supabase, userId, mentions) {
  const userData = {
    assets: [],
    brandKit: null,
    integrations: [],
    figmaAssets: [],
  };

  const needsAssets = mentions?.assets?.length > 0;
  const needsBrand = mentions?.brand?.length > 0;
  const needsIntegrations = mentions?.integrations?.length > 0;

  const promises = [];

  if (needsAssets) {
    promises.push(
      supabase
        .from("assets")
        .select("id, file_name, file_type, mime_type")
        .eq("user_id", userId)
        .then(({ data }) => {
          userData.assets = data || [];
        })
    );
  }

  if (needsBrand) {
    promises.push(
      supabase
        .from("branding")
        .select("brand_colors, typography_styles, brand_voice")
        .eq("business_id", userId)
        .single()
        .then(({ data }) => {
          if (data) {
            userData.brandKit = {
              colors: data.brand_colors || [],
              typography: data.typography_styles || {},
              voice: data.brand_voice || [],
            };
          }
        })
    );
  }

  if (needsIntegrations) {
    promises.push(
      supabase
        .from("user_integrations")
        .select("platform, metadata, is_active, last_synced_at")
        .eq("user_id", userId)
        .eq("is_active", true)
        .then(({ data }) => {
          userData.integrations = data || [];
        })
    );

    if (mentions?.integrations?.includes("figma")) {
      promises.push(
        supabase
          .from("brand_assets")
          .select("name, asset_type, value")
          .eq("user_id", userId)
          .eq("source", "figma")
          .then(({ data }) => {
            userData.figmaAssets = data || [];
          })
      );
    }
  }

  await Promise.all(promises);
  return userData;
}
