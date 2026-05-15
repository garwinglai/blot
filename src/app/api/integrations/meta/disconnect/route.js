/**
 * Meta OAuth Disconnect
 * POST /api/integrations/meta/disconnect
 * 
 * Revokes Meta access and removes all Meta integrations
 * 
 * Best Practice Notes:
 * - We hard delete integration rows since they can be recreated on reconnect
 * - We revoke the token with Meta for security
 * - Campaign/ad data fetched from Meta is not stored locally (fetched on demand)
 * - If you store campaign data locally in the future, consider soft delete with scheduled purge
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { bustStrategistCacheForUser } from "@/lib/utils/strategistCache";

export async function POST() {
  try {
    const { user, error, supabase } = await getAuthUser();
    
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get all Meta integrations to revoke tokens (they all share the same token)
    const { data: integrations } = await supabase
      .from("user_integrations")
      .select("id, access_token")
      .eq("user_id", user.id)
      .eq("platform", "meta");

    // Revoke the user's permission grant on Meta's side. Without this, the
    // next OAuth attempt shows pages as "Previously shared" with un-toggleable
    // checkboxes because Meta still considers the grant live.
    //
    // Verify the response and surface success/failure to the client so the UI
    // can prompt the user to manually remove the app from Facebook Settings →
    // Apps and Websites if our server-side revoke didn't take.
    const tokenToRevoke = integrations?.find((i) => i.access_token)?.access_token;
    let metaRevoked = false;
    let metaRevokeError = null;
    if (tokenToRevoke) {
      try {
        const res = await fetch(
          `https://graph.facebook.com/v25.0/me/permissions?access_token=${encodeURIComponent(tokenToRevoke)}`,
          { method: "DELETE" }
        );
        const body = await res.json().catch(() => ({}));
        // Meta returns { success: true } on real revoke. Some token states
        // (already-revoked, expired) return success=false or an error object.
        metaRevoked = res.ok && body?.success === true;
        if (!metaRevoked) {
          metaRevokeError = body?.error?.message || `Meta returned status ${res.status}`;
          console.error("[Meta Disconnect] Revoke not confirmed:", body);
        }
      } catch (revokeErr) {
        metaRevokeError = revokeErr.message || "Network error";
        console.error("[Meta Disconnect] Failed to revoke token:", revokeErr);
      }
    }

    // Delete all Meta integration rows for this user
    // Hard delete is appropriate here because:
    // 1. No local campaign data is stored (fetched on-demand from Meta)
    // 2. Integration can be fully recreated on reconnect
    // 3. Tokens are already revoked with Meta
    const { error: deleteError } = await supabase
      .from("user_integrations")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", "meta");

    if (deleteError) {
      console.error("[Meta Disconnect] Failed to delete:", deleteError);
      return NextResponse.json(
        { error: "Failed to disconnect" },
        { status: 500 }
      );
    }

    // Clear the user's default pixel from business_profiles.campaign_defaults.
    // Pixels are owned by ad accounts; on reconnect with a different account
    // the saved id would point at a pixel the new account can't use, and the
    // strategist would skip the pixel intake card.
    const { data: bp } = await supabase
      .from("business_profiles")
      .select("campaign_defaults")
      .eq("user_id", user.id)
      .maybeSingle();
    const existingDefaults = (bp?.campaign_defaults && typeof bp.campaign_defaults === "object")
      ? bp.campaign_defaults : null;
    if (existingDefaults && "pixel" in existingDefaults) {
      const { pixel: _removed, ...rest } = existingDefaults;
      await supabase
        .from("business_profiles")
        .update({ campaign_defaults: rest })
        .eq("user_id", user.id);
      bustStrategistCacheForUser(supabase, user.id, ["business_location"]).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      deletedCount: integrations?.length || 0,
      metaRevoked,
      metaRevokeError,
      // If metaRevoked is false, the UI should prompt: "Removed from Blot.
      // To fully reset on Facebook, go to facebook.com/settings → Apps and
      // Websites → Active → remove Blot AI."
    });
  } catch (err) {
    console.error("[Meta Disconnect] Error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
