"use client";

import useSWR from "swr";
import { createClient } from "@/services/database/client";

// Fetcher function for SWR
const fetchUser = async () => {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return user;
};

/**
 * Hook to get the current authenticated user.
 * Uses SWR for caching - instant data on revisit.
 */
export function useUser() {
  const { data: user, error, isLoading, mutate } = useSWR("user", fetchUser, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 60000, // Don't refetch within 60 seconds
  });

  // Determine if user signed in via OAuth (Google) or Email/Password
  const isOAuthUser = user?.app_metadata?.provider === "google" ||
    user?.identities?.some(id => id.provider === "google");

  // Extract display name from user metadata
  const userName = user?.user_metadata?.full_name || user?.user_metadata?.name || null;

  return {
    user: user ?? null,
    loading: isLoading,
    error,
    isOAuthUser,
    userName,
    email: user?.email || null,
    refetch: mutate,
  };
}
