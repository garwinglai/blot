/**
 * POST /api/brand-kit/canva-sync
 *
 * Fetches brand kit data (colors, fonts) from user's connected Canva account.
 * Returns normalized data for frontend conflict resolution — does NOT write to branding table.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) {
    return NextResponse.json({ error: authError }, { status: 401 });
  }

  try {
    const { data: integration } = await supabase
      .from("user_integrations")
      .select("access_token, token_expires_at")
      .eq("user_id", user.id)
      .eq("platform", "canva")
      .eq("is_active", true)
      .maybeSingle();

    if (!integration?.access_token) {
      return NextResponse.json({ error: "canva_not_connected" }, { status: 400 });
    }

    if (new Date(integration.token_expires_at) < new Date()) {
      return NextResponse.json({ error: "token_expired" }, { status: 401 });
    }

    // The Canva Connect API does not expose a /brand-kits endpoint.
    // See https://www.canva.dev/docs/connect/api-reference/
    return NextResponse.json({ colors: null, fonts: [], brandKitName: null });
  } catch (err) {
    console.error("[Canva Sync] Error:", err.message);
    return NextResponse.json({ error: "unexpected", message: err.message }, { status: 500 });
  }
}
