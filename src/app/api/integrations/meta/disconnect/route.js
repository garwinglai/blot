/**
 * Meta OAuth Disconnect
 * POST /api/integrations/meta/disconnect
 * 
 * Revokes Meta access and marks integration as inactive
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST() {
  try {
    const { user, error, supabase } = await getAuthUser();
    
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get current integration to revoke token
    const { data: integration } = await supabase
      .from("user_integrations")
      .select("access_token")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .single();

    // Revoke token with Meta (best effort)
    if (integration?.access_token) {
      try {
        await fetch(
          `https://graph.facebook.com/v21.0/me/permissions?access_token=${integration.access_token}`,
          { method: "DELETE" }
        );
      } catch (revokeErr) {
        console.error("[Meta Disconnect] Failed to revoke token:", revokeErr);
        // Continue anyway - we'll still mark as disconnected
      }
    }

    // Mark integration as inactive and clear tokens
    const { error: updateError } = await supabase
      .from("user_integrations")
      .update({
        is_active: false,
        disconnected_at: new Date().toISOString(),
        access_token: null,
        refresh_token: null,
      })
      .eq("user_id", user.id)
      .eq("platform", "meta");

    if (updateError) {
      console.error("[Meta Disconnect] Failed to update:", updateError);
      return NextResponse.json(
        { error: "Failed to disconnect" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[Meta Disconnect] Error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
