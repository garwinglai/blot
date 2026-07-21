/**
 * POST /api/brand-kit/canva-sync
 *
 * Fetches brand kit data (colors, fonts) from user's connected Canva account.
 * Returns normalized data for frontend conflict resolution — does NOT write to branding table.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getValidToken } from "@/services/integrations";

export async function POST() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) {
    return NextResponse.json({ error: authError }, { status: 401 });
  }

  try {
    // Route through the JIT gateway so the token refreshes here too (this
    // endpoint previously never refreshed, unlike browse/export).
    const { error: tokenError, status } = await getValidToken(supabase, user.id, "canva");
    if (tokenError) return NextResponse.json({ error: tokenError }, { status });

    // The Canva Connect API does not expose a /brand-kits endpoint.
    // See https://www.canva.dev/docs/connect/api-reference/
    return NextResponse.json({ colors: null, fonts: [], brandKitName: null });
  } catch (err) {
    console.error("[Canva Sync] Error:", err.message);
    return NextResponse.json({ error: "unexpected", message: err.message }, { status: 500 });
  }
}
