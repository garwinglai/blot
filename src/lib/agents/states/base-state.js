/**
 * Base State Schema
 * 
 * Common state fields shared across all agent workflows.
 * Other states extend this with domain-specific fields.
 */

import { Annotation } from "@langchain/langgraph";

/**
 * Base state annotations that are common to all workflows
 */
export const baseStateAnnotations = {
  // Messages array - holds the COMPLETE conversation history
  messages: Annotation({
    reducer: (state, update) => state.concat(update),
    default: () => [],
  }),

  // User ID for database queries
  userId: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // Current step in the workflow (for debugging and UI feedback)
  currentStep: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => "start",
  }),

  // Token usage tracking (accumulated across all agent calls)
  tokenUsage: Annotation({
    reducer: (state, update) => {
      return {
        prompt_tokens: (state?.prompt_tokens || 0) + (update?.prompt_tokens || 0),
        completion_tokens: (state?.completion_tokens || 0) + (update?.completion_tokens || 0),
        total_tokens: (state?.total_tokens || 0) + (update?.total_tokens || 0),
      };
    },
    default: () => ({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }),
  }),
};

