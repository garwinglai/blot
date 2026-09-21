/**
 * GET /api/campaigns — List campaigns for the current user.
 * Joins campaign_health_scores for health badge data.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { refreshMetaStatuses } from "@/services/meta/campaigns/refreshStatuses";
import { syncAgentsToCampaignStatus } from "@/services/scheduler/campaignAgents";
import { recordMetaDrift } from "@/services/meta/campaigns/recordMetaDrift";

export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // ⚠️ campaigns.status is a copy that goes stale when someone edits the campaign
    // in Ads Manager, and every plan surface reads it through here, so refresh it
    // from Meta first. Bounded and fail-open: a slow or broken Meta answers with the
    // stored status rather than an error page.
    const { changes } = await refreshMetaStatuses(supabase, user.id);

    // ⚠️ THE ONLY PLACE A CHANGE MADE IN ADS MANAGER IS ACTED ON. Nothing polls Meta
    // on a timer any more, so a campaign edited outside Blot is noticed here, when the
    // owner next opens a surface that lists their campaigns.
    //
    // ⚠️ ONLY A STATUS MOVE TOUCHES THE AGENTS. A rename is recorded and nothing else:
    // renaming a campaign is not a reason to stop reporting on it.
    for (const c of changes || []) {
      if (c.status) {
        await syncAgentsToCampaignStatus(supabase, {
          userId: user.id,
          campaignEntityId: c.id,
          status: c.status.to,
          campaignName: c.name,
          metaCampaignId: c.metaCampaignId,
        });
      }
      await recordMetaDrift(supabase, { userId: user.id, change: c });
    }

    const { data: campaigns, error } = await supabase
      .from("campaigns")
      .select("id, name, status, source, meta_campaign_id, product_id, went_live_at, created_at, updated_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[campaigns/list]", error);
      return NextResponse.json({ error: "Failed to fetch campaigns" }, { status: 500 });
    }

    // Batch-fetch health scores for campaigns with a Meta campaign ID
    const metaIds = campaigns
      .map((c) => c.meta_campaign_id)
      .filter(Boolean);

    let healthMap = {};
    if (metaIds.length > 0) {
      const { data: healthRows } = await supabase
        .from("campaign_health_scores")
        .select("campaign_id, composite_health")
        .eq("user_id", user.id)
        .in("campaign_id", metaIds);

      if (healthRows) {
        for (const row of healthRows) {
          healthMap[row.campaign_id] = row.composite_health;
        }
      }
    }

    // Map each campaign entity to the conversation that built its plan, so the
    // UI can re-open that chat when a plan row is clicked. The link lives on
    // campaign_plans.campaign_entity_id → conversation_id. We also carry the
    // plan's own updated_at: content edits (budget, audience, creative, chat)
    // bump campaign_plans.updated_at, while campaigns.updated_at only moves on
    // status changes — so the plan timestamp is the one that means "last edited".
    let convMap = {};
    let planEditedMap = {};
    const { data: planRows } = await supabase
      .from("campaign_plans")
      .select("campaign_entity_id, conversation_id, updated_at")
      .eq("user_id", user.id)
      .not("campaign_entity_id", "is", null);

    if (planRows) {
      for (const row of planRows) {
        // A campaign entity maps to one plan/chat — first match wins.
        if (row.conversation_id && !convMap[row.campaign_entity_id]) {
          convMap[row.campaign_entity_id] = row.conversation_id;
        }
        // Keep the most recent plan edit for the entity.
        const prev = planEditedMap[row.campaign_entity_id];
        if (row.updated_at && (!prev || row.updated_at > prev)) {
          planEditedMap[row.campaign_entity_id] = row.updated_at;
        }
      }
    }

    const enriched = campaigns.map((c) => ({
      ...c,
      health: c.meta_campaign_id ? (healthMap[c.meta_campaign_id] || "unknown") : null,
      conversation_id: convMap[c.id] || null,
      // Falls back to the entity timestamp for rows without a linked plan.
      plan_updated_at: planEditedMap[c.id] || c.updated_at,
    }));

    return NextResponse.json({ campaigns: enriched });
  } catch (err) {
    console.error("[campaigns/list]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * DELETE /api/campaigns — delete one or many draft campaigns for the current
 * user. Body: { ids: string[] }. Runs both deletes (campaign_plans, then the
 * campaign entities) in one transactional RPC so they commit or roll back
 * together — no orphaned campaign/plan rows if a step fails mid-way. RLS +
 * auth.uid() inside the function scope the deletes to the current user.
 */
export async function DELETE(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const ids = Array.isArray(body?.ids) ? body.ids.filter(Boolean) : [];
    if (ids.length === 0) {
      return NextResponse.json({ error: "No campaign ids provided" }, { status: 400 });
    }

    const { data: deleted, error: rpcError } = await supabase.rpc("delete_draft_campaigns", {
      p_ids: ids,
    });

    if (rpcError) {
      console.error("[campaigns/delete] rpc:", rpcError);
      return NextResponse.json({ error: "Failed to delete campaigns" }, { status: 500 });
    }

    return NextResponse.json({ deleted: deleted ?? 0 });
  } catch (err) {
    console.error("[campaigns/delete]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
