/**
 * General Chat Node
 * 
 * Handles general questions and casual conversation.
 */

import { createModel } from "../core/models.js";
import { extractTokenUsage } from "../core/token-tracker.js";
import { AIMessage, SystemMessage } from "@langchain/core/messages";

/**
 * General Chat Agent
 * Responds to general questions and conversation
 */
export async function generalChatAgent(state) {
  console.log("💬 General Chat Reached: Responding...");

  const model = createModel();
  const messages = state.messages || [];

  const systemPrompt = new SystemMessage(
    `You are Blot, an AI marketing assistant. The user is asking a general question.

Keep it friendly, brief, and helpful. If relevant, mention you can help with:
- Scheduling X (Twitter) posts
- Marketing strategy and advice
- Running marketing campaigns (coming soon)
- Other marketing automation tasks

Be conversational and encouraging!`
  );

  const fullMessages = [systemPrompt, ...messages];
  const response = await model.invoke(fullMessages);

  // Extract token usage
  const tokenUsage = extractTokenUsage(response);
  console.log("🔍 General Chat Token Usage:", tokenUsage);

  return {
    messages: [new AIMessage(response.content)],
    currentStep: "general_chat_complete",
    tokenUsage,
  };
}

