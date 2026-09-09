"use client";

import { useEffect, useRef } from "react";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * Puts the owner in the "Welcome tutorial" thread and keeps them there until the
 * gate comes off.
 *
 * ⚠️ THE TUTORIAL IS A REAL CONVERSATION, NOT AN OVERLAY, AND THIS IS WHERE IT
 * BECOMES ONE. It gets a row, a title, a place in the chat library, and it is
 * where Blot's first real answer lands — so finishing the walkthrough is the
 * conversation continuing rather than a screen being dismissed. Its scripted
 * half is derived (see TutorialTranscript) and is never written to chat_messages.
 *
 * ⚠️ IT STEERS RATHER THAN LOCKS, BECAUSE THE DOORS ARE ALREADY LOCKED. New chat
 * and History are refused by WorkspaceContext while the tutorial runs, so the
 * only way to be in the wrong thread is a stale URL — a bookmarked /home/<id>,
 * or the address bar left over from a previous session. Steering covers that
 * without needing a rule about it.
 *
 * ⚠️ ONCE THE TUTORIAL IS DONE, THIS DOES NOTHING AT ALL. `active` goes false
 * and the owner navigates like anyone else, including away from this thread and
 * back into it.
 */
export function useTutorialConversation({ currentId, createConversation, navigateToConversation }) {
  const { active, conversationId, linkConversation } = useTutorial();

  /**
   * ⚠️ A REF, NOT `conversationId`, GUARDS THE CREATE. The link write is a round
   * trip plus a revalidate, and a re-render inside that window would see the id
   * still null and mint a second thread. Same shape as the arrive-beacon guard
   * in LeadFlow, and for the same reason: idempotency the state cannot provide.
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
