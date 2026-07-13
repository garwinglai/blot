/**
 * List advertisable Facebook pages
 * POST /api/integrations/meta/refresh-pages
 *
 * Returns the pages the user can run ads from (promotable on the selected ad
 * account, else all managed pages) for the launch-review page picker.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { listAdvertisablePages } from "@/services/meta/pages";

export async function POST() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: integration } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .maybeSingle();

    if (!integration?.access_token) {
      return NextResponse.json({ error: "Meta not connected" }, { status: 400 });
    }

    const pages = await listAdvertisablePages(integration.access_token, integration.ad_account_id);
    return NextResponse.json({ pages, currentPageId: integration.metadata?.page_id || null });
  } catch (err) {
    console.error("[refresh-pages] error:", err);
    return NextResponse.json({ error: "Failed to load pages" }, { status: 500 });
  }
}
