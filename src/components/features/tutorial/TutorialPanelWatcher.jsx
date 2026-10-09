"use client";

import { useEffect } from "react";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { visitKeyFor } from "@/lib/tutorial/tutorialSteps";
import { TUTORIAL_OPEN_CHAT_EVENT } from "@/lib/tutorial/tutorialSend";

/**
 * Also opens a chat the tutorial asks for, since it is the tutorial's one foot
 * inside WorkspaceProvider.
 *
 * Records a panel as visited when it opens, whichever door was used: a row in
 * the chat, the rail, the checklist, or a deep link. The glow stops pointing at
 * a panel the owner has found, and the skip checklist ticks Brand Kit and the
 * auto-agent page off it.
 */
export default function TutorialPanelWatcher() {
  const { enrolled, completed, progress, markVisited } = useTutorial();
  const { activePanel, panelData, openConversation } = useWorkspace();
  const key = visitKeyFor(activePanel, panelData);

  useEffect(() => {
    if (!enrolled || completed || !key) return;
    if (!progress?.visited?.[key]) markVisited(key);
  }, [enrolled, completed, key, progress, markVisited]);

  // The tutorial asks for a chat (a task's own) from outside this provider. See openChat.
  useEffect(() => {
    const onOpen = (e) => openConversation(e.detail?.conversationId);
    window.addEventListener(TUTORIAL_OPEN_CHAT_EVENT, onOpen);
    return () => window.removeEventListener(TUTORIAL_OPEN_CHAT_EVENT, onOpen);
  }, [openConversation]);

  return null;
}
