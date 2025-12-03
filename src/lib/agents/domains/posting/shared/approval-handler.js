/**
 * Approval Handler Agent
 * 
 * Processes user's approval/rejection/modification request.
 */

import { AIMessage } from "@langchain/core/messages";

/**
 * Approval Handler Agent
 * Handles user's decision on proposed content
 */
export async function approvalHandlerAgent(state) {
  console.log("✅ Approval Handler Reached: Processing user decision...");

  const messages = state.messages || [];
  const latestMessage = messages[messages.length - 1].content.toLowerCase();

  let approved = null;
  let responseMessage = "";

  if (
    latestMessage.includes("yes") ||
    latestMessage.includes("approve") ||
    latestMessage.includes("looks good") ||
    latestMessage.includes("perfect")
  ) {
    approved = true;
    responseMessage = "Great! Setting up your posting schedule now...";
  } else if (
    latestMessage.includes("modify") ||
    latestMessage.includes("change") ||
    latestMessage.includes("different") ||
    latestMessage.includes("adjust") ||
    latestMessage.includes("edit")
  ) {
    approved = "modify";
    responseMessage =
      "Sure! Tell me what changes you'd like to make to the post.";
  } else if (
    latestMessage.includes("cancel") ||
    latestMessage.includes("stop") ||
    latestMessage.includes("no") ||
    latestMessage.includes("nevermind") ||
    latestMessage.includes("deny")
  ) {
    approved = false;
    responseMessage =
      "Okay, I've cancelled the posting schedule. Let me know if you need anything else!";
  } else {
    responseMessage =
      "I'm not sure about that. Use the buttons to approve or make changes, or let me know what you'd like to do.";
  }

  console.log(`✅ Approval decision: ${approved}`);

  return {
    messages: [new AIMessage(responseMessage)],
    approved,
    awaitingApproval: approved === null,
    currentStep:
      approved === true
        ? "approved"
        : approved === "modify"
        ? "modifying"
        : approved === false
        ? "cancelled"
        : "awaiting_clarification",
  };
}

