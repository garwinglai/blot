"use client";

import { useEffect, useState } from "react";

/**
 * Platform-aware modifier label for keyboard hints: "⌘" on Mac, "Ctrl" on
 * Windows/Linux. Resolved after mount (navigator is client-only) so SSR and the
 * first client render agree, avoiding a hydration mismatch.
 */
export default function usePlatformModKey() {
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    const plat = (typeof navigator !== "undefined" && (navigator.platform || navigator.userAgent)) || "";
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(plat));
  }, []);
  return isMac ? "⌘" : "Ctrl";
}
