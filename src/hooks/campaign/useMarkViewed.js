"use client";

import { useEffect } from "react";

/**
 * Stamps campaign_plans.last_viewed_at when the user opens the editorial
 * Overview tab. Debounced 30s by sessionStorage key so re-clicking the tab
 * inside the same session doesn't re-bump and lose meaningful "since" deltas.
 */
const DEBOUNCE_MS = 30 * 1000;

export function useMarkViewed(campaignId) {
  useEffect(() => {
    if (!campaignId) return;
    if (typeof window === "undefined") return;

    const storageKey = `blot:viewed:${campaignId}`;
    const lastStamped = Number(sessionStorage.getItem(storageKey) || 0);
    const now = Date.now();
    if (now - lastStamped < DEBOUNCE_MS) return;

    sessionStorage.setItem(storageKey, String(now));
    fetch(`/api/campaigns/${campaignId}/mark-viewed`, { method: "POST" }).catch(() => {
      // Best-effort. Failing to stamp shouldn't break the page.
      sessionStorage.removeItem(storageKey);
    });
  }, [campaignId]);
}
