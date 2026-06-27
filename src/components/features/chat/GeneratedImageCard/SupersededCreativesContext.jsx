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

/**
 * Parallel context for creative APPROVAL cards (add_creative pending_actions),
 * keyed by message id. When the owner asks Blot to tweak a refresh creative, a
 * newer card supersedes the older one, which disables the older card's Approve.
 */
const SupersededCreativeCardsContext = createContext(null);

export function SupersededCreativeCardsProvider({ value, children }) {
  return (
    <SupersededCreativeCardsContext.Provider value={value}>
      {children}
    </SupersededCreativeCardsContext.Provider>
  );
}

export function useIsCreativeCardSuperseded(messageId) {
  const set = useContext(SupersededCreativeCardsContext);
  return Boolean(set && messageId && set.has(messageId));
}
