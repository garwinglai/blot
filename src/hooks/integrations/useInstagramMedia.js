"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Fetch the connected Instagram account's recent posts with engagement.
 * Pass `enabled=false` (e.g. when Instagram isn't connected) to skip the call.
 */
export function useInstagramMedia(enabled = true) {
  const { data, isLoading, error, mutate } = useSWR(
    enabled ? "/api/integrations/instagram/media" : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 60000 },
  );

  return {
    media: data?.media || [],
    fetchError: data?.error || null,
    loading: isLoading,
    error,
    refetch: mutate,
  };
}
