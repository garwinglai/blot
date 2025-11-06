/**
 * State Schema for Marketing Agent with X Posting
 * 
 * This defines the "state" that flows through our agent workflow.
 * Think of it as the shared memory that all agents can read and write to.
 */

import { Annotation } from "@langchain/langgraph";

/**
 * AgentState - The core state object that flows through the graph
 * 
 * Each agent in the workflow receives this state, processes it,
 * and returns an updated version.
 * 
{}
}
 */

export const AgentState = Annotation.Root({
  // Messages array - holds the conversation history
  messages: Annotation({
    // The reducer function tells LangGraph how to merge updates
    // Here we just append new messages to the existing array
    reducer: (state, update) => state.concat(update),
    default: () => [],
  }),

  // User ID for database queries
  userId: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // Campaign ID for context
  campaignId: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // ===== INTENT & ROUTING =====
  
  // User's intent: "x_posting" | "other_platform" | "general_chat" | "modify_plan"
  intent: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // ===== X POSTING FLOW =====
  
  // Required information for scheduling posts
  requiredInfo: Annotation({
    reducer: (state, update) => ({ ...state, ...update }),
    default: () => ({
      platform: null, // 'x'
      frequency: null, // 'daily', 'weekly', '3x_week', etc
      volume: null, // number of posts per period
      schedule: null, // null for immediate posts, or { time: '9:00 AM', days: [ISO timestamps] } for future scheduling
      contentGoal: null, // 'generate leads', 'build brand awareness', 'drive traffic', 'engage audience', 'product launch'
      targetAudience: null, // 'potential customers', 'current users', 'industry peers', 'cold leads', 'warm leads'
      startDate: null, // ISO timestamp of when to start (e.g., '2025-11-07T00:00:00.000Z')
      duration: null, // 'ongoing' or specific end date
    }),
  }),

  // Track which info we still need to gather
  missingInfo: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => [],
  }),

  // Whether all required info has been gathered
  gatheringComplete: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => false,
  }),

  // Generated posting plan
  plan: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // Waiting for user approval
  awaitingApproval: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => false,
  }),

  // User's approval decision: true | false | 'modify'
  approved: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // Execution result
  executionResult: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // Current step in the workflow (for debugging and UI feedback)
  currentStep: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => "start",
  }),

  // User's connected integrations (from DB)
  connectedIntegrations: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // Brand context retrieved from the database
  brandContext: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // Final result or error
  result: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),
});

