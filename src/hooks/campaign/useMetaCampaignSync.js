"use client";

import { useCallback, useState } from "react";
import { useMetaCampaigns } from "@/hooks";

/**
 * Pull the Meta campaign list fresh, and the button state that goes with it.
 *
 * Lives as a hook because the CONTROL and the DATA sit in different components: the
 * Refresh button belongs in the Campaigns panel's action row beside "+ Campaign",
 * while the table it refreshes is rendered a level down in CampaignsContent. Both
 * call `useMetaCampaigns` with the same arguments, and SWR keys on the resulting
 * URL, so they share one cache entry and this `mutate` revalidates the list the
 * user is actually looking at.
 *
 * @param {?string} adAccountId the account currently scoped in the panel
 */
export function useMetaCampaignSync(adAccountId) {
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState(null);
  // Same options as CampaignsContent — the shared SWR key is the whole point.
  const { mutate } = useMetaCampaigns({ adAccountId, datePreset: "maximum" });

  const refresh = useCallback(async () => {
    setSyncing(true);
    try {
      await fetch("/api/campaigns/sync-meta", { method: "POST" });
      await mutate();
      setLastSynced(new Date());
    } catch (err) {
      // Never throws: a failed sync leaves the list showing the last good data,
      // which is a better outcome than an error state over a working table.
      console.error("[sync-meta]", err);
    }
    setSyncing(false);
  }, [mutate]);

  return { refresh, syncing, lastSynced };
}
