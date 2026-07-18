"use client";

import { createContext, useContext } from "react";

// Shared DOM slot in the campaign header where a plan step (Ad sets / Ads) hosts
// its primary "Add …" action. The active tab portals its own button into this
// slot, so the button sits in the page-title row without eating a content row —
// and it naturally switches between "Add an ad set" and "Add ad" because only
// the active tab is mounted. Keeps each tab's add logic + local nav state where
// it lives instead of lifting it up to the parent.
const HeaderActionSlotContext = createContext(null);

export const HeaderActionSlotProvider = HeaderActionSlotContext.Provider;

// The header slot DOM node, or null when the header hasn't mounted its slot.
export function useHeaderActionSlot() {
  return useContext(HeaderActionSlotContext);
}
