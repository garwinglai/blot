/**
 * Message Transformer Utilities
 *
 * Functions to transform messages between backend and frontend formats
 */

import { WELCOME_MESSAGE_TEXT } from "../constants";

/**
 * Transform a backend LangChain message to frontend format
 */
export function transformBackendMessage(msg, index) {
  const messageType = msg.id?.[2]; // "AIMessage" or "HumanMessage"
  const isAI = messageType === "AIMessage";

  return {
    id: `restored-${index}`,
    type: isAI ? "assistant" : "user",
    content: msg.kwargs?.content || "",
    timestamp: new Date().toLocaleTimeString(),
    shouldTypewrite: false, // Don't typewrite restored messages
    showSkipButton: msg.kwargs?.additional_kwargs?.showSkipButton || false,
    skipField: msg.kwargs?.additional_kwargs?.skipField,
    skipContext: msg.kwargs?.additional_kwargs?.skipContext,
  };
}

/**
 * Create the initial welcome message
 */
export function createWelcomeMessage() {
  return {
    id: "welcome",
    type: "assistant",
    content: WELCOME_MESSAGE_TEXT,
    timestamp: new Date().toLocaleTimeString(),
    shouldTypewrite: true,
  };
}

/**
 * Create a user message object
 */
export function createUserMessage(content) {
  return {
    id: `temp-${Date.now()}`,
    type: "user",
    content,
    timestamp: new Date().toLocaleTimeString(),
    shouldTypewrite: false,
  };
}

/**
 * Create an AI message object from API response
 */
export function createAIMessage(content, metadata = {}) {
  return {
    id: Date.now(),
    type: "assistant",
    content,
    timestamp: new Date().toLocaleTimeString(),
    shouldTypewrite: true,
    showSkipButton: metadata.showSkipButton || false,
    skipField: metadata.skipField,
    skipContext: metadata.skipContext,
  };
}

/**
 * Create an error message object
 */
export function createErrorMessage(errorText) {
  return {
    id: Date.now() + 1,
    type: "assistant",
    content: `Sorry, I encountered an error: ${errorText}`,
    timestamp: new Date().toLocaleTimeString(),
    shouldTypewrite: false,
  };
}
