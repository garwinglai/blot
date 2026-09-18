"use client";

import { createContext, useContext, useState } from "react";

/**
 * The box a settings drawer is allowed to cover.
 *
 * ⚠️ THE DRAWER BELONGS TO THE PANEL, NOT THE SCREEN. It edits one field of the
 * thing you are looking at, and a full-screen overlay says the opposite — it
 * reads as leaving the campaign rather than adjusting it, and it blacks out the
 * chat the owner is talking to Blot in. Scoped here, the panel dims, the rest of
 * the workspace keeps working, and the edit stays visibly part of the page.
 *
 * A drawer rendered with no boundary above it falls back to the viewport, so a
 * surface outside the builder still works rather than silently rendering nothing.
 */
const DrawerBoundaryContext = createContext(null);

export function useDrawerBoundary() {
  return useContext(DrawerBoundaryContext);
}

export default function DrawerBoundary({ className = "", children }) {
  // State, not a ref: the drawer needs a RE-RENDER once the node exists, and a
  // ref assignment does not cause one — the first drawer opened would portal
  // into null and render nothing.
  const [node, setNode] = useState(null);
  return (
    <DrawerBoundaryContext.Provider value={node}>
      <div ref={setNode} className={`relative overflow-hidden ${className}`}>
        {children}
      </div>
    </DrawerBoundaryContext.Provider>
  );
}
