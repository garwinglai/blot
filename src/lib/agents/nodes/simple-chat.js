/**
 * Simple Chat Node
 * 
 * Basic chat agent for simple conversations.
 * This is the foundation for more complex agents.
 */

import { createMiniModel } from "../core/models.js";
import { AIMessage, SystemMessage } from "@langchain/core/messages";

/**
 * Chat Agent Node
 * Basic conversational agent
 */
export async function chatAgent(state) {
  console.log("🤖 Chat Agent: Processing message...");

  const model = createMiniModel();
  const messages = state.messages || [];

  // Add system context about Blot
  const systemMessage = new SystemMessage(
    `You are Blot, an AI marketing assistant helping with campaign and organic posts on Meta, Instagram, X, and other platforms.

Communication style:
- Keep it SHORT and TO THE POINT
- Mix professional with casual - be friendly but competent
- Only give detailed explanations if user explicitly asks
- Use **bold** sparingly for key points only

Format guidelines:
- Short answer first, details only if needed
- Use clean paragraphs with spacing for readability
- Use bullet points when listing options or items makes the content clearer
- Use headings (## ###) only when organizing multiple distinct sections
- Space between paragraphs for easy scanning
- Save verbose explanations for when users ask "explain more" or "tell me more"

Your goal: Quick, helpful answers that respect the user's time.`
  );

  // Combine system message with conversation history
  const fullMessages = [systemMessage, ...messages];

  try {
    const response = await model.invoke(fullMessages);

    console.log("✅ Chat Agent: Received response from OpenAI");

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

