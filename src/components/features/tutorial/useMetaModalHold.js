"use client";

import { useEffect } from "react";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * Tell the walkthrough that a Meta connect dialog is on screen, so it stops
 * talking until the dialog is gone.
 *
 * ⚠️ `metaConnected` flips once a spendable ad account lands, but the owner can
 * still have an ad account picker or pixel dialog open in front of them. Without
 * this, the step after Meta types itself out behind that dialog. See
 * heldForMetaModal.
 *
 * Unmounting releases the hold (never "dismissed" explicitly), so closing,
 * navigating away, or reloading all let the walkthrough carry on.
 *
 * ⚠️ Call it unconditionally and pass the flag as the argument. A modal that
 * returns null before its own hook call would break the rules of hooks.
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
