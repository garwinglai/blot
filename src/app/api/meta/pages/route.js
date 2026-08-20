/**
 * Advertisable Facebook Pages for the connected account.
 * GET /api/meta/pages — options for the campaign Identity picker (which Page +
 * linked Instagram the ads post as). Read-only. Returns the account's connected
 * Page as the default so the picker can mark it "Current".
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { listAdvertisablePages } from "@/services/meta/pages";

export async function GET() {
  try {
    const { integration, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const pages = await listAdvertisablePages(
      integration.access_token,
      integration.ad_account_id || integration.metadata?.ad_account_id || null,
    );
    return NextResponse.json({
      pages,
      connectedPageId: integration.metadata?.page_id || null,
      connectedPageName: integration.metadata?.page_name || null,
    });
  } catch (err) {
    console.error("[meta/pages] error:", err);
    return NextResponse.json({ error: "Failed to list Pages" }, { status: 500 });
  }
}
