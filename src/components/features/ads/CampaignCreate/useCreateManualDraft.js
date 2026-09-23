"use client";

import { useCallback, useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import { refreshCampaignsList } from "@/hooks/campaign/campaignsListKey";
import { getUserTimeZone } from "@/lib/utils/timezone";

/**
 * Start a hand-built campaign: one POST, one draft, one place to land.
 *
 * The draft is saved before anything is filled in, so the owner can walk away
 * mid-build and find it in Drafts.
 *
 * ⚠️ The Blot path must not come through here. Blot writes its own campaign once
 * it has a plan, and a pre-made empty row makes it hand that one back instead of
 * building. See /api/campaigns/draft's header.
 *
 * Shared by the create flow's manual path and CampaignsPanel's "Stop Blot and
 * build myself", which already knows the product and skips the picker.
 */
export function useCreateManualDraft() {
  const { brandKit } = useBrandKit();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const createDraft = useCallback(async (product) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/campaigns/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: product?.dbId || null,
          brand_name: brandKit?.business?.name || brandKit?.business_name || null,
          // The zone the draft's morning agent keeps time by. Only the browser knows it, and
          // this POST is the one moment on the manual path where it can be captured.
          timeZone: getUserTimeZone(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.campaign_id) {
        throw new Error(data?.error || `Couldn't create the campaign (${res.status})`);
      }
      // The Drafts tab has to agree the moment this returns — its list is mounted
      // behind the builder the owner is about to land in, so nothing would refetch
      // it and Back would show an empty tab.
      refreshCampaignsList();
      return { campaignId: data.campaign_id, planId: data.plan_id, product };
    } catch (err) {
      setError(err?.message || "Couldn't create the campaign. Try again.");
      setBusy(false);
      return null;
    }
  }, [brandKit]);

  // Identity-stable, so an effect can clear the pair without listing them.
  const reset = useCallback(() => {
    setBusy(false);
    setError(null);
  }, []);

  return { createDraft, busy, error, reset };
}
