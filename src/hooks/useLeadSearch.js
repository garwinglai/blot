import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook to poll a specific lead search for status updates
 * @param {string|null} searchId - Search ID to poll
 * @returns {Object} SWR response with search and leads
 */
export function useLeadSearch(searchId) {
  const { data, error, isLoading, mutate } = useSWR(
    searchId ? `/api/leads/search/${searchId}` : null,
    fetcher,
    {
      // Poll every 3 seconds while search is running
      refreshInterval: (data) => {
        if (data?.search?.status === "running") return 3000;
        if (data?.exa_status === "running") return 3000;
        return 0;
      },
      // Re-fetch when user returns to tab (important for catching completed searches)
      revalidateOnFocus: true,
      revalidateOnReconnect: true,
    }
  );

  return {
    search: data?.search || null,
    leads: data?.leads || [],
    exa_status: data?.exa_status,
    progress: data?.progress,
    isLoading,
    isRunning: data?.search?.status === "running" || data?.exa_status === "running",
    isCompleted: data?.search?.status === "completed",
    isFailed: data?.search?.status === "failed",
    error: error || data?.error,
    mutate,
  };
}
