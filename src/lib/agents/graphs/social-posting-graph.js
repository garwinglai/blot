/**
 * Social Posting Graph
 *
 * This graph handles the full flow of scheduling social media posts:
 * 1. Classify user intent
 * 2. Gather required information (conversational)
 * 3. Generate posting plan
 * 4. Get user approval
 * 5. Execute and schedule posts
 *
 * Works across all platforms (X, LinkedIn, Meta, etc.)
 */

import { StateGraph, START, END } from "@langchain/langgraph";
import { PostingState } from "../states/posting-state.js";
import { intentClassifierAgent } from "../nodes/intent-classifier.js";
import { generalChatAgent } from "../nodes/general-chat.js";
import { marketingSpecialistAgent } from "../nodes/marketing-specialist.js";
import { otherPlatformAgent } from "../nodes/other-platform.js";
import { infoGathererAgent } from "../domains/posting/shared/info-gatherer.js";
import { plannerAgent } from "../domains/posting/shared/planner.js";
import { approvalHandlerAgent } from "../domains/posting/shared/approval-handler.js";
import { xExecutorAgent } from "../domains/posting/platforms/x/executor.js";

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
  return END;
}

/**
 * Approval router - handles user's approval decision
 */
function approvalRouter(state) {
  console.log(`🔀 Routing based on approval: ${state.approved}`);

  if (state.approved === true) return "executor";
  if (state.approved === "modify") return "infoGatherer";
  return END;
}

/**
 * Create the Social Posting graph
 */
export function createSocialPostingGraph() {
  const graph = new StateGraph(PostingState);

  // Add all agent nodes
  graph.addNode("intentClassifier", intentClassifierAgent);
  graph.addNode("infoGatherer", infoGathererAgent);
  graph.addNode("planner", plannerAgent);
  graph.addNode("approvalHandler", approvalHandlerAgent);
  graph.addNode("executor", xExecutorAgent); // Currently X-only, will be dynamic
  graph.addNode("otherPlatform", otherPlatformAgent);
  graph.addNode("marketingSpecialist", marketingSpecialistAgent);
  graph.addNode("generalChat", generalChatAgent);

  // Define the flow
  graph.addConditionalEdges(START, entryRouter, {
    intentClassifier: "intentClassifier",
    infoGatherer: "infoGatherer",
    approvalHandler: "approvalHandler",
    otherPlatform: "otherPlatform",
    marketingSpecialist: "marketingSpecialist",
  });

  graph.addConditionalEdges("intentClassifier", intentRouter, {
    infoGatherer: "infoGatherer",
    otherPlatform: "otherPlatform",
    marketingSpecialist: "marketingSpecialist",
    generalChat: "generalChat",
  });

  graph.addConditionalEdges("infoGatherer", infoGatheringRouter, {
    planner: "planner",
    [END]: END,
  });

  graph.addEdge("planner", END);

  graph.addConditionalEdges("approvalHandler", approvalRouter, {
    executor: "executor",
    infoGatherer: "infoGatherer",
    [END]: END,
  });

  graph.addEdge("executor", END);
  graph.addEdge("otherPlatform", END);
  graph.addEdge("marketingSpecialist", END);
  graph.addEdge("generalChat", END);

  return graph.compile();
}

/**
 * Helper function to run the graph with proper state management
 */
export async function runSocialPostingGraph(initialState) {
  const graph = createSocialPostingGraph();

  console.log("🚀 Running Social Posting graph with state:", {
    awaitingApproval: initialState.awaitingApproval,
    intent: initialState.intent,
    currentStep: initialState.currentStep,
    messageCount: initialState.messages?.length || 0,
  });

  const result = await graph.invoke(initialState);

  console.log("🏁 Social Posting graph completed at step:", {
    currentStep: result.currentStep,
    messageCount: result.messages?.length || 0,
  });

  return result;
}

// Backwards compatibility exports
export const createXPostingGraph = createSocialPostingGraph;
export const runXPostingGraph = runSocialPostingGraph;

