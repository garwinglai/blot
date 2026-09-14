"use client";

import { useCallback, useState } from "react";
import { useTutorial } from "@/contexts/TutorialContext";

/** What a panel says when the walkthrough is still running. */
export const TUTORIAL_ACTION_NOTICE =
  "You can try this once the welcome tutorial is done. It only takes a couple of minutes.";

/**
 * The copy-to-chat refusal. Names the composer specifically, since that is the
 * one thing the tutorial visibly locks, and matches LOCKED_LABEL in
 * PersistentChatPanel.
 */
export const COPY_LOCKED_NOTICE =
  "Finish the welcome tutorial to unlock chat. Then you can copy any ad.";

/**
 * Refuse an action that the welcome tutorial is not ready for, and say so.
 *
 * The walkthrough sends people into panels like Campaigns and Creatives on
 * purpose, standing them in front of buttons (Generate, New campaign, Analyze)
 * that spend money or start real work before the tour has explained any of it.
 * Not a blanket lock: Products, Integrations and Brand stay fully live, since
 * setting a margin, connecting Meta and reading the brand kit are themselves
 * steps, and gating them would make the tutorial impossible to finish.
 *
 * ⚠️ Keyed on `active`, the same flag that locks the composer
 * (`composerLocked = tutorialActive` in PersistentChatPanel). Reading a
 * different signal here would let the two drift apart.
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
