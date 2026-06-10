/**
 * POST /api/campaigns/[id]/report
 *
 * On-demand campaign analysis. [id] is the meta_campaign_id. Runs the lean
 * live-Meta analyzer (runOnDemandReport) and returns the verdict + report ids.
 * Backs the Report tab's "Reanalyze" button; the chat tool calls the service
 * directly. Writes into campaign_health_scores + diagnosis_results +
 * lifecycle_actions so the Report tab + chat continuity read it back.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { createAdminClient } from "@/services/database/admin";
import { runOnDemandReport } from "@/services/analysis/onDemand/runOnDemandReport";

export async function POST(_request, { params }) {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: metaCampaignId } = await params;
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  const { integration, error: metaErr } = await getMetaIntegration();
  if (metaErr || !integration) {
    return NextResponse.json({ error: metaErr || "Meta not connected" }, { status: 502 });
  }

  try {
    const adminClient = createAdminClient();
    const result = await runOnDemandReport({
      adminClient,
      userId: user.id,
      accessToken: integration.access_token,
      metaCampaignId,
    });
    // result.ok === false carries a user-facing message (e.g. no data yet) —
    // return 200 so the client renders the message instead of a generic error.
    return NextResponse.json(result);
  } catch (err) {
    console.error("[campaigns/report] failed:", err);
    return NextResponse.json({ error: err.message || "Analysis failed" }, { status: 500 });
  }
}
