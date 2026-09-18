/**
 * Advertisable Facebook Pages for the connected account.
 * GET /api/meta/pages[?pageId=] — options for the campaign Identity picker
 * (which Page + linked Instagram the ads post as). Read-only. Returns the
 * account's connected Page as the default so the picker can mark it "Current",
 * plus the Instagram account that Page's ads run from, so the settings pages can
 * name it instead of saying "whichever account is linked".
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { listAdvertisablePages, fetchPageInstagram } from "@/services/meta/pages";

export async function GET(request) {
  try {
    const { integration, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const pages = await listAdvertisablePages(
      integration.access_token,
      integration.ad_account_id || integration.metadata?.ad_account_id || null,
    );

    // The Instagram account is resolved for the Page the ads will POST AS — the
    // plan's pinned Page when it has one, else the account's connected Page.
    // Resolving it for every Page in the list would be one Graph call per Page
    // to fill a field only one of them is used for.
    const pageId = new URL(request.url).searchParams.get("pageId")
      || integration.metadata?.page_id
      || null;
    const instagram = await fetchPageInstagram(integration.access_token, pageId);

    return NextResponse.json({
      pages,
      connectedPageId: integration.metadata?.page_id || null,
      connectedPageName: integration.metadata?.page_name || null,
      instagram,
    });
  } catch (err) {
    console.error("[meta/pages] error:", err);
    return NextResponse.json({ error: "Failed to list Pages" }, { status: 500 });
  }
}
