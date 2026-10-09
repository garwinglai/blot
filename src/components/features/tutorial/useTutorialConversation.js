"use client";

import { useEffect, useRef } from "react";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * Puts the owner in the "Welcome tutorial" thread on arrival.
 *
 * The tutorial is a real conversation, not an overlay: it gets a row, a title,
 * and a place in the chat library. Its intro is derived (see TutorialTranscript),
 * never written to chat_messages. Each task then runs in a chat of its own.
 *
 * ⚠️ Steers rather than locks, and only on the way in. Chat, New chat and
 * History are open during the tutorial. Once `active` goes false this does
 * nothing at all.
 */
export function useTutorialConversation({ currentId, createConversation, navigateToConversation }) {
  const { active, conversationId, linkConversation, taskConversationIds } = useTutorial();

  /**
   * ⚠️ A ref, not `conversationId`, guards the create. The link write is a round
   * trip plus a revalidate, and a re-render inside that window would see the id
   * still null and mint a second thread.
   */
  const creatingRef = useRef(false);
  useEffect(() => {
    if (!active || conversationId || creatingRef.current || !createConversation) return;
    creatingRef.current = true;
    (async () => {
      const conv = await createConversation({ navigate: false, body: { tutorial: true } });
      if (!conv?.id) {
        // Nothing was created, so nothing is claimed. Let the next render try
        // again rather than leaving the tutorial with no thread to live in.
        creatingRef.current = false;
        return;
      }
      linkConversation(conv.id);
      navigateToConversation(conv.id);
    })();
  }, [active, conversationId, createConversation, navigateToConversation, linkConversation]);

  /**
   * Steer in if the first load points somewhere else. Tracked so a single stale
   * load does not become a loop against a navigation that is still settling.
   *
   * ⚠️ ONLY BEFORE THEY FIRST ARRIVE, AND NEVER OUT OF A TASK'S CHAT. Each task
   * runs in a chat of its own (see tutorialTaskOf) and chat is open during the
   * tutorial, so once they have been in the thread, wherever they go is theirs.
   */
  const steeredRef = useRef(null);
  const arrivedRef = useRef(false);
  if (conversationId && currentId === conversationId) arrivedRef.current = true;
  useEffect(() => {
    if (!active || !conversationId || currentId === conversationId || arrivedRef.current) return;
    if (currentId && taskConversationIds.includes(currentId)) return;
    if (steeredRef.current === conversationId) return;
    steeredRef.current = conversationId;
    navigateToConversation(conversationId);
  }, [active, conversationId, currentId, taskConversationIds, navigateToConversation]);
}
