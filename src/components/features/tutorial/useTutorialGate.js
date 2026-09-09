"use client";

import { useCallback, useState } from "react";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * What a panel says when the walkthrough is still running.
 *
 * ⚠️ IT PROMISES THE THING BACK, RATHER THAN NAMING A RULE. "Not available during
 * the tutorial" tells somebody they are being held up; "you can try this once we
 * are done" tells them the same fact and when it ends. The walkthrough is two
 * minutes long, so the wait is worth naming precisely.
 */
export const TUTORIAL_ACTION_NOTICE =
  "You can try this once the welcome tutorial is done. It only takes a couple of minutes.";

/**
 * The copy-to-chat refusal, which says more because its reason is specific.
 *
 * ⚠️ IT NAMES THE COMPOSER, NOT THE WALKTHROUGH IN GENERAL. Copying an ad writes
 * a prompt into the chat, and the chat is the one thing the tutorial visibly
 * locks — so the honest sentence is about that lock, and it matches the wording
 * on the composer's own overlay (LOCKED_LABEL in PersistentChatPanel).
 */
export const COPY_LOCKED_NOTICE =
  "Finish the welcome tutorial to unlock chat. Then you can copy any ad.";

/**
 * Refuse an action that the welcome tutorial is not ready for, and say so.
 *
 * ⚠️ THE WALKTHROUGH SENDS PEOPLE INTO THESE PANELS ON PURPOSE, WHICH IS EXACTLY
 * WHY THEY NEED GUARDING. Steps open Campaigns, Creatives and Landing page and
 * ask the owner to look around — so they are standing in front of Generate, New
 * campaign and Analyze, with a chat that cannot answer and a walkthrough that has
 * not explained any of it yet. Left alone, those buttons spend real money and
 * start real work in the middle of a tour.
 *
 * ⚠️ IT IS NOT A BLANKET LOCK, AND THE EXCEPTIONS ARE THE POINT. Products,
 * Integrations and Brand stay fully live: setting a margin, connecting Meta and
 * reading the brand kit ARE steps, and gating them would make the tutorial
 * impossible to finish. Only the actions the walkthrough never asks for are held.
 *
 * ⚠️ KEYED ON `active`, THE SAME FLAG THAT LOCKS THE COMPOSER. PersistentChatPanel
 * sets `composerLocked = tutorialActive`, so anything else here would eventually
 * refuse an action while the chat sat open, or the reverse.
 *
 * @returns {{locked: boolean, block: (message?: string) => boolean,
 *   notice: string|null, clearNotice: () => void}}
 *   `block()` returns true when it refused, having raised the notice; call it
 *   first and return on true. `locked` is for callers that own their own toast.
 */
export function useTutorialGate() {
  const { active } = useTutorial();
  const [notice, setNotice] = useState(null);
  const clearNotice = useCallback(() => setNotice(null), []);

  const block = useCallback(
    (message) => {
      if (!active) return false;
      setNotice(message || TUTORIAL_ACTION_NOTICE);
      return true;
    },
    [active],
  );

  return { locked: active, block, notice, clearNotice };
}
