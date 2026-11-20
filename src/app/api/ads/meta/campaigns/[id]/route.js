/**
 * Meta Single Campaign API
 * GET /api/ads/meta/campaigns/[id] - Get a single campaign by ID
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, getAdCurrency, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { readDateOptions } from "@/lib/utils/metaDateRange";
import { getCampaign, getAdAccountSpendingStatus } from "@/services/meta";
import { isSyntheticCampaignId, syntheticEnabled, syntheticMetaCampaign } from "@/services/analysis/onDemand/__fixtures__/syntheticCampaign";

export async function GET(request, { params }) {
  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: "Campaign ID is required" }, { status: 400 });
  }

  // Synthetic dev/test campaign — serve the fixture so its detail page opens without a
  // live Meta call. Gated by the sentinel id + ENABLE_SYNTHETIC_CAMPAIGNS=1.
  if (isSyntheticCampaignId(id) && syntheticEnabled()) {
    return NextResponse.json({
      campaign: syntheticMetaCampaign(),
      accountStatus: { canDeliver: true, deliveryIssue: null, isSpendLimitReached: false, spendCap: null, amountSpent: 0, accountStatus: 1 },
    });
  }

  const { integration, supabase, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { searchParams } = new URL(request.url);

  try {
    const campaign = await getCampaign(integration.access_token, id, readDateOptions(searchParams));

    const accountId = campaign.accountId?.startsWith("act_") ? campaign.accountId : `act_${campaign.accountId}`;
    const accountStatus = await getAdAccountSpendingStatus(integration.access_token, accountId);

    return NextResponse.json({
      campaign,
      // When Meta was asked. The page shows the oldest of its levels as "Updated".
      fetchedAt: new Date().toISOString(),
      accountStatus: {
        canDeliver: accountStatus.canDeliver,
        deliveryIssue: accountStatus.deliveryIssue,
        isSpendLimitReached: accountStatus.isSpendLimitReached,
        spendCap: accountStatus.spendCap,
        amountSpent: accountStatus.amountSpent,
        accountStatus: accountStatus.accountStatus,
        // The unit every number on this page is in. Meta reports it per account;
        // without it the detail page rendered a EUR account's spend with a "$".
        currency: accountStatus.currency || getAdCurrency(integration),
      },
    });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, { supabase, integrationId: integration?.id, metadata: integration?.metadata });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
