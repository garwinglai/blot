import useSWR from "swr";

const CACHE_KEY = "customer-lists";

async function fetchCustomerLists() {
  const res = await fetch("/api/customer-lists");
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || "Couldn't load customer lists");
  return Array.isArray(data.lists) ? data.lists : [];
}

/**
 * Fetch + cache the user's customer lists. Single source of truth used by
 * both the intake audience picker and the Settings → Defaults → Audience
 * panel — they share one cache entry, so adding a list in the panel flows
 * back to the intake picker in real time without prop drilling.
 *
 * Mutate the cache externally with `mutate("customer-lists")` (or use the
 * returned `refresh()`) after build / upload / delete / resync to trigger
 * a re-fetch.
 *
 * @param {boolean} enabled — pass false to skip the fetch entirely
 */
export function useCustomerLists(enabled = true) {
  const { data, error, isLoading, mutate } = useSWR(
    enabled ? CACHE_KEY : null,
    fetchCustomerLists,
    {
      // Background-cron updates meta_match_count silently (privacy-floor cap,
      // matching → ready transitions, etc.). Without revalidate-if-stale the
      // intake card can sit on hours-old SWR data and render numbers that
      // disagree with the DB. Cheap GET; fine to refire on mount.
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: true,
    },
  );
  return {
    lists: data || [],
    error: error?.message || null,
    loading: enabled && isLoading,
    refresh: mutate,
  };
}

export const CUSTOMER_LISTS_CACHE_KEY = CACHE_KEY;
