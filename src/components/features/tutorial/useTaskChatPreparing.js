"use client";

import { useSyncExternalStore } from "react";
import { isTaskChatPending, subscribeTaskChats } from "@/lib/tutorial/taskChats";

/**
 * Is this a tutorial task's chat the server is still making? The card at its top
 * and the chat box both wait on it, so nothing is sent into it early. See
 * taskChats.js.
 */
export function useTaskChatPreparing(conversationId) {
  return useSyncExternalStore(subscribeTaskChats, () => isTaskChatPending(conversationId), () => false);
}
