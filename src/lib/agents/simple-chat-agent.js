/**
 * Simple Chat Agent - Phase 1
 *
 * This is a basic LangGraph agent that:
 * 1. Takes a user message
 * 2. Sends it to OpenAI
 * 3. Returns the response
 *
 * This is the foundation we'll build on.
 */

import { ChatOpenAI } from "@langchain/openai";
import {
  HumanMessage,
  AIMessage,
  SystemMessage,
} from "@langchain/core/messages";

/**
 * Initialize the OpenAI model
 *
 * We're using GPT-4 for better reasoning capabilities.
 * Temperature controls randomness (0 = deterministic, 1 = creative)
 */
export function createChatModel() {
  return new ChatOpenAI({
    modelName: "gpt-4o-mini", // Using mini for cost efficiency during development
    temperature: 0.7,
    openAIApiKey: process.env.OPENAI_API_KEY,
  });
}

/**
 * Chat Agent Node
 *
 * This function is a "node" in our LangGraph.
 * It receives the current state and returns an updated state.
 *
 * @param {Object} state - The current agent state
 * @returns {Object} - Updated state with AI response
 */
export async function chatAgent(state) {
  console.log("🤖 Chat Agent: Processing message...");

  const model = createChatModel();

  // Get the latest user message from the state
  const messages = state.messages || [];

  // Add system context about Lumi
  const systemMessage = new SystemMessage(
    `You are Lumi, an AI marketing assistant helping with campaign and organic posts on Meta, Instagram, X, and other platforms.

Communication style:
- Keep it SHORT and TO THE POINT
- Mix professional with casual - be friendly but competent
- Only give detailed explanations if user explicitly asks
- Use spacing and clean formatting over heavy styling
- Use **bold** sparingly for key points only
- Avoid excessive bullet points - prefer clean paragraphs with line breaks
- Use headings (## ###) only when organizing multiple sections

Format guidelines:
- Short answer first, details only if needed
- One clear thought per paragraph
- Space between paragraphs for readability
- Save the verbose explanations for when users ask "explain more" or "tell me more"

Your goal: Quick, helpful answers that respect the user's time.`
  );

  // Combine system message with conversation history
  const fullMessages = [systemMessage, ...messages];

  try {
    // Call OpenAI
    const response = await model.invoke(fullMessages);

    console.log("✅ Chat Agent: Received response from OpenAI");

    // Return updated state with the AI's response added to messages
    return {
      messages: [new AIMessage(response.content)],
      currentStep: "completed",
    };
  } catch (error) {
    console.error("❌ Chat Agent Error:", error);

    return {
      messages: [
        new AIMessage(
          "I apologize, but I encountered an error. Please try again."
        ),
      ],
      currentStep: "error",
      result: { error: error.message },
    };
  }
}
