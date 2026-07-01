/**
 * Meta Campaigns API
 * GET /api/ads/meta/campaigns - List all campaigns for user's ad account
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { getCampaigns, getDeletedCampaigns, getAdAccountSpendingStatus } from "@/services/meta";
import { syntheticEnabled, syntheticMetaCampaign } from "@/services/analysis/onDemand/__fixtures__/syntheticCampaign";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const adAccountId = searchParams.get("adAccountId"); // Optional specific account
  const statusFilter = searchParams.get("status"); // e.g., "ACTIVE,PAUSED"
  const datePreset = searchParams.get("datePreset"); // e.g., "last_30d", "maximum"
  const since = searchParams.get("since"); // Custom start date YYYY-MM-DD
  const until = searchParams.get("until"); // Custom end date YYYY-MM-DD

  const { integration, supabase, error, status } = await getMetaIntegration(adAccountId);

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  try {
    const options = {};

    // Parse status filter if provided. DELETED is special: the management edge
    // (getCampaigns) rejects it, so we strip it out here and fetch those rows
    // from the Insights endpoint instead (getDeletedCampaigns).
    let wantsDeleted = false;
    if (statusFilter) {
      const statuses = statusFilter.split(",").map((s) => s.trim().toUpperCase());
      wantsDeleted = statuses.includes("DELETED");
      const live = statuses.filter((s) => s !== "DELETED");
      if (live.length > 0) options.status = live;
    }

    // Date range options
    if (since && until) {
      options.timeRange = { since, until };
    } else if (datePreset) {
      options.datePreset = datePreset;
    }

    // Fetch campaigns, deleted campaigns, and account spending status in parallel.
    // getDeletedCampaigns degrades to [] on any error, so it never blocks the list.
    const [campaigns, deletedCampaigns, accountStatus] = await Promise.all([
      getCampaigns(integration.access_token, integration.ad_account_id, options),
      wantsDeleted
        ? getDeletedCampaigns(integration.access_token, integration.ad_account_id, options)
        : Promise.resolve([]),
      getAdAccountSpendingStatus(integration.access_token, integration.ad_account_id),
    ]);

    // Surface the synthetic dev/test campaign at the top of the list (flag-gated) so it
    // is clickable in the Campaigns panel without a real Meta campaign.
    const allCampaigns = syntheticEnabled()
      ? [syntheticMetaCampaign(), ...campaigns, ...deletedCampaigns]
      : [...campaigns, ...deletedCampaigns];

    return NextResponse.json({
      campaigns: allCampaigns,
      count: allCampaigns.length,
      adAccountId: integration.ad_account_id,
      adAccountName: integration.metadata?.ad_account_name || accountStatus.name,
      datePreset: datePreset || (since && until ? `${since} to ${until}` : "maximum"),
      accountStatus: {
        canDeliver: accountStatus.canDeliver,
        deliveryIssue: accountStatus.deliveryIssue,
        isSpendLimitReached: accountStatus.isSpendLimitReached,
        spendCap: accountStatus.spendCap,
        amountSpent: accountStatus.amountSpent,
        accountStatus: accountStatus.accountStatus,
      },
    });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
