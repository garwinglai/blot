/**
 * Meta budget schedules ("high demand periods") for one campaign or ad set.
 * GET /api/ads/meta/budget-schedules?entityId=<campaign or ad set id>
 *
 * ⚠️ READ ONLY, AND THAT IS META'S SHAPE RATHER THAN A GAP. The edge supports create and
 * read; update and delete are not offered on it. Creating goes through
 * /api/campaign-actions/execute like every other live write, so the ownership check, the
 * decision_log row and the revalidation all stay in one place.
 *
 * ⚠️ IT IS THE ONLY WAY TO SEE WHAT IS BOOKED. Nothing mirrors these into plan_data for an
 * imported campaign, or for periods someone set in Ads Manager, so a page that showed only
 * the local list would tell an owner "none scheduled" over a campaign about to triple its
 * spend on Friday.
 */

import { NextResponse } from "next/server";
import { getMetaIntegration, handleMetaError } from "@/lib/utils/getMetaIntegration";
import { getBudgetSchedules } from "@/services/meta/budgetSchedules";
import { isSyntheticCampaignId, syntheticEnabled } from "@/services/analysis/onDemand/__fixtures__/syntheticCampaign";

export async function GET(request) {
  const { integration, supabase, error, status } = await getMetaIntegration();
  if (error) return NextResponse.json({ error }, { status });

  const { searchParams } = new URL(request.url);
  const entityId = searchParams.get("entityId");
  if (!entityId) {
    return NextResponse.json({ error: "entityId is required" }, { status: 400 });
  }
  // The dev/test campaign is not a real Meta object; calling the edge on it 500s.
  if (isSyntheticCampaignId(entityId) && syntheticEnabled()) {
    return NextResponse.json({ schedules: [] });
  }

  try {
    const schedules = await getBudgetSchedules(integration.access_token, entityId);
    return NextResponse.json({ schedules });
  } catch (err) {
    const { error: errMsg, status: errStatus } = await handleMetaError(err, {
      supabase, integrationId: integration?.id, metadata: integration?.metadata,
    });
    return NextResponse.json({ error: errMsg }, { status: errStatus });
  }
}
