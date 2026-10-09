"use client";

/**
 * Tutorial task chats the browser has opened before the server finished making
 * them (see pickTask). The chat panel reads this so a chat that does not exist
 * YET is not mistaken for a bad link and swapped for a blank new chat.
 *
 * A module value plus an event, like connectPhase: the tutorial and the chat
 * panel live in different trees.
 */
export const TASK_CHAT_READY_EVENT = "blot:tutorial-task-chat-ready";

/**
 * ⚠️ KEPT FOR THE SESSION, NOT DROPPED WHEN MADE. The chat's first load can
 * leave before the row exists and come back missing AFTER it was made, so
 * "pending" alone would let that late 404 through as a bad link.
 */
const opened = new Set();
// Opened, and the server has not answered yet. The chat shows a loading row
// instead of the task's card until then, so nothing can be sent into it early.
const pending = new Set();

export function isOpenedTaskChat(id) {
  return Boolean(id) && opened.has(id);
}

export function isTaskChatPending(id) {
  return Boolean(id) && pending.has(id);
}

export function noteTaskChatOpened(id) {
  opened.add(id);
  pending.add(id);
}

/**
 * The server has answered: anything that found it missing can look again.
 * Called on a failure too, so the chat never waits forever.
 */
export function markTaskChatReady(id) {
  pending.delete(id);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(TASK_CHAT_READY_EVENT, { detail: { conversationId: id } }));
  }
}

export function subscribeTaskChats(onChange) {
  window.addEventListener(TASK_CHAT_READY_EVENT, onChange);
  return () => window.removeEventListener(TASK_CHAT_READY_EVENT, onChange);
}
