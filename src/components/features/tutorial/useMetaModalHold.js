"use client";

import { useEffect } from "react";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * Tell the walkthrough that a Meta connect dialog is on screen, so it stops
 * talking until the dialog is gone.
 *
 * ⚠️ IT EXISTS BECAUSE `metaConnected` IS NOT "THE OWNER IS DONE". The signal
 * flips the moment a spendable ad account lands, and the owner still has an ad
 * account picker and a pixel dialog with a Done button in front of them. The step
 * after Meta therefore typed itself out, three buttons and all, behind a dimmed
 * backdrop — and the dialog closed onto a question that had already finished
 * asking itself. See heldForMetaModal.
 *
 * ⚠️ IT REPORTS OPEN AND CLOSED, NEVER "DISMISSED". Unmounting releases the hold,
 * so closing the dialog, navigating away, or reloading all let the walkthrough
 * carry on. Nothing remembers that a dialog was ever shown, which is what keeps a
 * reload mid-flow from stranding the tour.
 *
 * ⚠️ CALL IT UNCONDITIONALLY AND PASS THE FLAG. A modal that returns null before
 * its own hook would break the rules of hooks, and both of these have an early
 * exit — one on `isOpen`, one on a missing integration.
 *
 * @param {boolean} open Is this dialog currently on screen?
 */
export function useMetaModalHold(open) {
  const { reportMetaModal } = useTutorial();
  useEffect(() => {
    if (!open) return undefined;
    reportMetaModal(true);
    return () => reportMetaModal(false);
  }, [open, reportMetaModal]);
}
