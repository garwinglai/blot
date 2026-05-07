import useSWR from "swr";

async function fetchPixels() {
  const res = await fetch("/api/integrations/meta/refresh-pixels", { method: "POST" });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Couldn't load pixels");
  return Array.isArray(data.pixels) ? data.pixels : [];
}

/**
 * Fetch + cache the pixel list for the user's connected Meta account.
 *
 * Designed for the intake flow: called eagerly at intake mount (in
 * IntakeQuestionBlock) so the fetch is in-flight by the time the user reaches
 * the pixel step. The pixel step calls the same hook and SWR's dedup means
 * both share one network request and one cached result — no re-fetch on
 * step navigation forward/back.
 *
 * Cache config: fetch ONCE per session. Revalidation on focus/reconnect/stale
 * is OFF because pixel lists rarely change and a surprise refetch mid-intake
 * would flicker the radio. Explicit refresh is exposed via the returned
 * `refresh()` (Refresh button + post `meta-pixels-updated` event hooks).
 *
 * @param {boolean} enabled — pass false to skip the fetch entirely (e.g. no
 *   Meta integration yet, or no ad account selected). Maps to SWR's
 *   conditional-key trick (`null` key disables the request).
 */
export function useMetaPixels(enabled = true) {
  const { data, error, isLoading, mutate } = useSWR(
    enabled ? "meta-pixels" : null,
    fetchPixels,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
    },
  );
  return {
    pixels: data || [],
    error: error?.message || null,
    loading: enabled && isLoading,
    refresh: mutate,
  };
}
