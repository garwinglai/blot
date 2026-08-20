/**
 * Advertisable Facebook Pages for the connected account.
 * GET /api/meta/pages — options for the campaign Identity picker (which Page +
 * linked Instagram the ads post as). Read-only. Returns the account's connected
 * Page as the default so the picker can mark it "Current".
 */

import { NextResponse } from "next/server";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { listAdvertisablePages } from "@/services/meta/pages";
import { pagesCanRunWhatsApp } from "@/services/meta/whatsappPlacement";

export async function GET() {
  try {
    const { integration, error, status } = await getMetaIntegration();
    if (error) return NextResponse.json({ error }, { status });

    const pages = await listAdvertisablePages(
      integration.access_token,
      integration.ad_account_id || integration.metadata?.ad_account_id || null,
    );
    // Which of these Pages can serve WhatsApp placements. The plan brief needs
    // it to say what the push will ACTUALLY send: automatic placements include
    // WhatsApp Status, and a Page with no number gets it stripped, so a brief
    // that says "Advantage+" while Meta says "manual" is the plan disagreeing
    // with the ad account. See services/meta/whatsappPlacement.js.
    const connectedPageId = integration.metadata?.page_id || null;
    const whatsappByPageId = await pagesCanRunWhatsApp(
      integration.access_token,
      [...pages.map((p) => p.id), connectedPageId].filter(Boolean),
    );
    return NextResponse.json({
      pages,
      connectedPageId,
      connectedPageName: integration.metadata?.page_name || null,
      whatsappByPageId,
    });
  } catch (err) {
    console.error("[meta/pages] error:", err);
    return NextResponse.json({ error: "Failed to list Pages" }, { status: 500 });
  }
}
