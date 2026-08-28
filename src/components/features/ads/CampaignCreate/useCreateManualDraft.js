"use client";

import { useCallback, useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import { refreshCampaignsList } from "@/hooks/campaign/campaignsListKey";

/**
 * Start a hand-built campaign: one POST, one draft, one place to land.
 *
 * ⚠️ THE DRAFT IS SAVED BEFORE ANYTHING IS FILLED IN, on purpose — the owner can
 * walk away mid-build and find it in Drafts. And ⚠️ THE BLOT PATH MUST NOT COME
 * THROUGH HERE: Blot writes its own campaign once it has a plan worth saving,
 * and a pre-made empty row makes it hand that one back instead of building.
 * See /api/campaigns/draft's header.
 *
 * Shared by the create flow's manual path and the "Build campaign myself" escape
 * hatch on the generating page, which already knows the product and so skips
 * straight past the picker.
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
