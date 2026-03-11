"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for daily usage data (today's count + history for the bar chart).
 * @param {number} days - Number of days of history (default 14)
 */
export function useUsage(days = 14) {
  const { data, isLoading, error, mutate } = useSWR(
    `/api/billing/usage?days=${days}`,
    fetcher,
    { revalidateOnFocus: true, refreshInterval: 60000 }
  );

  return {
    today: data?.today || { used: 0, cap: 0, percentage: 0 },
    history: data?.history || [],
    plan: data?.plan || "free_trial_week",
    loading: isLoading,
    error,
    refetch: mutate,
  };
}
