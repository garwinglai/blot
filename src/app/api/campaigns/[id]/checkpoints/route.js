/**
 * GET /api/campaigns/[id]/checkpoints
 *
 * v5 Phase F — returns the live plan_checkpoints timeline for a campaign:
 * past checkpoints (immutable), future scheduled checkpoints (anchored
 * to lifecycle_actions), and superseded entries (preserved for audit).
 *
 * Used by V5Timeline (replaces the hardcoded CHECKPOINTS array in
 * Timeline.jsx for v5 plans). Master §14.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";

export async function GET(_request, { params }) {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: metaCampaignId } = await params;
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  const adminClient = createAdminClient();

  const { data: checkpoints, error } = await adminClient
    .from("plan_checkpoints")
    .select("id, checkpoint_day, checkpoint_type, checkpoint_date, status, projected_metrics, actual_metrics, assessment, anchored_to_action_id, supersedes, projected_state")
    .eq("user_id", user.id).eq("campaign_id", metaCampaignId)
    .order("checkpoint_date", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ checkpoints: checkpoints || [], fetched_at: new Date().toISOString() });
}
