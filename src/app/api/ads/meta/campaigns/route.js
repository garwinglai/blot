/**
 * Meta Campaigns API
 * GET /api/ads/meta/campaigns - List all campaigns for user's ad account
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { getCampaigns, getAdAccountSpendingStatus } from "@/services/meta";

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

    // Parse status filter if provided
    if (statusFilter) {
      options.status = statusFilter.split(",").map((s) => s.trim().toUpperCase());
    }

    // Date range options
    if (since && until) {
      options.timeRange = { since, until };
    } else if (datePreset) {
      options.datePreset = datePreset;
    }

    // Fetch campaigns and account spending status in parallel
    const [campaigns, accountStatus] = await Promise.all([
      getCampaigns(integration.access_token, integration.ad_account_id, options),
      getAdAccountSpendingStatus(integration.access_token, integration.ad_account_id),
    ]);

    return NextResponse.json({
      campaigns,
      count: campaigns.length,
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
