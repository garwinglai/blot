"use client";

import { useEffect, useRef } from "react";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * Puts the owner in the "Welcome tutorial" thread and keeps them there until the
 * gate comes off.
 *
 * The tutorial is a real conversation, not an overlay: it gets a row, a title,
 * and a place in the chat library, and Blot's first real answer lands in it.
 * Its scripted half is derived (see TutorialTranscript), never written to
 * chat_messages.
 *
 * ⚠️ Steers rather than locks. New chat and History are already refused by
 * WorkspaceContext while the tutorial runs, so the only way to be in the wrong
 * thread is a stale URL. Once `active` goes false this does nothing at all.
 */
export function useTutorialConversation({ currentId, createConversation, navigateToConversation }) {
  const { active, conversationId, linkConversation } = useTutorial();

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

  // Steer back if the URL points somewhere else. Tracked so a single stale load
  // does not become a loop against a navigation that is still settling.
  const steeredRef = useRef(null);
  useEffect(() => {
    if (!active || !conversationId || currentId === conversationId) return;
    if (steeredRef.current === conversationId) return;
    steeredRef.current = conversationId;
    navigateToConversation(conversationId);
  }, [active, conversationId, currentId, navigateToConversation]);
}
