import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook to fetch a specific lead search and its leads
 *
 * With Firecrawl, searches complete synchronously in the POST handler.
 * This hook just fetches the cached results.
 *
 * @param {string|null} searchId - Search ID to fetch
 * @returns {Object} SWR response with search and leads
 */
export function useLeadSearch(searchId) {
  const { data, error, isLoading, mutate } = useSWR(
    searchId ? `/api/leads/search/${searchId}` : null,
    fetcher,
    {
      // Re-fetch when user returns to tab
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
    }
  );

  return {
    search: data?.search || null,
    leads: data?.leads || [],
    isLoading,
    isCompleted: data?.search?.status === "completed",
    isFailed: data?.search?.status === "failed",
    error: error || data?.error,
    mutate,
  };
}
