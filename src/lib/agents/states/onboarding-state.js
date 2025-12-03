/**
 * Onboarding State Schema
 * 
 * State for the onboarding workflow that collects business and brand information.
 */

import { Annotation } from "@langchain/langgraph";
import { baseStateAnnotations } from "./base-state.js";

/**
 * OnboardingState - State for the onboarding conversation
 */
export const OnboardingState = Annotation.Root({
  ...baseStateAnnotations,

  // ===== BUSINESS INFORMATION =====
  businessInfo: Annotation({
    reducer: (state, update) => ({ ...state, ...update }),
    default: () => ({}), // Empty object - fields will be undefined until set
  }),

  // ===== BRAND INFORMATION =====
  brandInfo: Annotation({
    reducer: (state, update) => ({ ...state, ...update }),
    default: () => ({}), // Empty object - fields will be undefined until set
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

  // Whether onboarding is complete
  onboardingComplete: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => false,
  }),

  // Result or error
  result: Annotation({
    reducer: (state, update) => update ?? state,
    default: () => null,
  }),
});

