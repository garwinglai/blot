/**
 * GET /api/campaigns/[id]/history — Phase 4E trust surface.
 *
 * Returns a merged timeline of campaign events for rendering in the campaign
 * detail panel. Combines:
 *   - decision_log rows (user/cron-initiated actions: pause, resume, scale, revert, duplicate, dismissals)
 *   - campaign_plans.audit_log entries (plan edits, version bumps, launches)
 *
 * The id param here is the Meta campaign ID — what the CampaignDetailContent
 * panel passes today. We scope all queries to user_id so another user's IDs
 * return an empty result.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET(request, { params }) {
  const { id: metaCampaignId } = await params;

  const { user, supabase, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  // 1. Locate the Blot campaigns row by Meta ID + user_id (ownership gate)
  const { data: campaignRow } = await supabase
    .from("campaigns")
    .select("id, name, status, meta_campaign_id")
    .eq("meta_campaign_id", metaCampaignId)
    .eq("user_id", user.id)
    .maybeSingle();

  if (!campaignRow) {
    // No Blot-managed campaign for this Meta ID. Return empty timeline.
    return NextResponse.json({ entries: [], campaign: null });
  }

  // 2. decision_log — actions taken on this campaign or its ad sets/ads
  const { data: decisions } = await supabase
    .from("decision_log")
    .select("id, action_type, entity_type, entity_id, params, result, error, executed_at, created_at")
    .eq("user_id", user.id)
    .eq("campaign_id", metaCampaignId)
    .order("created_at", { ascending: false })
    .limit(100);

  // 3. plan audit_log — changes to the linked plan(s)
  const { data: plans } = await supabase
    .from("campaign_plans")
    .select("id, audit_log, status, plan_data, created_at")
    .eq("user_id", user.id)
    .eq("campaign_entity_id", campaignRow.id);

  const auditEntries = [];
  for (const plan of plans || []) {
    const log = Array.isArray(plan.audit_log) ? plan.audit_log : [];
    for (const entry of log) {
      auditEntries.push({
        id: `plan_${plan.id}_${entry.timestamp || entry.version || Math.random()}`,
        kind: "plan_audit",
        plan_id: plan.id,
        ...entry,
      });
    }
  }

  // 4. Merge + sort by timestamp DESC
  const decisionEntries = (decisions || []).map((d) => ({
    id: `dl_${d.id}`,
    kind: "decision_log",
    action_type: d.action_type,
    entity_type: d.entity_type,
    entity_id: d.entity_id,
    params: d.params,
    result: d.result,
    error: d.error,
    timestamp: d.executed_at || d.created_at,
  }));

  const all = [...decisionEntries, ...auditEntries];
  all.sort((a, b) => {
    const ta = Date.parse(a.timestamp || 0);
    const tb = Date.parse(b.timestamp || 0);
    return tb - ta;
  });

  return NextResponse.json({
    entries: all.slice(0, 100),
    campaign: { id: campaignRow.id, name: campaignRow.name, status: campaignRow.status },
  });
}
