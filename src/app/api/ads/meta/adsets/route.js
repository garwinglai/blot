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
import { getAdSets, getAdSetsByAccount } from "@/services/meta";

export async function GET(request) {
  const { integration, supabase, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { searchParams } = new URL(request.url);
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

    let adsets;

    if (campaignId) {
      // Get ad sets for a specific campaign
      adsets = await getAdSets(integration.access_token, campaignId, options);
    } else {
      // Get all ad sets for the ad account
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
    });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
