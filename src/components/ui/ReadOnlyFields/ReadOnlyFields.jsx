"use client";

import { createContext, useContext } from "react";

/**
 * A subtree where every field shows its value and takes no edits.
 *
 * ⚠️ A context rather than a `readOnly` prop threaded through every field. The
 * brand kit is assembled from shared pieces (BusinessContextSection, VoiceTab,
 * AvatarTab, and the feedstock fields under them) that are the same files
 * Settings renders, so the provider wraps once at the boundary that knows the
 * difference, instead of every one of those components carrying the flag.
 *
 * The default is false, so no provider means no change: every existing render
 * site behaves exactly as it did.
 *
 * ⚠️ Not the security boundary. This stops a person editing a form; what stops
 * a write is useLeadBrandKit handing back no-op updaters in the same mode, and
 * behind that the route. Anyone with devtools can flip a React context.
 */
const ReadOnlyFieldsContext = createContext(false);

/**
 * ⚠️ Read-only, not disabled. `disabled` greys a control out, drops it from the
 * tab order and blocks selection, which on a panel whose entire job is to be
 * read would dim the evidence and stop someone copying their own description
 * out of it. `readOnly` keeps full contrast, keeps the keyboard, allows
 * selection, and refuses the edit.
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
