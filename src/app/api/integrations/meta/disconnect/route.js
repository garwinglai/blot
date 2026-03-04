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

    // Revoke token with Meta (best effort, only need to do once)
    const tokenToRevoke = integrations?.find((i) => i.access_token)?.access_token;
    if (tokenToRevoke) {
      try {
        await fetch(
          `https://graph.facebook.com/v25.0/me/permissions?access_token=${tokenToRevoke}`,
          { method: "DELETE" }
        );
      } catch (revokeErr) {
        console.error("[Meta Disconnect] Failed to revoke token:", revokeErr);
        // Continue anyway - we'll still remove the integration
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

    return NextResponse.json({ 
      success: true,
      deletedCount: integrations?.length || 0,
    });
  } catch (err) {
    console.error("[Meta Disconnect] Error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
