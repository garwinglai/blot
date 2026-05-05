"use client";

import useSWR from "swr";

/**
 * After a brand-kit URL scrape, decide whether to prompt the user to connect
 * Shopify. We show the prompt when the scraped site is a Shopify store and
 * either nothing is connected yet, or the connected shop is a different store
 * than the one they just scraped.
 *
 * The detection call hits the same /api/onboarding/detect-platform endpoint
 * onboarding uses, so the regex + signature checks stay in one place.
 */

const fetcher = (url, body) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).then((r) => (r.ok ? r.json() : null));

const statusFetcher = (url) =>
  fetch(url).then((r) => (r.ok ? r.json() : null));

export function useShopifyConnectPrompt(sourceUrl) {
  const { data: detection } = useSWR(
    sourceUrl ? ["shopify-detect", sourceUrl] : null,
    () => fetcher("/api/onboarding/detect-platform", { url: sourceUrl }),
    { revalidateOnFocus: false, revalidateOnReconnect: false, dedupingInterval: 60000 },
  );

  const detected = detection?.platform === "shopify";

  const { data: status } = useSWR(
    detected ? "shopify-status" : null,
    () => statusFetcher("/api/integrations/shopify/status"),
    { revalidateOnFocus: false },
  );

  const detectedShop = detection?.shopDomain || null;
  const connectedShop = status?.shopDomain || null;
  const alreadyConnected = Boolean(status?.connected);

  // Only consider it a mismatch when both sides resolve to a concrete domain.
  const mismatch =
    alreadyConnected && detectedShop && connectedShop && detectedShop !== connectedShop;

  // Wait for the status query to finish before deciding to show — otherwise
  // the banner flashes between "detection done" and "status loaded."
  const statusLoaded = !detected || status !== undefined;
  const show = detected && statusLoaded && (!alreadyConnected || mismatch);

  return {
    show,
    detectedShop,
    connectedShop,
    mismatch: Boolean(mismatch),
  };
}
