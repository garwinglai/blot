"use client";

import { useState, useEffect, useCallback } from "react";
import { createClient } from "@/services/database/client";

export function useFigmaIntegration() {
  const [integration, setIntegration] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [justConnected, setJustConnected] = useState(false);

  // Fetch integration status on mount
  useEffect(() => {
    fetchIntegration();
  }, []);

  const fetchIntegration = async () => {
    try {
      setLoading(true);
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setIntegration(null);
        return;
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
          setIntegration(null);
          return;
        }
        throw fetchError;
      }

      setIntegration(data || null);
    } catch (err) {
      // Don't show error for empty results
      if (err?.code === "PGRST116") {
        setIntegration(null);
        return;
      }
      console.error("Failed to fetch integration:", err);
      setError(err?.message || "Failed to fetch integration");
    } finally {
      setLoading(false);
    }
  };

  // Start OAuth flow
  const connect = useCallback(async () => {
    try {
      setError(null);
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
        if (event.data?.type === 'figma-oauth-success') {
          window.removeEventListener('message', handleMessage);
          await fetchIntegration();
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
          // Refetch integration status
          await fetchIntegration();
        }
      }, 500);
    } catch (err) {
      setError(err.message);
    }
  }, []);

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
      await fetchIntegration();

      return data;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setSyncing(false);
    }
  }, []);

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

      setIntegration(null);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  // Computed values
  const isConnected = !!integration;
  const selectedFile = integration?.metadata?.selected_file_name || null;
  const lastSynced = integration?.last_synced_at || null;

  return {
    // State
    integration,
    isConnected,
    loading,
    error,
    justConnected,
    clearJustConnected: () => setJustConnected(false),

    // Actions
    connect,
    disconnect,
    syncFile,
    syncing,
    refetch: fetchIntegration,

    // Data
    selectedFile,
    lastSynced,
  };
}
