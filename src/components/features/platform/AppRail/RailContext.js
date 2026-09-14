"use client";

import { createContext, useContext, useEffect } from "react";

/**
 * What the rail tells the rows inside it: whether the names are showing, and how
 * a row reports that it has opened a dropdown.
 *
 * setMenuOpen exists for the dropdowns. They anchor with `left-full` off the
 * rail's right edge, so reaching one moves the pointer out of the rail, which
 * would collapse it and slide the dropdown left. A row with something open pins
 * the rail wide until it closes.
 *
 * The default is `expanded: true` so a row rendered outside the rail (a test, or
 * anywhere else it gets reused) shows its name rather than a bare icon.
 */
const RailContext = createContext({ expanded: true, setMenuOpen: () => {} });

export const RailProvider = RailContext.Provider;

export function useRail() {
  return useContext(RailContext);
}

/**
 * Pin the rail open while `open` is true. Takes an id because more than one row
 * can be mid-interaction (a dropdown open, another one focused), so the rail
 * counts them rather than tracking a single boolean.
 */
export function useRailMenu(id, open) {
  const { setMenuOpen } = useRail();
  useEffect(() => {
    setMenuOpen(id, open);
    // Unmounting with a menu open would leave the rail pinned forever.
    return () => setMenuOpen(id, false);
  }, [id, open, setMenuOpen]);
}
