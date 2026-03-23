/**
 * Meta Single Campaign API
 * GET /api/ads/meta/campaigns/[id] - Get a single campaign by ID
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { getCampaign, getAdAccountSpendingStatus } from "@/services/meta";

export async function GET(request, { params }) {
  const { integration, supabase, error, status } = await getMetaIntegration();

  if (error) {
    return NextResponse.json({ error }, { status });
  }

  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: "Campaign ID is required" }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const datePreset = searchParams.get("datePreset");

  try {
    const campaign = await getCampaign(integration.access_token, id, {
      datePreset: datePreset || undefined,
    });

    const accountId = campaign.accountId?.startsWith("act_") ? campaign.accountId : `act_${campaign.accountId}`;
    const accountStatus = await getAdAccountSpendingStatus(integration.access_token, accountId);

    return NextResponse.json({
      campaign,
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
