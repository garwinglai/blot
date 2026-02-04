/**
 * Main Chat Function
 * Handles sending messages to Claude and getting responses
 */

import { HumanMessage, AIMessage, SystemMessage } from "@langchain/core/messages";
import { createChatModel, createFastModel } from "./models";
import { buildMentionContext } from "./context";
import { buildSystemPrompt } from "./prompts";

/**
 * Send a message and get a response from Claude
 * @param {Object} params
 * @param {string} params.message - User's message
 * @param {Object} params.mentions - { assets: [], brand: [], integrations: [] }
 * @param {Object} params.userData - User's data for context
 * @param {Array} params.history - Previous messages in conversation
 * @returns {Promise<{ content: string, tokens: { prompt: number, completion: number, total: number } }>}
 */
export async function chat({ message, mentions, userData, history = [] }) {
  const model = createChatModel();

  // Build context from mentions
  const mentionContext = buildMentionContext(mentions, userData);
  const systemPrompt = buildSystemPrompt(mentionContext);

  // Convert history to LangChain message format
  const historyMessages = history.map(msg => {
    if (msg.role === 'user') {
      return new HumanMessage(msg.content);
    } else if (msg.role === 'assistant') {
      return new AIMessage(msg.content);
    }
    return null;
  }).filter(Boolean);

  // Build message array
  const messages = [
    new SystemMessage(systemPrompt),
    ...historyMessages,
    new HumanMessage(message),
  ];

  // Get response from Claude
  const response = await model.invoke(messages);

  // Extract token usage
  const tokens = {
    prompt: response.usage_metadata?.input_tokens || 0,
    completion: response.usage_metadata?.output_tokens || 0,
    total: (response.usage_metadata?.input_tokens || 0) +
           (response.usage_metadata?.output_tokens || 0),
  };

  return {
    content: response.content,
    tokens,
  };
}

/**
 * Send a message and get a streaming response from Claude
 * @param {Object} params
 * @param {string} params.message - User's message
 * @param {Object} params.mentions - { assets: [], brand: [], integrations: [] }
 * @param {Object} params.userData - User's data for context
 * @param {Array} params.history - Previous messages in conversation
 * @param {string} [params.systemPrompt] - Optional override (e.g. campaign analyst prompt); when set, mentions/userData are not used for system
 * @returns {AsyncGenerator<{ content: string, done: boolean, tokens?: Object }>}
 */
export async function* chatStream({ message, mentions, userData, history = [], systemPrompt: systemPromptOverride }) {
  const model = createChatModel();

  const systemPrompt = systemPromptOverride ?? (() => {
    const mentionContext = buildMentionContext(mentions, userData);
    return buildSystemPrompt(mentionContext);
  })();

  // Convert history to LangChain message format
  const historyMessages = history.map(msg => {
    if (msg.role === 'user') {
      return new HumanMessage(msg.content);
    } else if (msg.role === 'assistant') {
      return new AIMessage(msg.content);
    }
    return null;
  }).filter(Boolean);

  // Build message array
  const messages = [
    new SystemMessage(systemPrompt),
    ...historyMessages,
    new HumanMessage(message),
  ];

  // Stream response from Claude
  let fullContent = '';
  let tokens = { prompt: 0, completion: 0, total: 0 };

  const stream = await model.stream(messages);

  for await (const chunk of stream) {
    if (chunk.content) {
      fullContent += chunk.content;
      yield { content: chunk.content, done: false };
    }

    // Capture tokens from last chunk if available
    if (chunk.usage_metadata) {
      tokens = {
        prompt: chunk.usage_metadata.input_tokens || 0,
        completion: chunk.usage_metadata.output_tokens || 0,
        total: (chunk.usage_metadata.input_tokens || 0) + (chunk.usage_metadata.output_tokens || 0),
      };
    }
  }

  // Yield final result with full content and tokens
  yield { content: fullContent, done: true, tokens };
}

/**
 * Generate a title for a conversation based on first message
 * Uses Haiku 4.5 for speed and cost efficiency
 * @param {string} firstMessage - The first user message
 * @returns {Promise<string>} Generated title
 */
export async function generateTitle(firstMessage) {
  const model = createFastModel();

  const response = await model.invoke([
    new SystemMessage("Generate a short, descriptive title (3-6 words) for a conversation that starts with this message. Just return the title, nothing else."),
    new HumanMessage(firstMessage),
  ]);

  return response.content.trim();
}
