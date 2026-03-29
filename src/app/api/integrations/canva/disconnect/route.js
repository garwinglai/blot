/**
 * Canva OAuth Disconnect
 * POST /api/integrations/canva/disconnect
 *
 * Revokes Canva tokens and removes integration record
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { revokeCanvaToken } from "@/services/integrations";

export async function POST() {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get existing integration to revoke token
    const { data: integrations } = await supabase
      .from("user_integrations")
      .select("id, refresh_token, access_token")
      .eq("user_id", user.id)
      .eq("platform", "canva");

    // Revoke refresh token (also invalidates access tokens)
    const tokenToRevoke = integrations?.find((i) => i.refresh_token)?.refresh_token;
    if (tokenToRevoke) {
      await revokeCanvaToken(tokenToRevoke);
    }

    // Delete all Canva integration rows
    const { error: deleteError } = await supabase
      .from("user_integrations")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", "canva");

    if (deleteError) {
      console.error("[Canva Disconnect] Delete failed:", deleteError);
      return NextResponse.json({ error: "Failed to disconnect" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[Canva Disconnect] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
