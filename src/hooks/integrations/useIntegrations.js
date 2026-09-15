"use client";

import useSWR from "swr";
import { createClient } from "@/services/database/client";

/**
 * Fetch all active integrations for the current user
 */
const fetchIntegrations = async () => {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return [];
  }

  const { data, error } = await supabase
    .from("user_integrations")
    .select("id, platform, platform_username, is_active, metadata, last_synced_at, connected_at, ad_account_id")
    .eq("user_id", user.id)
    .eq("is_active", true)
    // Stable order: with no default marked, the Meta card shows the oldest account,
    // the same one the server falls back to (defaultAdAccount.js).
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (error) {
    // Table doesn't exist or other error - return empty
    if (error.code === "42P01") {
      return [];
    }
    console.error("Failed to fetch integrations:", error);
    return [];
  }

  return data || [];
};

/**
 * Hook for fetching user's connected integrations
 * Used for / mentions in chat
 */
export function useIntegrations() {
  const { data: integrations, isLoading, error, mutate } = useSWR(
    "user-integrations",
    fetchIntegrations,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000,
    }
  );

  return {
    integrations: integrations || [],
    loading: isLoading,
    error,
    refetch: mutate,
  };
}
