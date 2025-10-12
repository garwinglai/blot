/**
 * Simple LangGraph - Phase 1
 * 
 * This creates a basic graph with just one agent node.
 * 
 * LangGraph Concepts:
 * - StateGraph: The main graph object that manages the workflow
 * - Nodes: Functions that process the state (our agents)
 * - Edges: Connections between nodes
 * - START/END: Special nodes that mark the beginning and end
 */

import { StateGraph, START, END } from "@langchain/langgraph";
import { AgentState } from "./state.js";
import { chatAgent } from "./simple-chat-agent.js";

/**
 * Create a simple chat graph
 * 
 * This graph has a linear flow:
 * START -> chatAgent -> END
 */
export function createSimpleChatGraph() {
  console.log("📊 Creating simple chat graph...");

  // Create a new StateGraph with our AgentState schema
  const graph = new StateGraph(AgentState);

  // Add our chat agent as a node
  // "chat" is the node name, chatAgent is the function to execute
  graph.addNode("chat", chatAgent);

  // Add edges to define the flow
  // START -> chat: When the graph starts, go to the chat node
  graph.addEdge(START, "chat");

  // chat -> END: After chat completes, end the workflow
  graph.addEdge("chat", END);

  // Compile the graph into an executable workflow
  const compiledGraph = graph.compile();

  console.log("✅ Simple chat graph compiled successfully");

  return compiledGraph;
}

/**
 * Helper function to run the graph with a user message
 * 
 * @param {string} userMessage - The message from the user
 * @param {string} userId - Optional user ID for context
 * @returns {Object} - The final state after the graph completes
 */
export async function runSimpleChat(userMessage, userId = null) {
  const graph = createSimpleChatGraph();

  // Import HumanMessage from LangChain
  const { HumanMessage } = await import("@langchain/core/messages");

  // Initialize the state with the user's message
  const initialState = {
    messages: [new HumanMessage(userMessage)],
    userId,
    currentStep: "start",
  };

  console.log("🚀 Running graph with message:", userMessage);

  // Invoke the graph - this runs the entire workflow
  const finalState = await graph.invoke(initialState);

  console.log("🏁 Graph completed");

  return finalState;
}

