/**
 * Instagram OAuth Disconnect
 * POST /api/integrations/instagram/disconnect
 *
 * Removes the Instagram integration record. We deliberately do NOT revoke the
 * grant at Meta: Instagram connects through the same Meta app as the Meta Ads
 * integration, so a /me/permissions DELETE would also tear down a co-existing
 * Meta Ads connection. Discarding the stored token locally is sufficient — the
 * user can fully remove app access from Facebook Settings if they want to.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST() {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { error: deleteError } = await supabase
      .from("user_integrations")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", "instagram");

    if (deleteError) {
      console.error("[Instagram Disconnect] Delete failed:", deleteError);
      return NextResponse.json({ error: "Failed to disconnect" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[Instagram Disconnect] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
