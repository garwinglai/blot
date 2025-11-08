/**
 * State Schema for Onboarding Agent
 *
 * This defines the state that flows through the onboarding workflow.
 * The agent collects business and brand information conversationally.
 */

import { Annotation } from "@langchain/langgraph";

/**
 * OnboardingState - State object for the onboarding conversation
 */
export const OnboardingState = Annotation.Root({
  // Messages array - holds the COMPLETE conversation history
  messages: Annotation({
    reducer: (state, update) => state.concat(update),
    default: () => [],
  }),

  // User ID for database operations
  userId: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),

  // ===== BUSINESS INFORMATION =====
  businessInfo: Annotation({
    reducer: (state, update) => ({ ...state, ...update }),
    default: () => ({}),  // Empty object - fields will be undefined until set
  }),

  // ===== BRAND INFORMATION =====
  brandInfo: Annotation({
    reducer: (state, update) => ({ ...state, ...update }),
    default: () => ({}),  // Empty object - fields will be undefined until set
  }),

  // Track which info we still need to gather (similar to x-posting)
  missingInfo: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => [],
  }),

  // Whether all required info has been gathered
  gatheringComplete: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => false,
  }),

  // Whether onboarding is complete
  onboardingComplete: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => false,
  }),

  // Current step in the workflow (for debugging and UI feedback)
  currentStep: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => "start",
  }),

  // Result or error
  result: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),
});

