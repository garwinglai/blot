/**
 * Chat API Route
 *
 * This endpoint receives messages from the frontend and processes them
 * through our LangGraph agent system with X posting capabilities.
 *
 * POST /api/chat
 * Body: { message: string, campaignId: string }
 */

import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { runXPostingGraph } from "@/lib/agents/x-posting-graph";
import { HumanMessage, AIMessage, SystemMessage } from "@langchain/core/messages";

export async function POST(request) {
  try {
    console.log("📨 Received chat request");

    // Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      console.error("❌ Unauthorized chat request");
      return NextResponse.json(
        { error: "Unauthorized - Please sign in to use chat" },
        { status: 401 }
      );
    }

    // Parse the request body
    const body = await request.json();
    const { message, campaignId, isRetry, isButtonAction } = body;

    if (!campaignId) {
      return NextResponse.json(
        { error: "Campaign ID is required" },
        { status: 400 }
      );
    }

    // Verify campaign exists and belongs to user, and fetch graph_state
    const { data: campaign, error: campaignError } = await supabase
      .from("campaigns")
      .select("id, graph_state")
      .eq("id", campaignId)
      .eq("user_id", user.id)
      .single();

    if (campaignError || !campaign) {
      console.error("❌ Campaign not found or unauthorized:", campaignError);
      return NextResponse.json(
        { error: "Campaign not found or you don't have access to it" },
        { status: 404 }
      );
    }

    let userMessage = null;
    console.log("retry", isRetry, "isButtonAction", isButtonAction);

    //Checking if it's a retry to openAI or first pass from create message so that it doesn't save duplicate.
    // Also skip saving if it's a button action (approve/modify/cancel)
    if (!isRetry && !isButtonAction) {
      // Save user message to database
      const { data, error: userMsgError } = await supabase
        .from("messages")
        .insert({
          campaign_id: campaignId,
          role: "user",
          content: message,
        })
        .select()
        .single();

      userMessage = data;

      if (userMsgError) {
        console.error("❌ Failed to save user message:", userMsgError);
        return NextResponse.json(
          { error: "Failed to save message" },
          { status: 500 }
        );
      }

      console.log("✅ User message saved to database");
    } else if (isButtonAction) {
      console.log("⚡ Button action - skipping user message save");
    }
    // Check if OpenAI API key is configured
    if (!process.env.OPENAI_API_KEY) {
      console.error("❌ OpenAI API key not configured");
      return NextResponse.json(
        {
          error:
            "OpenAI API key not configured. Please add OPENAI_API_KEY to your .env.local file.",
        },
        { status: 500 }
      );
    }

    // Create or restore graph state
    let initialState;
    if (campaign.graph_state) {
      console.log("📦 Resuming from saved graph state");
      // Resume from previous state
      // Reconstruct LangChain message objects from saved state
      const restoredMessages = campaign.graph_state.messages?.map((msg) => {
        // Check if it's already a LangChain message object
        if (typeof msg._getType === 'function') {
          return msg;
        }
        // Reconstruct from serialized data based on message type
        const msgType = msg.type || msg.constructor?.name?.toLowerCase() || '';
        if (msgType.includes('human')) {
          return new HumanMessage(msg.content);
        } else if (msgType.includes('ai')) {
          return new AIMessage(msg.content);
        } else if (msgType.includes('system')) {
          return new SystemMessage(msg.content);
        }
        // Default to HumanMessage if unknown
        return new HumanMessage(msg.content || '');
      }) || [];
      
      initialState = {
        ...campaign.graph_state,
        messages: [
          ...restoredMessages,
          new HumanMessage(message)
        ],
      };
    } else {
      console.log("🆕 Starting fresh graph state");
      // Fresh start
      initialState = {
        messages: [new HumanMessage(message)],
        userId: user.id,
        campaignId: campaignId,
        currentStep: "start",
      };
    }

    console.log("🚀 Running X Posting graph from step:", initialState.currentStep);

    // Run the LangGraph workflow
    const result = await runXPostingGraph(initialState);

    console.log("✅ Chat completed successfully. Final step:", result.currentStep);

    // Save updated graph state to campaign
    // We save the entire state so we can resume conversations
    const { error: updateError } = await supabase
      .from("campaigns")
      .update({ graph_state: result })
      .eq("id", campaignId);

    if (updateError) {
      console.error("⚠️ Failed to save graph state:", updateError);
      // Don't fail the request, just log it
    } else {
      console.log("✅ Graph state saved to campaign");
    }

    // Extract the AI's response from the final state
    // Handle both fresh messages (with _getType method) and restored messages (plain objects)
    const aiMessages = result.messages.filter((msg) => {
      if (typeof msg._getType === 'function') {
        return msg._getType() === "ai";
      }
      // For restored messages from DB, check the type or role property
      return msg.type === "ai" || msg.role === "assistant" || msg.constructor?.name === "AIMessage";
    });
    const latestResponse = aiMessages[aiMessages.length - 1];
    const aiContent = latestResponse?.content || "No response generated";

    // Check if the latest AI message has approval buttons
    const showApprovalButtons = latestResponse?.additional_kwargs?.showApprovalButtons || false;
    const postPreview = latestResponse?.additional_kwargs?.postPreview || null;

    // Save AI response to database
    const { data: assistantMessage, error: aiMsgError } = await supabase
      .from("messages")
      .insert({
        campaign_id: campaignId,
        role: "assistant",
        content: aiContent,
        metadata: {
          step: result.currentStep,
          messageCount: result.messages.length,
          showApprovalButtons,
          postPreview,
        },
      })
      .select()
      .single();

    console.log("assistentMessage:", assistantMessage);

    if (aiMsgError) {
      console.error("❌ Failed to save AI message:", aiMsgError);
      // Don't return error - user already got the response
    } else {
      console.log("✅ AI message saved to database");
    }

    // Return the response with enhanced metadata
    return NextResponse.json({
      success: true,
      response: aiContent,
      userMessage,
      assistantMessage,
      metadata: {
        step: result.currentStep,
        messageCount: result.messages.length,
        awaitingApproval: result.awaitingApproval,
        intent: result.intent,
        gatheringComplete: result.gatheringComplete,
      },
    });
  } catch (error) {
    console.error("❌ Chat API Error:", error);

    return NextResponse.json(
      {
        error: "Failed to process message",
        details: error.message,
      },
      { status: 500 }
    );
  }
}

/**
 * Health check endpoint
 */
export async function GET() {
  return NextResponse.json({
    status: "ok",
  });
}
