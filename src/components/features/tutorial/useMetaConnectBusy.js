"use client";

import { useEffect } from "react";
import { mutate } from "swr";
import { setMetaConnectPhase } from "@/lib/integrations/meta/connectPhase";
import { useMetaConnectPhase } from "@/hooks/integrations/useMetaConnectPhase";

/**
 * The running Meta connect's phase for a Connect Meta button in the tutorial,
 * or null when the button should be its normal self.
 *
 * "done" stays busy until the tutorial's own read sees the result (`settled`:
 * connected, or granted with no ad account). It asks for that read straight
 * away rather than on the next poll, and lets go after 20 seconds so a read
 * that never settles cannot leave the button spinning.
 */
export function useMetaConnectBusy(settled) {
  const phase = useMetaConnectPhase();

  useEffect(() => {
    if (phase !== "done") return;
    if (settled) return setMetaConnectPhase(null);
    mutate("tutorial");
    const t = setTimeout(() => setMetaConnectPhase(null), 20000);
    return () => clearTimeout(t);
  }, [phase, settled]);

  return settled ? null : phase;
}
