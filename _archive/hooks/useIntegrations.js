import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { openOAuthPopup } from "@/utils/oauth-popup";

const ERROR_MESSAGES = {
  x_not_configured: "X integration is not configured. Please contact support.",
  invalid_state: "Invalid session. Please try again.",
  token_exchange_failed: "Failed to connect. Please try again.",
  oauth_access_denied: "You denied access. Please try again if you want to connect.",
  missing_params: "Connection failed. Please try again.",
  state_expired: "Session expired. Please try again.",
  profile_fetch_failed: "Could not fetch profile. Please try again.",
  save_failed: "Failed to save connection. Please try again.",
  callback_failed: "Connection failed. Please try again.",
};

export function useIntegrations() {
  const [connectedIntegrations, setConnectedIntegrations] = useState({
    meta: false,
    instagram: false,
    x: false,
  });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ type: "", text: "" });

  const loadIntegrations = async () => {
    try {
      const supabase = createClient();
      const { data: integrations, error } = await supabase
        .from("user_integrations")
        .select("platform, is_active")
        .eq("is_active", true);

      if (error) throw error;

      const connected = {
        meta: false,
        instagram: false,
        x: false,
      };

      integrations?.forEach((int) => {
        connected[int.platform] = true;
      });

      setConnectedIntegrations(connected);
    } catch (error) {
      console.error("Error loading integrations:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIntegrations();
  }, []);

  const handleConnect = (integrationId) => {
    openOAuthPopup(integrationId, {
      onSuccess: (data) => {
        console.log("OAuth success:", data);
        setMessage({
          type: "success",
          text: `Successfully connected to ${integrationId.toUpperCase()}!`,
        });
        setTimeout(() => setMessage({ type: "", text: "" }), 5000);
        loadIntegrations();
      },
      onError: (data) => {
        console.error("OAuth error:", data);
        setMessage({
          type: "error",
          text: ERROR_MESSAGES[data.error] || "Failed to connect. Please try again.",
        });
        setTimeout(() => setMessage({ type: "", text: "" }), 5000);
      },
      onClose: () => {
        console.log("OAuth popup closed");
      },
    });
  };

  const handleDisconnect = async (integrationId) => {
    try {
      const supabase = createClient();

      const { error } = await supabase
        .from("user_integrations")
        .update({
          is_active: false,
          disconnected_at: new Date().toISOString(),
        })
        .eq("platform", integrationId);

      if (error) throw error;

      setConnectedIntegrations((prev) => ({
        ...prev,
        [integrationId]: false,
      }));

      setMessage({
        type: "success",
        text: `Disconnected from ${integrationId.toUpperCase()}`,
      });
      setTimeout(() => setMessage({ type: "", text: "" }), 3000);
    } catch (error) {
      console.error("Error disconnecting:", error);
      setMessage({
        type: "error",
        text: "Failed to disconnect. Please try again.",
      });
      setTimeout(() => setMessage({ type: "", text: "" }), 3000);
    }
  };

  return {
    connectedIntegrations,
    loading,
    message,
    handleConnect,
    handleDisconnect,
  };
}
