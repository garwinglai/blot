/**
 * X Posting Marketing Agent Graph
 *
 * This graph handles the full flow of scheduling X posts:
 * 1. Classify user intent
 * 2. Gather required information (conversational)
 * 3. Generate posting plan
 * 4. Get user approval
 * 5. Execute and schedule posts
 * 
 * CONVERSATION HISTORY:
 * - ALL agents receive the FULL state, including complete message history
 * - LangGraph's state management automatically passes state.messages to each node
 * - Messages are accumulated using a concat reducer (see state.js)
 * - This enables multi-turn conversations and context awareness
 * - Each agent can access the entire conversation via state.messages
 */

import { StateGraph, START, END } from "@langchain/langgraph";
import { AgentState } from "./state.js";
import {
  intentClassifierAgent,
  infoGathererAgent,
  plannerAgent,
  approvalHandlerAgent,
  executorAgent,
  otherPlatformAgent,
  marketingSpecialistAgent,
  generalChatAgent,
} from "./x-posting-agents.js";

/**
 * Entry router - determines where to start based on conversation state
 */
function entryRouter(state) {
  console.log(`🔀 Entry routing from state:`, {
    awaitingApproval: state.awaitingApproval,
    intent: state.intent,
    gatheringComplete: state.gatheringComplete,
    currentStep: state.currentStep,
  });

  // If awaiting approval, route to approval handler
  if (state.awaitingApproval) {
    console.log("→ Routing to approvalHandler");
    return "approvalHandler";
  }

  // If we know the intent already, skip intent classification
  if (state.intent === "x_posting" && !state.gatheringComplete) {
    console.log("→ Routing to infoGatherer");
    return "infoGatherer";
  }

  if (
    state.intent === "other_platform" &&
    state.currentStep !== "other_platform_response"
  ) {
    console.log("→ Routing to otherPlatform");
    return "otherPlatform";
  }

  if (
    state.intent === "marketing_advice" &&
    state.currentStep !== "marketing_advice_complete"
  ) {
    console.log("→ Routing to marketingSpecialist");
    return "marketingSpecialist";
  }

  // Otherwise, start with intent classification
  console.log("→ Routing to intentClassifier");
  return "intentClassifier";
}

/**
 * Router function - decides next node based on intent
 */
function intentRouter(state) {
  console.log(`🔀 Routing based on intent: ${state.intent}`);

  if (state.intent === "x_posting") return "infoGatherer";
  if (state.intent === "other_platform") return "otherPlatform";
  if (state.intent === "marketing_advice") return "marketingSpecialist";
  return "generalChat";
}

/**
 * Info gathering router - checks if we have all required info
 */
function infoGatheringRouter(state) {
  console.log(
    `🔀 Checking info gathering: complete=${state.gatheringComplete}`
  );

  if (state.gatheringComplete) {
    return "planner";
  }
  // Stay in info gathering - will end and wait for next user message
  return END;
}

/**
 * Approval router - handles user's approval decision
 */
function approvalRouter(state) {
  console.log(`🔀 Routing based on approval: ${state.approved}`);

  if (state.approved === true) return "executor";
  if (state.approved === "modify") return "infoGatherer";
  // User cancelled or rejected, or unclear response
  return END;
}

/**
 * Create the X Posting Marketing Agent graph
 */
export function createXPostingGraph() {
  const graph = new StateGraph(AgentState);

  // Add all agent nodes
  graph.addNode("intentClassifier", intentClassifierAgent);
  graph.addNode("infoGatherer", infoGathererAgent);
  graph.addNode("planner", plannerAgent);
  graph.addNode("approvalHandler", approvalHandlerAgent);
  graph.addNode("executor", executorAgent);
  graph.addNode("otherPlatform", otherPlatformAgent);
  graph.addNode("marketingSpecialist", marketingSpecialistAgent);
  graph.addNode("generalChat", generalChatAgent);

  // Define the flow

  // Start with entry router that checks state to determine where to begin
  graph.addConditionalEdges(START, entryRouter, {
    intentClassifier: "intentClassifier",
    infoGatherer: "infoGatherer",
    approvalHandler: "approvalHandler",
    otherPlatform: "otherPlatform",
    marketingSpecialist: "marketingSpecialist",
  });

  // Route based on intent
  graph.addConditionalEdges("intentClassifier", intentRouter, {
    infoGatherer: "infoGatherer",
    otherPlatform: "otherPlatform",
    marketingSpecialist: "marketingSpecialist",
    generalChat: "generalChat",
  });

  // Info gatherer routes based on completeness
  graph.addConditionalEdges("infoGatherer", infoGatheringRouter, {
    planner: "planner",
    [END]: END,
  });

  // Planner always goes to END (wait for user approval)
  graph.addEdge("planner", END);

  // Approval handler routes based on decision
  graph.addConditionalEdges("approvalHandler", approvalRouter, {
    executor: "executor",
    infoGatherer: "infoGatherer",
    [END]: END,
  });

  // Executor goes to END (completion)
  graph.addEdge("executor", END);

  // Other platform, marketing specialist, and general chat go to END
  graph.addEdge("otherPlatform", END);
  graph.addEdge("marketingSpecialist", END);
  graph.addEdge("generalChat", END);

  const compiledGraph = graph.compile();

  return compiledGraph;
}

/**
 * Helper function to run the graph with proper state management
 *
 * @param {Object} initialState - The state to start from
 * @returns {Object} - The final state after the graph completes
 * 
 * STATE MANAGEMENT:
 * - initialState contains the full conversation history in state.messages
 * - Each agent receives this complete history and can add to it
 * - LangGraph automatically merges updates using the reducers defined in state.js
 */
export async function runXPostingGraph(initialState) {
  const graph = createXPostingGraph();

  console.log("🚀 Running X Posting graph with state:", {
    awaitingApproval: initialState.awaitingApproval,
    intent: initialState.intent,
    currentStep: initialState.currentStep,
    messageCount: initialState.messages?.length || 0, // Track conversation length
  });

  // The entryRouter in the graph will handle routing based on state
  // All agents receive the full state, including complete message history
  const result = await graph.invoke(initialState);

  console.log("🏁 X Posting graph completed at step:", {
    currentStep: result.currentStep,
    messageCount: result.messages?.length || 0, // Track final message count
  });
  
  return result;
}
