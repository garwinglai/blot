/**
 * Chat API Route
 * 
 * This endpoint receives messages from the frontend and processes them
 * through our LangGraph agent system.
 * 
 * POST /api/chat
 * Body: { message: string, userId?: string }
 */

import { NextResponse } from "next/server";
import { runSimpleChat } from "@/lib/agents/simple-graph";

export async function POST(request) {
  try {
    console.log("📨 Received chat request");

    // Parse the request body
    const body = await request.json();
    const { message, userId } = body;

    // Validate input
    if (!message || typeof message !== "string") {
      return NextResponse.json(
        { error: "Message is required and must be a string" },
        { status: 400 }
      );
    }

    console.log("💬 User message:", message);

    // Check if OpenAI API key is configured
    if (!process.env.OPENAI_API_KEY) {
      console.error("❌ OpenAI API key not configured");
      return NextResponse.json(
        { error: "OpenAI API key not configured. Please add OPENAI_API_KEY to your .env.local file." },
        { status: 500 }
      );
    }

    // Run the LangGraph workflow
    const result = await runSimpleChat(message, userId);

    console.log("✅ Chat completed successfully");

    // Extract the AI's response from the final state
    const aiMessages = result.messages.filter(
      (msg) => msg._getType() === "ai"
    );
    const latestResponse = aiMessages[aiMessages.length - 1];

    // Return the response
    return NextResponse.json({
      success: true,
      response: latestResponse?.content || "No response generated",
      metadata: {
        step: result.currentStep,
        messageCount: result.messages.length,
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
    message: "Chat API is running",
    openAiConfigured: !!process.env.OPENAI_API_KEY,
  });
}

