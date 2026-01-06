"use client";

import useSWR from "swr";
import { useCallback } from "react";

const fetcher = (url) => fetch(url).then((res) => res.json());

/**
 * Hook for fetching and managing user's ads
 */
export function useAds({ limit = 20, offset = 0, status = null } = {}) {
  // Build query string
  const params = new URLSearchParams();
  params.set("limit", limit.toString());
  params.set("offset", offset.toString());
  if (status) params.set("status", status);

  const queryString = params.toString();
  const { data, error, isLoading, mutate } = useSWR(
    `/api/ads?${queryString}`,
    fetcher
  );

  const refetch = useCallback(() => mutate(), [mutate]);

  return {
    ads: data?.ads || [],
    total: data?.total || 0,
    isLoading,
    error: error?.message || data?.error,
    refetch,
  };
}

/**
 * Hook for fetching a single ad by ID
 */
export function useAd(id) {
  const { data, error, isLoading, mutate } = useSWR(
    id ? `/api/ads/${id}` : null,
    fetcher
  );

  const updateAd = useCallback(
    async (updates) => {
      const response = await fetch(`/api/ads/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });

      const result = await response.json();
      if (!response.ok) throw new Error(result.error);

      mutate({ ad: result.ad }, false);
      return result.ad;
    },
    [id, mutate]
  );

  const deleteAd = useCallback(async () => {
    const response = await fetch(`/api/ads/${id}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error);
    }

    return true;
  }, [id]);

  return {
    ad: data?.ad || null,
    isLoading,
    error: error?.message || data?.error,
    updateAd,
    deleteAd,
    refetch: () => mutate(),
  };
}
