/**
 * Chat API Route
 * POST /api/chat - Send a message and get AI response
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { chat, generateTitle } from "@/lib/ai";

export async function POST(request) {
  try {
    // Authenticate user
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Parse request body
    const { conversationId, content, mentions } = await request.json();

    if (!conversationId || !content) {
      return NextResponse.json(
        { error: "conversationId and content are required" },
        { status: 400 }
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
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }

    // Get conversation history
    const { data: history } = await supabase
      .from("chat_messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });

    // Fetch user data for context (assets, brand kit, integrations)
    const userData = await fetchUserData(supabase, user.id, mentions);

    // Save user message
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
      return NextResponse.json(
        { error: "Failed to save message" },
        { status: 500 }
      );
    }

    // Get AI response
    const response = await chat({
      message: content,
      mentions,
      userData,
      history: history || [],
    });

    // Save assistant message
    const { data: assistantMessage, error: aiMsgError } = await supabase
      .from("chat_messages")
      .insert({
        conversation_id: conversationId,
        role: "assistant",
        content: response.content,
        tokens_prompt: response.tokens.prompt,
        tokens_completion: response.tokens.completion,
        tokens_total: response.tokens.total,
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
        total_tokens: (conversation.total_tokens || 0) + response.tokens.total,
        updated_at: new Date().toISOString(),
      })
      .eq("id", conversationId);

    // Generate title if this is the first message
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

    return NextResponse.json({
      success: true,
      userMessage,
      assistantMessage,
      tokens: response.tokens,
    });

  } catch (error) {
    console.error("Chat API Error:", error);
    return NextResponse.json(
      { error: "Failed to process message", details: error.message },
      { status: 500 }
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

  // Only fetch what's mentioned to save queries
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
        .then(({ data }) => { userData.assets = data || []; })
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
        .then(({ data }) => { userData.integrations = data || []; })
    );

    // Also fetch Figma assets if Figma is mentioned
    if (mentions?.integrations?.includes('figma')) {
      promises.push(
        supabase
          .from("brand_assets")
          .select("name, asset_type, value")
          .eq("user_id", userId)
          .eq("source", "figma")
          .then(({ data }) => { userData.figmaAssets = data || []; })
      );
    }
  }

  await Promise.all(promises);
  return userData;
}
