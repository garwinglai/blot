"use client";

import { createContext, useContext } from "react";

/**
 * Carries the Set of generated-image entry ids whose "Use creative" action is
 * superseded by a newer card for the same ad box. Computed once from the full
 * message list (see computeSuperseded) and read by each GeneratedImageCard —
 * avoids threading a Set through ChatMessage's large prop list.
 *
 * Default null → useIsUseCreativeSuperseded returns false, so cards rendered
 * outside the provider behave exactly as before.
 */
const SupersededCreativesContext = createContext(null);

export function SupersededCreativesProvider({ value, children }) {
  return (
    <SupersededCreativesContext.Provider value={value}>
      {children}
    </SupersededCreativesContext.Provider>
  );
}

export function useIsUseCreativeSuperseded(entryId) {
  const set = useContext(SupersededCreativesContext);
  return Boolean(set && entryId && set.has(entryId));
}
