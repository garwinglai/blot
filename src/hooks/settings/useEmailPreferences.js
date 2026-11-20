"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

const DEFAULT_PREFS = {
  account_issues: true,
  ad_rejections: true,
  ads_approved: true,
  performance_alerts: true,
  action_recommendations: true,
};

export function useEmailPreferences() {
  const { data, isLoading, error, mutate } = useSWR(
    "/api/settings/notifications",
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 30000 }
  );

  const updatePreference = async (category, enabled) => {
    const current = data?.preferences || DEFAULT_PREFS;
    mutate({ preferences: { ...current, [category]: enabled } }, false);

    await fetch("/api/settings/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category, enabled }),
    });

    mutate();
  };

  return {
    preferences: data?.preferences || DEFAULT_PREFS,
    loading: isLoading,
    error,
    updatePreference,
  };
}
