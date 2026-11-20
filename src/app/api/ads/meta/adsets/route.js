/**
 * Meta Ad Sets API
 * GET /api/ads/meta/adsets - List ad sets
 *
 * Query params:
 * - campaignId: Filter by campaign ID (required unless getting all)
 * - status: Filter by status (e.g., "ACTIVE,PAUSED")
 * - includeInsights: Include performance insights (default: true)
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { readDateOptions } from "@/lib/utils/metaDateRange";
import { getAdSets, getAdSetsByAccount } from "@/services/meta";
import { isSyntheticCampaignId, syntheticEnabled } from "@/services/analysis/onDemand/__fixtures__/syntheticCampaign";

export async function GET(request) {
  const { integration, supabase, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { searchParams } = new URL(request.url);
  const campaignId = searchParams.get("campaignId");
  const statusFilter = searchParams.get("status");
  const includeInsights = searchParams.get("includeInsights") !== "false";

  // Synthetic dev/test campaign isn't a real Meta object — serve an empty list instead of calling
  // Meta (which 500s on the fake id), so its detail page (and the analysis tab) renders.
  if (campaignId && isSyntheticCampaignId(campaignId) && syntheticEnabled()) {
    return NextResponse.json({ adsets: [], count: 0, campaignId });
  }

  try {
    const options = { includeInsights, ...readDateOptions(searchParams) };

    if (statusFilter) {
      options.status = statusFilter.split(",").map((s) => s.trim().toUpperCase());
    }

    let adsets;

    if (campaignId) {
      adsets = await getAdSets(integration.access_token, campaignId, options);
    } else {
      adsets = await getAdSetsByAccount(
        integration.access_token,
        integration.ad_account_id,
        options
      );
    }

    return NextResponse.json({
      adsets,
      count: adsets.length,
      campaignId: campaignId || null,
      // When Meta was asked. The page shows the oldest of its levels as "Updated".
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
