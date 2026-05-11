"use client";

import useSWR from "swr";

/**
 * Returns the user's business logo URL — the asset row flagged as is_logo.
 *
 * Shared SWR cache key ("assets") so multiple strategist cards in the same
 * conversation hit cache instead of re-fetching. revalidateOnFocus disabled
 * because the logo doesn't change often and re-fetching on tab switch would
 * cause a flash on every card.
 *
 * Returns null when assets haven't loaded yet OR when no logo is flagged —
 * each consumer card falls back to its own placeholder UI.
 */
const fetchAssets = async () => {
  const res = await fetch("/api/assets");
  if (!res.ok) return [];
  const data = await res.json();
  return data.assets || [];
};

export function useBusinessLogo() {
  const { data: assets } = useSWR("assets", fetchAssets, { revalidateOnFocus: false });
  return assets?.find((a) => a.is_logo)?.url || null;
}
