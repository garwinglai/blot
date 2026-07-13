/**
 * POST /api/plans/:id/go-live — Turn a launched (paused) plan live on Meta.
 *
 * Push creates the campaign + ad sets + ads all PAUSED so the user can verify
 * in Ads Manager first. This flips that whole tree to ACTIVE so it starts
 * delivering. Only valid once the plan has been pushed.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { activateCampaignTree } from "@/services/meta/campaigns/write";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import { getPlanAdAccountId } from "@/lib/ads/plan/planAccessors";

export async function POST(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: plan, error: planErr } = await supabase
      .from("campaign_plans")
      .select("id, user_id, status, version, plan_data, campaign_entity_ids")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (planErr || !plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }
    if (plan.status !== "pushed") {
      return NextResponse.json(
        { error: "This plan hasn't been launched to Meta yet." },
        { status: 400 },
      );
    }

    // ── Meta credentials ──
    // Honor the account pinned to this plan (a multi-account user has one row
    // per account) so go-live acts on the SAME account push launched on.
    const { data: integrationRows } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null);
    const pinnedAccountId = getPlanAdAccountId(plan.plan_data);
    const integration =
      (integrationRows || []).find((r) => r.ad_account_id === pinnedAccountId) ||
      (integrationRows || [])[0] ||
      null;

    if (!integration?.access_token) {
      return NextResponse.json(
        { error: "Meta account not connected. Reconnect it in Settings." },
        { status: 422 },
      );
    }

    // ── Resolve the Meta campaign ids ──
    // Prefer the pushed campaign rows (campaign_entity_ids); fall back to the
    // ids stored on plan_data.campaigns for older plans.
    const entityIds = Array.isArray(plan.campaign_entity_ids)
      ? plan.campaign_entity_ids
          .map((e) => (typeof e === "string" ? e : e?.id))
          .filter(Boolean)
      : [];

    let rows = [];
    if (entityIds.length) {
      const { data } = await supabase
        .from("campaigns")
        .select("id, meta_campaign_id")
        .in("id", entityIds)
        .eq("user_id", user.id);
      rows = data || [];
    }

    let metaCampaignIds = rows.map((r) => r.meta_campaign_id).filter(Boolean);
    if (!metaCampaignIds.length) {
      metaCampaignIds = (plan.plan_data?.campaigns || [])
        .map((c) => c.meta_campaign_id)
        .filter(Boolean);
    }
    if (!metaCampaignIds.length) {
      return NextResponse.json(
        { error: "No Meta campaigns found to take live. Check the campaign in Ads Manager." },
        { status: 422 },
      );
    }

    // ── Activate each campaign tree on Meta ──
    const activated = [];
    const failed = [];
    for (const metaId of metaCampaignIds) {
      try {
        const tree = await activateCampaignTree(integration.access_token, metaId);
        activated.push({ metaCampaignId: metaId, ...tree });
      } catch (e) {
        failed.push({ metaCampaignId: metaId, error: e?.message || String(e) });
      }
    }

    if (!activated.length) {
      return NextResponse.json(
        { error: failed[0]?.error || "Meta rejected the activation. Try turning it on in Ads Manager." },
        { status: 502 },
      );
    }

    // ── Mark local campaign rows live ──
    // went_live_at is the tiebreaker that later lets a pause read as "paused"
    // (was live) rather than "in Meta drafts" (never live).
    // Only flip the campaigns Meta actually activated. A campaign in failed[]
    // stayed paused on Meta, so marking it live would lie to every downstream
    // read (dashboard, analyzer sees "live" + $0 spend). When nothing failed we
    // keep the simple all-entities path; we only narrow (map activated meta ids
    // back to entity rows) when there's a partial failure to exclude.
    let entityIdsToActivate = entityIds;
    if (failed.length && rows.length) {
      const activatedMetaIds = new Set(activated.map((a) => a.metaCampaignId));
      entityIdsToActivate = rows
        .filter((r) => activatedMetaIds.has(r.meta_campaign_id))
        .map((r) => r.id);
    }
    if (entityIdsToActivate.length) {
      await supabase
        .from("campaigns")
        .update({ status: "live", went_live_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .in("id", entityIdsToActivate)
        .eq("user_id", user.id);
    }

    // Child (ad / ad-set) activation failures: activateCampaignTree flips the
    // campaign ACTIVE even when some ads couldn't activate, so the campaign is
    // live but not everything is delivering. Surface it rather than report a
    // clean success — the user needs to know some ads stayed paused.
    const childFailures = activated.flatMap((a) =>
      (a.failures || []).map((f) => ({ metaCampaignId: a.metaCampaignId, ...f }))
    );
    if (childFailures.length) {
      console.warn(`[plans/go-live] ${childFailures.length} child activation failure(s) for plan ${id}`);
    }

    // Non-fatal audit trail.
    try {
      await appendAuditEntry(supabase, id, {
        action: "campaign_activated",
        version: plan.version || 1,
        trigger: "go_live",
        action_type: "status_change",
        by: "user",
        meta_campaign_ids: activated.map((a) => a.metaCampaignId),
      });
    } catch (auditErr) {
      console.warn("[plans/go-live] audit append failed:", auditErr?.message);
    }

    return NextResponse.json({ success: true, activated, failed, child_failures: childFailures });
  } catch (err) {
    console.error("[plans/go-live]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
