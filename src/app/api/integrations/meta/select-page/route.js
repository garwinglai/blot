/**
 * Select Facebook page
 * POST /api/integrations/meta/select-page  { pageId }
 *
 * Pins the page used for creatives + the Instant Form lead path onto the Meta
 * integration (metadata.page_id / page_name). Mirrors select-account. Validates
 * the page against the user's advertisable pages so a stale/foreign id can't be
 * written.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { listAdvertisablePages } from "@/services/meta/pages";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { pageId } = await request.json();
    if (!pageId) {
      return NextResponse.json({ error: "Page ID is required" }, { status: 400 });
    }

    const { data: integration, error: fetchError } = await supabase
      .from("user_integrations")
      .select("id, access_token, ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .single();
    if (fetchError || !integration) {
      return NextResponse.json({ error: "Meta integration not found" }, { status: 404 });
    }

    const pages = await listAdvertisablePages(integration.access_token, integration.ad_account_id);
    const selected = pages.find((p) => p.id === pageId);
    if (!selected) {
      return NextResponse.json({ error: "Invalid page selection" }, { status: 400 });
    }

    const { error: updateError } = await supabase
      .from("user_integrations")
      .update({
        metadata: {
          ...integration.metadata,
          page_id: selected.id,
          page_name: selected.name,
        },
      })
      .eq("id", integration.id);
    if (updateError) {
      console.error("[select-page] update error:", updateError);
      return NextResponse.json({ error: "Failed to save selection" }, { status: 500 });
    }

    return NextResponse.json({ success: true, pageId: selected.id, pageName: selected.name });
  } catch (err) {
    console.error("[select-page] error:", err);
    return NextResponse.json({ error: "Failed to select page" }, { status: 500 });
  }
}
