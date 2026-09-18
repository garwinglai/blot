/**
 * Select Facebook page
 * POST /api/integrations/meta/select-page  { pageId }
 *
 * Pins the page used for creatives + the Instant Form lead path. A page can run
 * on any of the user's ad accounts, and push reads page_id off whichever
 * integration row it resolves, so we validate the page against every connected
 * account and write it to ALL of the user's Meta rows. The page is campaign-global
 * in the UI.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { listAdvertisablePages, fetchPageCredentials } from "@/services/meta/pages";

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

    const { data: integrations, error: fetchError } = await supabase
      .from("user_integrations")
      .select("id, access_token, ad_account_id, metadata")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null);
    if (fetchError || !integrations?.length) {
      return NextResponse.json({ error: "Meta integration not found" }, { status: 404 });
    }

    // Find the page across the user's ad accounts. First match wins. The token
    // that found it is the one that can read it, so it comes along.
    let selected = null;
    let selectedToken = null;
    for (const int of integrations) {
      try {
        const pages = await listAdvertisablePages(int.access_token, int.ad_account_id);
        const match = pages.find((p) => p.id === pageId);
        if (match) {
          selected = match;
          selectedToken = int.access_token;
          break;
        }
      } catch (err) {
        console.warn("[select-page] per-account probe failed:", int.ad_account_id, err?.message);
      }
    }
    if (!selected) {
      return NextResponse.json({ error: "Invalid page selection" }, { status: 400 });
    }

    // ⚠️ THE PAGE'S OWN CREDENTIALS COME WITH IT. `page_access_token`,
    // `instagram_id` and `instagram_username` all belong to whatever Page
    // `page_id` names. Moving the pointer on its own left them pointing at the
    // PREVIOUS Page, so lead forms were created on one Page while the ads ran
    // from another, and the Instagram row named an account these ads never use.
    //
    // A read we can't make clears them rather than keeping them: no Instagram
    // means the push makes a page-backed identity and the ads run under this
    // Page's name, which is correct. The previous Page's Instagram would run
    // them under someone else's brand.
    const creds = await fetchPageCredentials(selectedToken, selected.id);

    // Write the page onto every Meta row so whichever row push resolves carries
    // it. Fail if any update errors — a partial write would silently launch on
    // the wrong page for one account.
    const updates = await Promise.all(
      integrations.map((int) =>
        supabase
          .from("user_integrations")
          .update({
            metadata: {
              ...int.metadata,
              page_id: selected.id,
              page_name: creds?.page_name || selected.name,
              page_access_token: creds?.page_access_token || null,
              instagram_id: creds?.instagram_id || null,
              instagram_username: creds?.instagram_username || null,
            },
          })
          .eq("id", int.id)
      )
    );
    if (updates.some((u) => u.error)) {
      console.error("[select-page] update error:", updates.find((u) => u.error)?.error);
      return NextResponse.json({ error: "Failed to save selection" }, { status: 500 });
    }

    return NextResponse.json({ success: true, pageId: selected.id, pageName: selected.name });
  } catch (err) {
    console.error("[select-page] error:", err);
    return NextResponse.json({ error: "Failed to select page" }, { status: 500 });
  }
}
