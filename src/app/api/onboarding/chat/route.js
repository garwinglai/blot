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
import { runOnboardingGraph } from "@/lib/agents/graphs/onboarding-graph";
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

      const savedState = userProfile.onboarding_state;

      // Reconstruct LangChain message objects from saved state
      const restoredMessages = (savedState.messages || []).map((msg) => {
        const messageType = msg.kwargs?.content ? msg.id?.[2] : null;

        if (messageType === "AIMessage") {
          const aiMsg = new AIMessage(msg.kwargs.content);
          // Restore additional_kwargs (skip button metadata, etc.)
          if (msg.kwargs.additional_kwargs) {
            aiMsg.additional_kwargs = msg.kwargs.additional_kwargs;
          }
          return aiMsg;
        } else if (messageType === "HumanMessage") {
          return new HumanMessage(msg.kwargs.content);
        } else if (messageType === "SystemMessage") {
          return new SystemMessage(msg.kwargs.content);
        }

        // Fallback: try to infer from structure
        console.warn("⚠️ Unknown message type, attempting fallback:", msg);
        return new HumanMessage(msg.kwargs?.content || "");
      });

      // Append the new user message to continue the conversation
      restoredMessages.push(new HumanMessage(message));

      // Restore the full state
      initialState = {
        messages: restoredMessages,
        userId: user.id,
        businessInfo: savedState.businessInfo || {},
        brandInfo: savedState.brandInfo || {},
        gatheringComplete: savedState.gatheringComplete || false,
        onboardingComplete: savedState.onboardingComplete || false,
        currentStep: savedState.currentStep || "gathering_info",
        missingInfo: savedState.missingInfo || [],
      };

      // Handle skip - set field to null BEFORE running graph
      if (isSkip && skipField && skipContext) {
        console.log(`⏭️ Processing skip for ${skipField} in ${skipContext}`);
        if (skipContext === "businessInfo") {
          initialState.businessInfo[skipField] = null;
        } else if (skipContext === "brandInfo") {
          initialState.brandInfo[skipField] = null;
        }
        console.log(
          `✅ Set ${skipContext}.${skipField} = null for skip`
        );
      }

      console.log("✅ Restored state:", {
        messageCount: restoredMessages.length,
        currentStep: initialState.currentStep,
        businessInfo: initialState.businessInfo,
        brandInfo: initialState.brandInfo,
      });
    } else {
      console.log("🆕 Starting fresh onboarding");

      // Fresh start - include initial greeting message
      const initialGreeting = new AIMessage(
        "Welcome to Blot! 👋\n\nI'm here to help you get started. Let's learn about your business so I can create amazing marketing content for you.\n\nTo get started, can you tell me your business name?"
      );

      initialState = {
        messages: [initialGreeting, new HumanMessage(message)],
        userId: user.id,
        businessInfo: {}, // Initialize empty business info
        brandInfo: {}, // Initialize empty brand info
        gatheringComplete: false,
        onboardingComplete: false,
        currentStep: "start",
        missingInfo: [],
      };

      // Handle skip for first-time users too
      if (isSkip && skipField && skipContext) {
        console.log(`⏭️ Processing skip for ${skipField} in ${skipContext}`);
        if (skipContext === "businessInfo") {
          initialState.businessInfo[skipField] = null;
        } else if (skipContext === "brandInfo") {
          initialState.brandInfo[skipField] = null;
        }
        console.log(`✅ Set ${skipContext}.${skipField} = null for skip`);
      }
    }

    console.log(
      "🚀 Running onboarding graph from step:",
      initialState.currentStep
    );

    // Run the LangGraph workflow
    const result = await runOnboardingGraph(initialState);

    // Save updated onboarding state to user profile (upsert to create if doesn't exist)
    const { error: updateError } = await supabase
      .from("user_profiles")
      .upsert(
        {
          user_id: user.id,
          onboarding_state: result,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id",
        }
      );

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
