/**
 * POST /api/plans/:id/push — Push approved plan + images to Meta as draft campaign.
 * Reuses campaign structure building logic.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildCampaignStructure } from "@/lib/ads/draft/buildCampaignStructure";
import { buildBrandKit } from "@/lib/brand";
import { appendAuditEntry, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";

const OBJECTIVE_MAP = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: plan, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    if (plan.status !== "ready") {
      return NextResponse.json(
        { error: `Plan must be in "ready" status to push. Current: "${plan.status}"` },
        { status: 400 }
      );
    }

    const pd = plan.plan_data;
    const metaObjective = OBJECTIVE_MAP[pd.objective] || "OUTCOME_LEADS";
    const dailyBudgetCents = pd.budget_cents || 5000;

    // Build campaign structure from plan
    const brandKit = await buildBrandKit(supabase, user.id);
    const { ad_sets } = buildCampaignStructure({
      budgetCents: dailyBudgetCents,
      objective: metaObjective,
      businessProfile: {},
    });

    // Create campaign draft record
    const { data: draft, error: draftErr } = await supabase
      .from("campaign_drafts")
      .insert({
        user_id: user.id,
        conversation_id: plan.conversation_id,
        status: "review",
        objective: metaObjective,
        campaign_name: pd.campaign_name || "Campaign from Plan",
        budget_total_cents: dailyBudgetCents,
        ad_sets: pd.ad_sets?.length > 0 ? pd.ad_sets.map((as) => ({
          name: as.name,
          budget_cents: Math.floor(dailyBudgetCents * (as.budget_split_pct || 100) / 100),
          targeting: {},
          optimization_event: metaObjective,
        })) : ad_sets,
        ads: [],
        metadata: {
          source: "campaign_plan",
          plan_id: plan.id,
          budget_type: pd.budget_period || "daily",
          budget_display: pd.budget_display || `$${(dailyBudgetCents / 100).toFixed(0)}/day`,
          images: pd.images || [],
        },
      })
      .select("id")
      .single();

    if (draftErr) {
      console.error("[plans/push] Draft creation failed:", draftErr);
      return NextResponse.json({ error: "Failed to create campaign draft" }, { status: 500 });
    }

    // Update plan status
    await supabase
      .from("campaign_plans")
      .update({ status: "pushed", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", user.id);

    // Baseline audit entry — the true starting line for all future optimization tracking.
    // Written at push (not draft creation or approval) so the snapshot reflects
    // every edit the user made before going live.
    await appendAuditEntry(supabase, id, {
      action: "plan_launched",
      version: plan.version || 1,
      trigger: "push_to_meta",
      action_type: "status_change",
      by: "user",
      snapshot: buildStrategicSnapshot(pd),
    });

    return NextResponse.json({
      success: true,
      plan_id: plan.id,
      draft_id: draft.id,
    });
  } catch (err) {
    console.error("[plans/push]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
