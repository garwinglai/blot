/**
 * Send a message into the open chat from a tutorial card, as if the owner typed
 * it.
 *
 * ⚠️ AN EVENT, BECAUSE THE SENDER LIVES IN ANOTHER TREE. The chat panel owns
 * handleSend (useChatOrchestration); the cards are message rows several trees
 * away. Same shape as `blot:tutorial-choice`. PersistentChatPanel listens.
 *
 * @param {string} text what the owner's message says
 * @param {{products?: string[], assets?: string[]}} [mentions] product ids are `dbId`s
 * @param {"campaign"|"creative"} [intent] what the button already knows the message
 *   is, so the server skips classifying it (see classificationForIntent)
 */
export const TUTORIAL_SEND_EVENT = "blot:tutorial-send";

export function sendFromTutorial(text, mentions = {}, intent = null) {
  if (typeof window === "undefined" || !text) return;
  window.dispatchEvent(new CustomEvent(TUTORIAL_SEND_EVENT, { detail: { text, mentions, intent } }));
}

/**
 * Open a chat from the tutorial. TutorialContext sits outside WorkspaceProvider,
 * so it asks with this event and TutorialPanelWatcher, inside it, opens the chat.
 */
export const TUTORIAL_OPEN_CHAT_EVENT = "blot:tutorial-open-chat";
