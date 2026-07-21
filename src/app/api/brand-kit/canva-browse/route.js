/**
 * POST /api/brand-kit/canva-browse
 *
 * Fetches all brand kits AND recent designs from user's Canva account.
 * Used by the onboarding selection UI to let users pick what to import.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getValidToken } from "@/services/integrations";

const CANVA_API = "https://api.canva.com/rest/v1";

export async function POST() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) return NextResponse.json({ error: authError }, { status: 401 });

  try {
    const { token, error: tokenError, status } = await getValidToken(supabase, user.id, "canva");
    if (tokenError) return NextResponse.json({ error: tokenError }, { status });

    const headers = { Authorization: `Bearer ${token}` };

    // The Canva Connect API does not expose a /brand-kits endpoint.
    // Only fetch designs; brand kits are not available via Connect API.
    const designsRes = await fetch(
      `${CANVA_API}/designs?ownership=owned&sort_by=modified_descending&limit=20`,
      { headers },
    );

    if (!designsRes.ok) {
      // A token rejected at the API layer (revoked, not just time-expired) means
      // reconnect, not a generic outage — surface it as such.
      if (designsRes.status === 401 || designsRes.status === 403) {
        return NextResponse.json({ error: "needs_reconnect" }, { status: 401 });
      }
      return NextResponse.json({ error: "canva_api_error" }, { status: 502 });
    }

    const designsData = await designsRes.json();
    const brandKits = [];

    const designs = (designsData.items || []).map((d) => ({
      id: d.id,
      title: d.title || "Untitled Design",
      thumbnailUrl: d.thumbnail?.url || null,
      pageCount: d.page_count || 1,
      updatedAt: d.updated_at,
    }));

    return NextResponse.json({ brandKits, designs });
  } catch (err) {
    console.error("[Canva Browse] Error:", err.message);
    return NextResponse.json({ error: "unexpected", message: err.message }, { status: 500 });
  }
}
