/**
 * Other Platform Node
 * 
 * Handles requests for platforms not yet supported.
 */

import { AIMessage } from "@langchain/core/messages";

/**
 * Other Platform Agent
 * Informs user about unsupported platforms
 */
export async function otherPlatformAgent(state) {
  console.log("🚧 Other Platform Reached: Not yet supported...");

  return {
    messages: [
      new AIMessage(
        "I'm currently focused on X (Twitter) posting. Support for Meta, Instagram, LinkedIn, and other platforms is coming soon! 🚀\n\nFor now, I can help you schedule X posts. Interested?"
      ),
    ],
    currentStep: "other_platform_response",
  };
}

