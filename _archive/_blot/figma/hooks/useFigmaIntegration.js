"use client";

import { useState, useCallback, useRef } from "react";
import useSWR from "swr";
import { createClient } from "@/services/database/client";

// Fetcher function for SWR
const fetchIntegration = async () => {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const { data, error: fetchError } = await supabase
    .from("user_integrations")
    .select("*")
    .eq("user_id", user.id)
    .eq("platform", "figma")
    .eq("is_active", true)
    .single();

  // Handle various "no data" scenarios gracefully
  if (fetchError) {
    // PGRST116 = no rows returned (expected when not connected)
    // 42P01 = table doesn't exist (need to run migrations)
    if (fetchError.code === "PGRST116" || fetchError.code === "42P01") {
      return null;
    }
    throw fetchError;
  }

  return data || null;
};

export function useFigmaIntegration() {
  const [error, setError] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [justConnected, setJustConnected] = useState(false);

  // Track if OAuth callback has already been processed (prevents double-fetch)
  const oauthProcessedRef = useRef(false);

  // SWR for data fetching with caching
  const { data: integration, isLoading, mutate } = useSWR("figma-integration", fetchIntegration, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 60000, // Don't refetch within 60 seconds
    onError: (err) => {
      // Don't show error for empty results
      if (err?.code !== "PGRST116") {
        console.error("Failed to fetch integration:", err);
        setError(err?.message || "Failed to fetch integration");
      }
    },
  });

  // Start OAuth flow
  const connect = useCallback(async () => {
    try {
      setError(null);
      oauthProcessedRef.current = false; // Reset for new OAuth flow

      const response = await fetch("/api/integrations/figma/connect");
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to connect");
      }

      // Open OAuth popup
      const width = 600;
      const height = 700;
      const left = window.screenX + (window.outerWidth - width) / 2;
      const top = window.screenY + (window.outerHeight - height) / 2;

      const popup = window.open(
        data.url,
        "figma_oauth",
        `width=${width},height=${height},left=${left},top=${top},popup=1`
      );

      // Listen for message from popup
      const handleMessage = async (event) => {
        if (event.data?.type === 'figma-oauth-success' && !oauthProcessedRef.current) {
          oauthProcessedRef.current = true;
          window.removeEventListener('message', handleMessage);
          await mutate();
          setJustConnected(true);
        } else if (event.data?.type === 'figma-oauth-error') {
          window.removeEventListener('message', handleMessage);
          setError('Failed to connect to Figma');
        }
      };
      window.addEventListener('message', handleMessage);

      // Also poll for popup close as fallback
      const pollTimer = setInterval(async () => {
        if (popup?.closed) {
          clearInterval(pollTimer);
          window.removeEventListener('message', handleMessage);
          // Only refetch if message handler didn't already handle it
          if (!oauthProcessedRef.current) {
            oauthProcessedRef.current = true;
            await mutate();
          }
        }
      }, 500);
    } catch (err) {
      setError(err.message);
    }
  }, [mutate]);

  // Sync a file (takes file key and name directly)
  const syncFile = useCallback(async (fileKey, fileName) => {
    try {
      setSyncing(true);
      setError(null);

      const response = await fetch("/api/integrations/figma/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileKey, fileName }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to sync");
      }

      // Refetch integration to get updated metadata
      await mutate();

      return data;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setSyncing(false);
    }
  }, [mutate]);

  // Disconnect
  const disconnect = useCallback(async () => {
    try {
      setError(null);

      const response = await fetch("/api/integrations/figma/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers: ["figma"] }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to disconnect");
      }

      // Update cache to null
      mutate(null, false);
    } catch (err) {
      setError(err.message);
    }
  }, [mutate]);

  // Computed values
  const isConnected = !!integration;
  const selectedFile = integration?.metadata?.selected_file_name || null;
  const lastSynced = integration?.last_synced_at || null;

  return {
    // State
    integration,
    isConnected,
    loading: isLoading,
    error,
    justConnected,
    clearJustConnected: () => setJustConnected(false),

    // Actions
    connect,
    disconnect,
    syncFile,
    syncing,
    refetch: mutate,

    // Data
    selectedFile,
    lastSynced,
  };
}
