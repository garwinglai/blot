/**
 * List advertisable Facebook pages
 * POST /api/integrations/meta/refresh-pages
 *
 * Returns the pages the user can run ads from, for the launch-review page
 * picker. Embedded signup writes one integration row per granted ad account, so
 * a multi-account user has several active rows — the old .maybeSingle() errored
 * on that and made the picker read "not connected." Iterate every row, pull
 * advertisable pages per ad account, merge + dedupe (mirrors refresh-pixels).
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

    const { data: integrations, error: fetchError } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null);

    if (fetchError || !integrations?.length) {
      return NextResponse.json({ error: "Meta not connected" }, { status: 400 });
    }

    // Pages advertisable on each connected ad account, in parallel. Per-account
    // failures are logged, not fatal — better partial pages than an error.
    const results = await Promise.allSettled(
      integrations.map((int) =>
        listAdvertisablePages(int.access_token, int.ad_account_id)
      )
    );

    const seen = new Set();
    const pages = [];
    for (const r of results) {
      if (r.status !== "fulfilled") {
        console.warn("[refresh-pages] per-account fetch failed:", r.reason?.message);
        continue;
      }
      for (const p of r.value) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        pages.push(p);
      }
    }

    // The pinned page lives on the integration metadata (shared across the
    // user's rows). Take the first row that carries one.
    const currentPageId =
      integrations.find((i) => i.metadata?.page_id)?.metadata?.page_id || null;

    return NextResponse.json({ pages, currentPageId });
  } catch (err) {
    console.error("[refresh-pages] error:", err);
    return NextResponse.json({ error: "Failed to load pages" }, { status: 500 });
  }
}
