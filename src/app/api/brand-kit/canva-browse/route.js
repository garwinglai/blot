/**
 * POST /api/brand-kit/canva-browse
 *
 * Fetches all brand kits AND recent designs from user's Canva account.
 * Used by the onboarding selection UI to let users pick what to import.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { refreshCanvaToken } from "@/services/integrations/canva";

const CANVA_API = "https://api.canva.com/rest/v1";

export async function POST() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError) return NextResponse.json({ error: authError }, { status: 401 });

  try {
    const { data: integration } = await supabase
      .from("user_integrations")
      .select("id, access_token, refresh_token, token_expires_at")
      .eq("user_id", user.id)
      .eq("platform", "canva")
      .eq("is_active", true)
      .maybeSingle();

    if (!integration?.access_token) {
      return NextResponse.json({ error: "canva_not_connected" }, { status: 400 });
    }

    let token = integration.access_token;
    if (new Date(integration.token_expires_at) < new Date()) {
      try {
        token = await refreshCanvaToken(supabase, integration);
      } catch {
        return NextResponse.json({ error: "token_expired" }, { status: 401 });
      }
    }

    const headers = { Authorization: `Bearer ${token}` };

    // The Canva Connect API does not expose a /brand-kits endpoint.
    // Only fetch designs; brand kits are not available via Connect API.
    const designsRes = await fetch(
      `${CANVA_API}/designs?ownership=owned&sort_by=modified_descending&limit=20`,
      { headers },
    );

    if (!designsRes.ok) {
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
