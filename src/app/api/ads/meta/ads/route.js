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
import { getAds, getAdsByCampaign, getAdsByAccount } from "@/services/meta";

export async function GET(request) {
  const { integration, supabase, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { searchParams } = new URL(request.url);
  const adsetId = searchParams.get("adsetId");
  const campaignId = searchParams.get("campaignId");
  const statusFilter = searchParams.get("status");
  const datePreset = searchParams.get("datePreset");
  const includeInsights = searchParams.get("includeInsights") !== "false";

  try {
    const options = { includeInsights };
    
    if (datePreset) {
      options.datePreset = datePreset;
    }

    if (statusFilter) {
      options.status = statusFilter.split(",").map((s) => s.trim().toUpperCase());
    }

    let ads;

    if (adsetId) {
      // Get ads for a specific ad set
      ads = await getAds(integration.access_token, adsetId, options);
    } else if (campaignId) {
      // Get all ads for a campaign
      ads = await getAdsByCampaign(integration.access_token, campaignId, options);
    } else {
      // Get all ads for the ad account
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
    });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
