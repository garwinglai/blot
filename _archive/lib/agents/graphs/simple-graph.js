/**
 * Simple LangGraph
 * 
 * This creates a basic graph with just one agent node.
 * Foundation for more complex agents.
 */

import { StateGraph, START, END } from "@langchain/langgraph";
import { PostingState } from "../states/posting-state.js";
import { chatAgent } from "../nodes/simple-chat.js";

/**
 * Create a simple chat graph
 * 
 * This graph has a linear flow:
 * START -> chatAgent -> END
 */
export function createSimpleChatGraph() {
  console.log("📊 Creating simple chat graph...");

  const graph = new StateGraph(PostingState);

  graph.addNode("chat", chatAgent);
  graph.addEdge(START, "chat");
  graph.addEdge("chat", END);

  const compiledGraph = graph.compile();

  console.log("✅ Simple chat graph compiled successfully");

  return compiledGraph;
}

/**
 * Helper function to run the graph with a user message
 */
export async function runSimpleChat(userMessage, userId = null) {
  const graph = createSimpleChatGraph();

  const { HumanMessage } = await import("@langchain/core/messages");

  const initialState = {
    messages: [new HumanMessage(userMessage)],
    userId,
    currentStep: "start",
  };

  console.log("🚀 Running graph with message:", userMessage);

  const finalState = await graph.invoke(initialState);

  console.log("🏁 Graph completed");

  return finalState;
}

