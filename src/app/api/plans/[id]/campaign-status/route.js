/**
 * POST /api/plans/:id/campaign-status — pause or resume a plan's live campaign.
 *
 * ⚠️ THIS IS NOT GO-LIVE, AND THE DIFFERENCE IS THE CHILDREN. Push creates the
 * whole tree PAUSED, so the FIRST start has to activate ad sets and ads too
 * (`/go-live`, activateCampaignTree). Once a campaign has run, its ad sets and
 * ads carry states the owner chose — an ad they paused on purpose, say — and
 * resuming by reactivating everything would quietly undo that. So pause and
 * resume touch the CAMPAIGN only, which is exactly what Meta's own on/off
 * switch does, and the children keep whatever they were set to.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { setEntityStatus } from "@/services/meta/campaigns/write";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import { getPlanAdAccountId } from "@/lib/ads/plan/planAccessors";

const ACTIONS = {
  resume: { metaStatus: "ACTIVE", dbStatus: "live" },
  pause: { metaStatus: "PAUSED", dbStatus: "paused" },
};

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { action } = await request.json().catch(() => ({}));
    const spec = ACTIONS[action];
    if (!spec) {
      return NextResponse.json({ error: 'action must be "pause" or "resume"' }, { status: 400 });
    }

    const { id } = await params;
    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("id, user_id, status, version, plan_data, campaign_entity_ids")
      .eq("id", id).eq("user_id", user.id).single();
    if (!plan) return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    if (plan.status !== "pushed") {
      return NextResponse.json({ error: "This plan isn't on Meta yet." }, { status: 400 });
    }

    // Same account resolution as push and go-live: honor the account pinned to
    // this plan so a multi-account user acts on the one it launched on.
    const { data: integrationRows } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id")
      .eq("user_id", user.id).eq("platform", "meta").eq("is_active", true)
      .not("ad_account_id", "is", null);
    const pinned = getPlanAdAccountId(plan.plan_data);
    const integration =
      (integrationRows || []).find((r) => r.ad_account_id === pinned) || (integrationRows || [])[0] || null;
    if (!integration?.access_token) {
      return NextResponse.json({ error: "Meta account not connected. Reconnect it in Settings." }, { status: 422 });
    }

    const entityIds = Array.isArray(plan.campaign_entity_ids)
      ? plan.campaign_entity_ids.map((e) => (typeof e === "string" ? e : e?.id)).filter(Boolean)
      : [];
    const { data: rows } = entityIds.length
      ? await supabase.from("campaigns").select("id, meta_campaign_id, went_live_at")
          .in("id", entityIds).eq("user_id", user.id)
      : { data: [] };
    const live = (rows || []).filter((r) => r.meta_campaign_id);
    if (!live.length) {
      return NextResponse.json({ error: "No Meta campaign found for this plan." }, { status: 422 });
    }

    const changed = [];
    const failed = [];
    for (const row of live) {
      try {
        await setEntityStatus(integration.access_token, row.meta_campaign_id, spec.metaStatus);
        changed.push(row);
      } catch (e) {
        failed.push({ metaCampaignId: row.meta_campaign_id, error: e?.message || String(e) });
      }
    }
    if (!changed.length) {
      return NextResponse.json(
        { error: failed[0]?.error || `Meta rejected the ${action}. Try it in Ads Manager.` },
        { status: 502 },
      );
    }

    // ⚠️ Only the rows Meta actually changed. A campaign in failed[] is still in
    // its old state on Meta, and writing the new one here would make every
    // downstream read (list, plan header, analyzer) disagree with the ad account.
    for (const row of changed) {
      const patch = { status: spec.dbStatus, updated_at: new Date().toISOString() };
      // A resume on a campaign that somehow never carried went_live_at stamps it
      // now — it is the tiebreaker that later tells "paused" from "never ran".
      if (spec.dbStatus === "live" && !row.went_live_at) patch.went_live_at = new Date().toISOString();
      await supabase.from("campaigns").update(patch).eq("id", row.id).eq("user_id", user.id);
    }

    try {
      await appendAuditEntry(supabase, id, {
        action: action === "pause" ? "campaign_paused" : "campaign_resumed",
        version: plan.version || 1,
        trigger: action,
        action_type: "status_change",
        by: "user",
        meta_campaign_ids: changed.map((r) => r.meta_campaign_id),
      });
    } catch (auditErr) {
      console.warn("[plans/campaign-status] audit append failed:", auditErr?.message);
    }

    return NextResponse.json({ success: true, action, changed: changed.length, failed });
  } catch (err) {
    console.error("[plans/campaign-status]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
