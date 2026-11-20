/**
 * Meta Ads API
 * GET /api/ads/meta/ads - List ads
 *
 * Query params:
 * - adsetId: Filter by ad set ID
 * - campaignId: Filter by campaign ID
 * - status: Filter by status (e.g., "ACTIVE,PAUSED")
 * - includeInsights: Include performance insights (default: true)
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { readDateOptions } from "@/lib/utils/metaDateRange";
import { getAds, getAdsByCampaign, getAdsByAccount } from "@/services/meta";
import { isSyntheticCampaignId, syntheticEnabled } from "@/services/analysis/onDemand/__fixtures__/syntheticCampaign";

export async function GET(request) {
  const { integration, supabase, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { searchParams } = new URL(request.url);
  const adsetId = searchParams.get("adsetId");
  const campaignId = searchParams.get("campaignId");
  const statusFilter = searchParams.get("status");
  const includeInsights = searchParams.get("includeInsights") !== "false";

  // Synthetic dev/test campaign isn't a real Meta object — serve an empty list instead of calling
  // Meta (which 500s on the fake id), so its detail page (and the analysis tab) renders. The
  // synthetic's ad data lives in the analyzer fixture, not here; the Ads tab just shows empty.
  if (campaignId && isSyntheticCampaignId(campaignId) && syntheticEnabled()) {
    return NextResponse.json({ ads: [], count: 0, adsetId: adsetId || null, campaignId });
  }

  try {
    const options = { includeInsights, ...readDateOptions(searchParams) };

    if (statusFilter) {
      options.status = statusFilter.split(",").map((s) => s.trim().toUpperCase());
    }

    let ads;

    if (adsetId) {
      ads = await getAds(integration.access_token, adsetId, options);
    } else if (campaignId) {
      ads = await getAdsByCampaign(integration.access_token, campaignId, options);
    } else {
      ads = await getAdsByAccount(
        integration.access_token,
        integration.ad_account_id,
        options
      );
    }

    return NextResponse.json({
      ads,
      count: ads.length,
      adsetId: adsetId || null,
      campaignId: campaignId || null,
      // When Meta was asked. The page shows the oldest of its levels as "Updated".
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
