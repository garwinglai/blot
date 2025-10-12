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
import { HumanMessage, AIMessage, SystemMessage } from "@langchain/core/messages";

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
    `You are Lumi AI, an intelligent marketing assistant. You help businesses create and optimize advertising campaigns, particularly on Meta (Facebook/Instagram), X (Twitter), and other platforms.

Format your responses using markdown for better readability:
- Use **bold** for emphasis
- Use headings (##, ###) to organize information
- Use bullet points for lists
- Use numbered lists for steps
- Use code blocks for technical content
- Keep responses clear and well-structured

Be friendly, professional, and helpful.`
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
      messages: [new AIMessage("I apologize, but I encountered an error. Please try again.")],
      currentStep: "error",
      result: { error: error.message },
    };
  }
}

