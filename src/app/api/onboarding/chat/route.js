/**
 * Onboarding Chat API Route
 *
 * This endpoint handles the conversational onboarding process,
 * collecting business and brand information from users.
 *
 * POST /api/onboarding/chat
 * Body: { message: string }
 */

import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { runOnboardingGraph } from "@/lib/agents/onboarding-graph";
import {
  HumanMessage,
  AIMessage,
  SystemMessage,
} from "@langchain/core/messages";

export async function POST(request) {
  try {
    // Authenticate user
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      console.error("❌ Unauthorized onboarding request");
      return NextResponse.json(
        { error: "Unauthorized - Please sign in to continue" },
        { status: 401 }
      );
    }

    // Parse the request body
    const body = await request.json();
    const { message, isSkip, skipField, skipContext } = body;

    if (!message || !message.trim()) {
      return NextResponse.json(
        { error: "Message is required" },
        { status: 400 }
      );
    }

    // Get user's current onboarding state from user_profiles
    const { data: userProfile, error: profileError } = await supabase
      .from("user_profiles")
      .select("onboarding_state")
      .eq("user_id", user.id)
      .single();

    if (profileError && profileError.code !== "PGRST116") {
      // PGRST116 = no rows returned, which is fine for first-time users
      console.error("❌ Failed to fetch user profile:", profileError);
      // Continue anyway - we'll create a fresh state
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

    // Create or restore onboarding state
    let initialState;
    if (userProfile?.onboarding_state) {
      console.log("📦 Resuming from saved onboarding state");

      // Reconstruct LangChain message objects from saved state
      const restoredMessages =
        userProfile.onboarding_state.messages?.map((msg) => {
          // Check if it's already a LangChain message object
          if (typeof msg._getType === "function") {
            return msg;
          }
          // Reconstruct from serialized data based on message type
          const msgType =
            msg.type || msg.constructor?.name?.toLowerCase() || "";
          if (msgType.includes("human")) {
            return new HumanMessage(msg.content);
          } else if (msgType.includes("ai")) {
            return new AIMessage(msg.content);
          } else if (msgType.includes("system")) {
            return new SystemMessage(msg.content);
          }
          // Default to HumanMessage if unknown
          return new HumanMessage(msg.content || "");
        }) || [];

      initialState = {
        ...userProfile.onboarding_state,
        messages: [...restoredMessages, new HumanMessage(message)],
        userId: user.id,
        // Ensure businessInfo and brandInfo exist
        businessInfo: userProfile.onboarding_state.businessInfo || {},
        brandInfo: userProfile.onboarding_state.brandInfo || {},
      };

      // Handle skip action by setting field to null
      if (isSkip && skipField && skipContext) {
        console.log(`⏭️ Skip action: ${skipContext}.${skipField}`);
        if (skipContext === "businessInfo") {
          initialState.businessInfo = {
            ...initialState.businessInfo,
            [skipField]: null,
          };
        } else if (skipContext === "brandInfo") {
          initialState.brandInfo = {
            ...initialState.brandInfo,
            [skipField]: null,
          };
        }
      }
    } else {
      console.log("🆕 Starting fresh onboarding");
      
      // Fresh start - similar to x-posting initial state
      initialState = {
        messages: [new HumanMessage(message)],
        userId: user.id,
        businessInfo: {},  // Initialize empty business info
        brandInfo: {},     // Initialize empty brand info
        gatheringComplete: false,
        onboardingComplete: false,
        currentStep: "start",
        missingInfo: [],
      };

      // Handle skip action for first-time users too
      if (isSkip && skipField && skipContext) {
        console.log(`⏭️ Skip action (new user): ${skipContext}.${skipField}`);
        if (skipContext === "businessInfo") {
          initialState.businessInfo[skipField] = null;
        } else if (skipContext === "brandInfo") {
          initialState.brandInfo[skipField] = null;
        }
      }
    }

    console.log(
      "🚀 Running onboarding graph from step:",
      initialState.currentStep
    );

    // Run the LangGraph workflow
    const result = await runOnboardingGraph(initialState);

    // Save updated onboarding state to user profile
    const { error: updateError } = await supabase
      .from("user_profiles")
      .update({
        onboarding_state: result,
      })
      .eq("user_id", user.id);

    if (updateError) {
      console.error("⚠️ Failed to save onboarding state:", updateError);
      // Don't fail the request, just log it
    } else {
      console.log("✅ Onboarding state saved to user profile");
    }

    // Extract the AI's response from the final state
    const aiMessages = result.messages.filter((msg) => {
      if (typeof msg._getType === "function") {
        return msg._getType() === "ai";
      }
      return (
        msg.type === "ai" ||
        msg.role === "assistant" ||
        msg.constructor?.name === "AIMessage"
      );
    });
    const latestResponse = aiMessages[aiMessages.length - 1];
    const aiContent = latestResponse?.content || "No response generated";

    // Extract skip button metadata
    const showSkipButton =
      latestResponse?.additional_kwargs?.showSkipButton || false;
    const skipButtonField =
      latestResponse?.additional_kwargs?.skipField || null;
    const skipButtonContext =
      latestResponse?.additional_kwargs?.skipContext || null;

    console.log("📤 API Response - Skip metadata:", {
      showSkipButton,
      skipButtonField,
      skipButtonContext,
      additional_kwargs: latestResponse?.additional_kwargs,
    });

    // Return the response with metadata
    return NextResponse.json({
      success: true,
      response: aiContent,
      metadata: {
        gatheringComplete: result.gatheringComplete,
        onboardingComplete: result.onboardingComplete,
        currentStep: result.currentStep,
        missingInfo: result.missingInfo || [],
        showSkipButton,
        skipField: skipButtonField,
        skipContext: skipButtonContext,
      },
    });
  } catch (error) {
    console.error("❌ Onboarding API Error:", error);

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
    endpoint: "onboarding-chat",
  });
}
