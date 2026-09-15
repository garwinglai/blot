/**
 * Refresh Meta Pixels
 * POST /api/integrations/meta/refresh-pixels  { planId?, adAccountId? }
 *
 * Lists the pixels on ONE ad account: the one named, else the plan's account, else
 * the owner's default. Used by the default-pixel modal after connecting Meta and by
 * the Launch Review pixel picker. See resolvePixelAccountRow for why pixels from
 * several accounts are never merged into one list.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getPixelsForAdAccount, computePixelStatus } from "@/services/meta/pixel";
import { resolvePixelAccountRow } from "@/services/meta/pixelSelection";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { planId = null, adAccountId = null } = await request.json().catch(() => ({}));
    const integration = await resolvePixelAccountRow({ supabase, userId: user.id, planId, adAccountId });
    if (!integration?.access_token) {
      return NextResponse.json({ error: "Meta integration not found" }, { status: 404 });
    }

    const account = {
      adAccountId: integration.ad_account_id,
      adAccountName: integration.metadata?.ad_account_name || null,
      currentPixelId: integration.metadata?.pixel_id || null,
    };

    // Dev-only override: lets us exercise the empty-state UI (modal falls
    // through to the Events Manager link) without an empty Meta ad account.
    // No-op in production builds.
    if (
      process.env.NODE_ENV !== "production"
      && integration.metadata?.__test_force_empty_pixel_list === true
    ) {
      return NextResponse.json({ pixels: [], ...account });
    }

    const pixels = await getPixelsForAdAccount(integration.access_token, integration.ad_account_id);
    return NextResponse.json({
      pixels: pixels.map((p) => ({ ...p, status: computePixelStatus(p.last_fired_time) })),
      ...account,
    });
  } catch (err) {
    console.error("[Refresh Pixels] Unexpected error:", err);
    return NextResponse.json({ error: "Failed to fetch pixels" }, { status: 500 });
  }
}
