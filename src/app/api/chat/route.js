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
import { runXPostingGraph } from "@/lib/agents/graphs/social-posting-graph";
import {
  HumanMessage,
  AIMessage,
  SystemMessage,
} from "@langchain/core/messages";
import { checkUsageLimit } from "@/utils/usage-check";

export async function POST(request) {
  try {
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

    // Check usage limit BEFORE processing
    const usageCheck = await checkUsageLimit(user.id);

    if (!usageCheck.allowed) {
      console.log(`🚫 Usage limit exceeded for user ${user.id}:`, {
        currentUsage: usageCheck.currentUsage,
        limit: usageCheck.limit,
        plan: usageCheck.plan,
      });

      return NextResponse.json(
        {
          error: "Usage limit exceeded",
          message: `You've used ${usageCheck.currentUsage.toLocaleString()} of ${usageCheck.limit.toLocaleString()} tokens this month. Please upgrade to continue using Blot.`,
          currentUsage: usageCheck.currentUsage,
          limit: usageCheck.limit,
          plan: usageCheck.plan,
          upgradeRequired: true,
        },
        { status: 403 }
      );
    }

    // Log usage status if approaching limit (optional, for monitoring)
    if (usageCheck.percentage > 80) {
      console.log(
        `⚠️ User ${user.id} is at ${usageCheck.percentage.toFixed(1)}% of limit (${usageCheck.currentUsage}/${usageCheck.limit})`
      );
    }

    // Parse the request body
    const body = await request.json();
    const {
      message,
      campaignId,
      isRetry,
      isButtonAction,
      approvalMessageId,
      approvalAction,
    } = body;

    if (!campaignId) {
      return NextResponse.json(
        { error: "Campaign ID is required" },
        { status: 400 }
      );
    }

    // If this is a button action with approval, update the message metadata
    if (isButtonAction && approvalMessageId && approvalAction) {
      console.log(
        `💾 Saving approval action: ${approvalAction} for message: ${approvalMessageId}`
      );

      // Fetch current message to get metadata
      const { data: currentMessage } = await supabase
        .from("messages")
        .select("metadata")
        .eq("id", approvalMessageId)
        .single();

      // Update message with approval action in metadata
      const { error: updateError } = await supabase
        .from("messages")
        .update({
          metadata: {
            ...(currentMessage?.metadata || {}),
            approvalAction: approvalAction,
          },
        })
        .eq("id", approvalMessageId);

      if (updateError) {
        console.error("⚠️ Failed to save approval action:", updateError);
      } else {
        console.log("✅ Approval action saved to database");
      }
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
    console.log("retry: ", isRetry, "isButtonAction: ", isButtonAction);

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
    } else if (isButtonAction) {
      console.log("⚡ Button action - skipping user message save");
    }
    // Check if OpenAI API key is configured
    if (!process.env.OPENAI_API_KEY) {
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
      const restoredMessages =
        campaign.graph_state.messages?.map((msg) => {
          // Check if it's already a LangChain message object
          if (typeof msg._getType === "function") {
            return msg;
          }

          // LangChain serializes messages with a specific structure:
          // { id: [...], lc: 1, type: "constructor", kwargs: { content: "...", ... } }
          // Extract content from the correct location
          const content = msg.kwargs?.content || msg.content || "";

          // Determine message type from the serialized structure
          // Check msg.id array (e.g., ["langchain_core", "messages", "HumanMessage"])
          const idType = msg.id?.[2]?.toLowerCase() || "";
          const msgType =
            msg.type || msg.constructor?.name?.toLowerCase() || "";

          if (idType.includes("human") || msgType.includes("human")) {
            return new HumanMessage(content);
          } else if (idType.includes("ai") || msgType.includes("ai")) {
            return new AIMessage(content);
          } else if (idType.includes("system") || msgType.includes("system")) {
            return new SystemMessage(content);
          }
          // Default to HumanMessage if unknown
          return new HumanMessage(content);
        }) || [];

      initialState = {
        ...campaign.graph_state,
        messages: [...restoredMessages, new HumanMessage(message)],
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

    console.log(
      "🚀 Running X Posting graph from step:",
      initialState.currentStep
    );

    // Run the LangGraph workflow
    const result = await runXPostingGraph(initialState);

    // Save updated graph state to campaign
    // We save the entire state so we can resume conversations
    const { error: updateError } = await supabase
      .from("campaigns")
      .update({ graph_state: result })
      .eq("id", campaignId);

    if (updateError) {
      console.error("⚠️ Failed to save graph state:", updateError);
      // Don't fail the request, just log it
    }

    // Extract the AI's response from the final state
    // Handle both fresh messages (with _getType method) and restored messages (plain objects)
    const aiMessages = result.messages.filter((msg) => {
      if (typeof msg._getType === "function") {
        return msg._getType() === "ai";
      }
      // For restored messages from DB, check the type or role property
      return (
        msg.type === "ai" ||
        msg.role === "assistant" ||
        msg.constructor?.name === "AIMessage"
      );
    });
    const latestResponse = aiMessages[aiMessages.length - 1];
    const aiContent = latestResponse?.content || "No response generated";

    // Check if the latest AI message has approval buttons
    const showApprovalButtons =
      latestResponse?.additional_kwargs?.showApprovalButtons || false;
    const postPreview = latestResponse?.additional_kwargs?.postPreview || null;

    // Extract token usage from graph result
    const tokenUsage = result.tokenUsage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
    console.log("🔍 Graph result tokenUsage:", tokenUsage);
    console.log("🔍 Full result keys:", Object.keys(result));
    
    // Estimate user message tokens (rough approximation: ~4 chars per token)
    const userMessageTokens = userMessage ? Math.ceil(message.length / 4) : 0;
    const aiTokensPrompt = tokenUsage.prompt_tokens || 0;
    const aiTokensCompletion = tokenUsage.completion_tokens || 0;
    const aiTokensTotal = tokenUsage.total_tokens || 0;

    // Save AI response to database with token tracking
    const { data: assistantMessage, error: aiMsgError } = await supabase
      .from("messages")
      .insert({
        campaign_id: campaignId,
        role: "assistant",
        content: aiContent,
        tokens_prompt: aiTokensPrompt,
        tokens_completion: aiTokensCompletion,
        tokens_total: aiTokensTotal,
        metadata: {
          step: result.currentStep,
          messageCount: result.messages.length,
          showApprovalButtons,
          postPreview,
        },
      })
      .select()
      .single();

    if (aiMsgError) {
      console.error("❌ Failed to save AI message:", aiMsgError);
      // Don't return error - user already got the response
    } else {
      console.log("✅ AI message saved to database");
    }

    // Update user message with token tracking (if it was saved)
    if (userMessage && !isRetry && !isButtonAction) {
      const { error: userMsgTokenError } = await supabase
        .from("messages")
        .update({
          tokens_prompt: userMessageTokens,
          tokens_completion: 0,
          tokens_total: userMessageTokens,
        })
        .eq("id", userMessage.id);

      if (userMsgTokenError) {
        console.error("❌ Failed to update user message tokens:", userMsgTokenError);
      } else {
        console.log(`✅ User message tokens saved: ${userMessageTokens}`);
      }
    }

    // Update campaign total tokens
    const { data: campaignData, error: campaignDataError } = await supabase
      .from("campaigns")
      .select("total_tokens")
      .eq("id", campaignId)
      .single();

    if (campaignDataError) {
      console.error("❌ Failed to fetch campaign data:", campaignDataError);
    } else {
      const currentCampaignTokens = campaignData?.total_tokens || 0;
      const newTotalTokens = currentCampaignTokens + aiTokensTotal + (userMessageTokens || 0);

      const { error: campaignUpdateError } = await supabase
        .from("campaigns")
        .update({ total_tokens: newTotalTokens })
        .eq("id", campaignId);

      if (campaignUpdateError) {
        console.error("❌ Failed to update campaign tokens:", campaignUpdateError);
      } else {
        console.log(`✅ Campaign tokens updated: ${newTotalTokens} total (added ${aiTokensTotal + (userMessageTokens || 0)})`);
      }
    }

    // Get user's subscription plan for usage tracking
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("subscription_plan")
      .eq("user_id", user.id)
      .single();

    const subscriptionPlan = profile?.subscription_plan || "free";

    // Get current billing period (start of current month)
    const now = new Date();
    const billingPeriodStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
    const billingPeriodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59).toISOString();

    // Insert usage_tracking record for this chat interaction
    // Note: usage_tracking uses individual records per event, not aggregated
    const totalTokensForPeriod = aiTokensTotal + (userMessageTokens || 0);
    
    // Insert a new usage tracking record for this chat interaction
    const { error: usageError } = await supabase
      .from("usage_tracking")
      .insert({
        user_id: user.id,
        event_type: "wabi_sabi", // Token consumption event type
        token_usage: totalTokensForPeriod, // Total tokens used in this interaction
        source: "openai", // AI model source
        billing_period_start: billingPeriodStart,
        billing_period_end: billingPeriodEnd,
        subscription_plan: subscriptionPlan,
        source_metadata: {
          campaign_id: campaignId,
          message_count: result.messages.length,
          tokens_prompt: aiTokensPrompt,
          tokens_completion: aiTokensCompletion,
          user_message_tokens: userMessageTokens,
        },
      });

    if (usageError) {
      console.error("❌ Failed to save usage tracking:", usageError);
      // Don't fail the request, just log it
    } else {
      console.log(`✅ Usage tracking saved: ${totalTokensForPeriod} tokens`);
    }

    console.log(`📊 Token usage tracked: ${totalTokensForPeriod} tokens (${aiTokensPrompt} prompt + ${aiTokensCompletion} completion)`);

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
