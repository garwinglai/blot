"use client";

import { createContext, useContext } from "react";

/**
 * A subtree where every field shows its value and takes no edits.
 *
 * ⚠️ A CONTEXT RATHER THAN A `readOnly` PROP ON TEN COMPONENTS. The brand kit is
 * assembled from shared pieces — BusinessContextSection, VoiceTab, AvatarTab,
 * and the six feedstock fields under them — and every one of those is the SAME
 * file Settings renders. Threading a flag down would have put a pre-signup
 * concern into ten signed-in components and left the next person to add a field
 * with a way to forget it. The provider wraps once, at the boundary that
 * actually knows the difference.
 *
 * ⚠️ THE DEFAULT IS false, WHICH IS WHY SETTINGS IS UNAFFECTED. No provider, no
 * change: every existing render site keeps behaving exactly as it did.
 *
 * ⚠️ IT IS NOT THE SECURITY BOUNDARY AND MUST NEVER BE TREATED AS ONE. This
 * stops a person editing a form. What stops a WRITE is useLeadBrandKit handing
 * back no-op updaters in the same mode, and behind that the route. Anyone with
 * devtools can flip a React context.
 */
const ReadOnlyFieldsContext = createContext(false);

/**
 * ⚠️ READ-ONLY, NOT DISABLED, AND THE DIFFERENCE IS THE WHOLE POINT. `disabled`
 * greys a control out, drops it from the tab order and blocks selection — on a
 * panel whose entire job is to be READ, that dims the evidence to 50% and stops
 * someone copying their own description out of it. `readOnly` keeps full
 * contrast, keeps the keyboard, allows selection, and refuses the edit.
 */
export function useFieldsReadOnly() {
  return useContext(ReadOnlyFieldsContext);
}

export default function ReadOnlyFields({ children, readOnly = true }) {
  return (
    <ReadOnlyFieldsContext.Provider value={readOnly}>
      {children}
    </ReadOnlyFieldsContext.Provider>
  );
}
