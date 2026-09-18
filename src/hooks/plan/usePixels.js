"use client";

import useSWR from "swr";

/**
 * The pixels on the ad account this plan will launch into, plus which one the
 * account has set as its default (`currentPixelId`).
 *
 * ⚠️ ONE ACCOUNT'S PIXELS, NEVER A MERGED LIST. A user with several ad accounts
 * has several pixel lists, and a pixel from account A cannot be attached to a
 * campaign on account B — see resolvePixelAccountRow. The route resolves the
 * account from the plan, so the list is always the one this plan can actually use.
 *
 * POST rather than GET because the route takes a planId body; SWR keys on the
 * plan so two ad sets in the same plan share one fetch.
 */
const fetcher = async (planId) => {
  const res = await fetch("/api/integrations/meta/refresh-pixels", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ planId }),
  });
  if (!res.ok) return { pixels: [], currentPixelId: null };
  return res.json();
};

export function usePixels(planId) {
  const { data, isLoading } = useSWR(
    planId ? ["plan-pixels", planId] : null,
    ([, id]) => fetcher(id),
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
  return {
    pixels: data?.pixels || [],
    defaultPixelId: data?.currentPixelId || null,
    isLoading,
  };
}
