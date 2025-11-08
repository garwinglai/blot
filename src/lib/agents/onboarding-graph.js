/**
 * Onboarding Agent Graph
 *
 * This graph handles the onboarding flow:
 * 1. Collect business information (name, description, location)
 * 2. Collect brand information (colors, demographics, value proposition)
 * 3. Save to database
 * 4. Complete onboarding
 */

import { StateGraph, START, END } from "@langchain/langgraph";
import { OnboardingState } from "./onboarding-state.js";
import {
  onboardingInfoGathererAgent,
  onboardingSaverAgent,
} from "./onboarding-agents.js";

/**
 * Entry router - determines where to start based on onboarding progress
 */
function entryRouter(state) {
  console.log(`🔀 Onboarding Entry routing:`, {
    gatheringComplete: state.gatheringComplete,
    onboardingComplete: state.onboardingComplete,
    currentStep: state.currentStep,
    missingInfo: state.missingInfo,
  });

  // If info gathering is complete, save to database
  if (state.gatheringComplete && state.currentStep !== "complete") {
    console.log("→ Routing to saver");
    return "saver";
  }

  // Otherwise, collect information
  console.log("→ Routing to infoGatherer");
  return "infoGatherer";
}

/**
 * Info gathering router - checks if gathering is complete
 */
function infoGatheringRouter(state) {
  console.log(
    `🔀 Info gathering routing: complete=${state.gatheringComplete}`
  );

  if (state.gatheringComplete) {
    return "saver";
  }
  // Stay in gathering - will end and wait for next user message
  return END;
}

/**
 * Build and compile the onboarding graph
 */
export function createOnboardingGraph() {
  const graph = new StateGraph(OnboardingState)
    // Add agent nodes
    .addNode("infoGatherer", onboardingInfoGathererAgent)
    .addNode("saver", onboardingSaverAgent)

    // Entry point with conditional routing
    .addConditionalEdges(START, entryRouter, {
      infoGatherer: "infoGatherer",
      saver: "saver",
    })

    // Info gatherer can go to saver or END
    .addConditionalEdges("infoGatherer", infoGatheringRouter, {
      saver: "saver",
      [END]: END,
    })

    // Saver always ends
    .addEdge("saver", END);

  return graph.compile();
}

/**
 * Run the onboarding graph with initial state
 */
export async function runOnboardingGraph(initialState) {
  console.log("🚀 Starting onboarding graph execution");
  console.log("Initial state:", {
    messageCount: initialState.messages?.length || 0,
    userId: initialState.userId,
    gatheringComplete: initialState.gatheringComplete,
    currentStep: initialState.currentStep,
    missingInfo: initialState.missingInfo,
  });

  const graph = createOnboardingGraph();
  const result = await graph.invoke(initialState);

  console.log("✅ Onboarding graph execution complete");
  console.log("Final state:", {
    messageCount: result.messages?.length || 0,
    gatheringComplete: result.gatheringComplete,
    onboardingComplete: result.onboardingComplete,
    currentStep: result.currentStep,
    missingInfo: result.missingInfo,
  });

  return result;
}

