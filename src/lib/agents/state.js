/**
 * State Schema for Marketing Agent with X Posting
 *
 * This defines the "state" that flows through our agent workflow.
 * Think of it as the shared memory that all agents can read and write to.
 *
 * CRITICAL: HOW CONVERSATION HISTORY WORKS
 * ========================================
 *
 * 1. EVERY agent receives the FULL state (including all messages)
 * 2. When an agent returns { messages: [new AIMessage("...")] }, LangGraph:
 *    - Takes the existing state.messages array
 *    - Concatenates the new messages
 *    - Passes the updated (full) array to the next agent
 *
 * 3. This means:
 *    - infoGathererAgent sees ALL previous messages (user + AI)
 *    - plannerAgent sees the full conversation history
 *    - approvalHandlerAgent can review what was discussed
 *    - executorAgent has complete context
 *
 * 4. Example flow:
 *    User: "post now, tomorrow, sunday"
 *    messages = [HumanMessage("post now, tomorrow, sunday")]
 *
 *    Agent: "What times for tomorrow and sunday?"
 *    messages = [HumanMessage("..."), AIMessage("What times...")]
 *
 *    User: "tomorrow at 2pm, sunday at 3pm"
 *    messages = [HumanMessage("..."), AIMessage("..."), HumanMessage("tomorrow at 2pm...")]
 *
 *    → infoGathererAgent receives ALL 3 messages and can merge the information!
 */

import { Annotation } from "@langchain/langgraph";

/**
 * AgentState - The core state object that flows through the graph
 *
 * Each agent in the workflow receives this COMPLETE state, processes it,
 * and returns partial updates that get merged via reducers.
 */

export const AgentState = Annotation.Root({
  // Messages array - holds the COMPLETE conversation history
  messages: Annotation({
    // The reducer function tells LangGraph how to merge updates
    // concat() appends new messages while preserving all existing ones
    // This ensures every agent sees the full conversation history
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
      platform: null, // Auto-set to 'x' by intentClassifier when intent is x_posting

      // Schedule type: 'immediate', 'specific_dates', 'recurring'
      scheduleType: null,

      //For immediate posting (post now) - folloiwing are required
      immediateCount: null, // how many posts to create immediately

      // For specific dates/times (array of ISO timestamps)
      specificDates: null, // ['2025-11-10T14:00:00.000Z', '2025-11-15T10:00:00.000Z']

      // For recurring schedule (repeat pattern)
      //TODO: Update Time Format @Owen

      // Format: { frequency: 'daily' | 'weekly', days: [0,1,2,3,4,5,6], time: '14:00', timezone: 'America/Los_Angeles', volume: 3 }
      // days: array of day indices (0=Sunday, 1=Monday, ..., 6=Saturday)
      // time: 24-hour format (e.g., '14:00' for 2pm)
      // volume: total posts per week (for weekly scheduling)
      recurringPattern: null,
      startDate: null, // ISO timestamp - when recurring schedule starts
      endDate: null, // ISO timestamp - when it ends (null = ongoing)

      // Content strategy
      contentGoal: null, // 'generate_leads', 'build_brand_awareness', 'drive_traffic', 'engage_audience', 'product_launch'
      targetAudience: null, // 'potential customers', 'current users', 'industry peers', 'cold leads', 'warm leads'
      contentThemes: null, // required - topics to post about - can have blot or user generate.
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

  // Token usage tracking (accumulated across all agent calls)
  tokenUsage: Annotation({
    reducer: (state, update) => {
      // Accumulate tokens: add new usage to existing totals
      return {
        prompt_tokens: (state?.prompt_tokens || 0) + (update?.prompt_tokens || 0),
        completion_tokens: (state?.completion_tokens || 0) + (update?.completion_tokens || 0),
        total_tokens: (state?.total_tokens || 0) + (update?.total_tokens || 0),
      };
    },
    default: () => ({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }),
  }),
});
