/**
 * Social Posting State Schema
 * 
 * State for social media posting workflows (X, LinkedIn, Meta, etc.)
 * Extends base state with posting-specific fields.
 */

import { Annotation } from "@langchain/langgraph";
import { baseStateAnnotations } from "./base-state.js";

/**
 * PostingState - State for social posting workflows
 * 
 * CONVERSATION HISTORY:
 * - ALL agents receive the FULL state, including complete message history
 * - LangGraph's state management automatically passes state.messages to each node
 * - Messages are accumulated using a concat reducer
 */
export const PostingState = Annotation.Root({
  ...baseStateAnnotations,

  // Campaign ID for context
  campaignId: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // ===== INTENT & ROUTING =====

  // User's intent: "x_posting" | "linkedin_posting" | "other_platform" | "general_chat" | "marketing_advice"
  intent: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // ===== POSTING FLOW =====

  // Required information for scheduling posts
  requiredInfo: Annotation({
    reducer: (state, update) => ({ ...state, ...update }),
    default: () => ({
      platform: null, // 'x' | 'linkedin' | 'meta' | 'instagram'

      // Schedule type: 'immediate', 'specific_dates', 'recurring'
      scheduleType: null,

      // For immediate posting (post now)
      immediateCount: null, // how many posts to create immediately

      // For specific dates/times (array of ISO timestamps)
      specificDates: null, // ['2025-11-10T14:00:00.000Z', '2025-11-15T10:00:00.000Z']

      // For recurring schedule (repeat pattern)
      // Format: { frequency: 'daily' | 'weekly', days: [0,1,2,3,4,5,6], time: '14:00', timezone: 'America/Los_Angeles', volume: 3 }
      recurringPattern: null,
      startDate: null, // ISO timestamp - when recurring schedule starts
      endDate: null, // ISO timestamp - when it ends (null = ongoing)

      // Content strategy
      contentGoal: null, // 'generate_leads', 'build_brand_awareness', 'drive_traffic', 'engage_audience', 'product_launch'
      targetAudience: null, // 'potential customers', 'current users', 'industry peers', 'cold leads', 'warm leads'
      contentThemes: null, // topics to post about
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

  // Brand context retrieved from the database (colors, guidelines, etc.)
  brandContext: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // Business profile data from the database
  businessProfile: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),
});

// Re-export as AgentState for backwards compatibility
export const AgentState = PostingState;

