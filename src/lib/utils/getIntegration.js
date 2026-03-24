/**
 * Get integration for authenticated user — shared utility
 * Works for any platform (shopify, meta, etc.)
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { touchLastSynced } from "@/lib/utils/touchLastSynced";

/**
 * Get the user's integration for a given platform
 * @param {string} platform - "shopify", "meta", etc.
 * @returns {Object} { user, integration, supabase, error, status }
 */
export async function getIntegration(platform) {
  const { user, error: authError, supabase } = await getAuthUser();

  if (authError || !user) {
    return { user: null, integration: null, supabase: null, error: "Unauthorized", status: 401 };
  }

  const { data: integration, error: fetchError } = await supabase
    .from("user_integrations")
    .select("*")
    .eq("user_id", user.id)
    .eq("platform", platform)
    .eq("is_active", true)
    .single();

  if (fetchError || !integration) {
    return {
      user,
      integration: null,
      supabase,
      error: `${platform} integration not found. Please connect in Settings.`,
      status: 404,
    };
  }

  if (!integration.access_token) {
    return {
      user,
      integration: null,
      supabase,
      error: `No access token. Please reconnect ${platform}.`,
      status: 400,
    };
  }

  touchLastSynced(supabase, integration);

  return { user, integration, supabase, error: null, status: 200 };
}
