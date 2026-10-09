"use client";

import { useSyncExternalStore } from "react";
import { metaConnectPhase, subscribeMetaConnectPhase } from "@/lib/integrations/meta/connectPhase";

/** The running Meta connect's phase, live. See lib/integrations/meta/connectPhase. */
export function useMetaConnectPhase() {
  return useSyncExternalStore(subscribeMetaConnectPhase, metaConnectPhase, () => null);
}
