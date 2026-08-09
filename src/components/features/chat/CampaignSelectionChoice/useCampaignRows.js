"use client";

import { useCallback, useMemo, useState } from "react";
import { CAMPAIGN_PICKER_PAGE_SIZE as PAGE } from "@/constants/campaignPicker";
import { sortLiveFirst } from "@/services/meta/statusFilters";

// The chat message carries the first page of campaigns. Everything past it is
// pulled once from the Meta list route — the same source the Campaigns panel
// reads — and then revealed a page at a time as the user scrolls.
function toPickerRow(campaign) {
  return {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status || campaign.effective_status || null,
    objective: campaign.objective || null,
    spend: campaign.insights?.spend ?? campaign.spend ?? null,
  };
}

export default function useCampaignRows({ campaigns, hasMore, adAccountId }) {
  const [rest, setRest] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [limit, setLimit] = useState(PAGE);

  // Merge on id: the first page came from the same account, so the fetched list
  // repeats it. Keeping the message's own rows first preserves their order.
  const rows = useMemo(() => {
    if (!rest) return campaigns;
    const seen = new Set(campaigns.map((c) => c.id));
    return [...campaigns, ...rest.filter((c) => !seen.has(c.id))];
  }, [campaigns, rest]);

  const hasUnloaded = Boolean(hasMore) && !rest;

  const loadRest = useCallback(async () => {
    if (loading || !hasUnloaded) return;
    setLoading(true);
    setError(null);
    try {
      const query = adAccountId ? `?adAccountId=${encodeURIComponent(adAccountId)}` : "";
      const res = await fetch(`/api/ads/meta/campaigns${query}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not load your other campaigns.");
      setRest(sortLiveFirst(data.campaigns || []).map(toPickerRow));
      setLimit((n) => n + PAGE);
    } catch (err) {
      setError(err.message || "Could not load your other campaigns.");
    } finally {
      setLoading(false);
    }
  }, [adAccountId, hasUnloaded, loading]);

  const revealMore = useCallback(() => setLimit((n) => n + PAGE), []);

  return { rows, limit, loading, error, hasUnloaded, loadRest, revealMore };
}
