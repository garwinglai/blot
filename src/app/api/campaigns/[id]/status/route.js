/**
 * POST /api/campaigns/:id/status — start or stop a campaign on Meta.
 *
 * `:id` is a Blot campaign UUID or a Meta campaign id, matching the rest of
 * /api/campaigns.
 *
 * ⚠️ KEYED ON THE CAMPAIGN, NOT THE PLAN, AND THAT IS THE WHOLE POINT. The first
 * version of this lived under /api/plans/:id and the client bailed when it had
 * no plan loaded — which is exactly the case on the campaign page, where the
 * plan is resolved through the Meta id and often isn't there. The owner pressed
 * Resume, nothing happened, and nothing said so. Every surface that shows a
 * campaign has the campaign; only some of them have its plan.
 *
 * ⚠️ RESUME ACTIVATES THE WHOLE TREE. Meta's own switch is campaign-level, and
 * an earlier cut here flipped only the campaign on that reasoning — but push
 * creates ad sets and ads PAUSED, and any of them can be left paused by a
 * failed activation, so "resume" meant an ACTIVE campaign delivering nothing.
 * It activates ads, ad sets and the campaign, the same as going live.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { setEntityStatus, activateCampaignTree } from "@/services/meta/campaigns/write";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = {
  resume: { dbStatus: "live", verb: "resume" },
  go_live: { dbStatus: "live", verb: "take live" },
  pause: { dbStatus: "paused", verb: "pause" },
};

export async function POST(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const { action } = await request.json().catch(() => ({}));
    const spec = ACTIONS[action];
    if (!spec) {
      return NextResponse.json({ error: 'action must be "resume", "pause" or "go_live"' }, { status: 400 });
    }

    const { data: campaign } = await supabase
      .from("campaigns")
      .select("id, name, status, meta_campaign_id, went_live_at")
      .eq(UUID_RE.test(id) ? "id" : "meta_campaign_id", id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!campaign) return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    if (!campaign.meta_campaign_id) {
      return NextResponse.json({ error: "This campaign isn't on Meta yet." }, { status: 400 });
    }

    const { data: integrations } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id")
      .eq("user_id", user.id).eq("platform", "meta").eq("is_active", true)
      .not("ad_account_id", "is", null);
    const token = (integrations || [])[0]?.access_token;
    if (!token) {
      return NextResponse.json({ error: "Meta account not connected. Reconnect it in Settings." }, { status: 422 });
    }

    let childFailures = [];
    try {
      if (spec.dbStatus === "live") {
        // Ads and ad sets first, then the campaign — a campaign switched on over
        // paused children delivers nothing and reads as broken.
        const tree = await activateCampaignTree(token, campaign.meta_campaign_id);
        childFailures = tree?.failures || [];
      } else {
        // Stopping is campaign-level on purpose: it halts delivery without
        // touching what each ad was set to, so resuming restores the same shape.
        await setEntityStatus(token, campaign.meta_campaign_id, "PAUSED");
      }
    } catch (e) {
      return NextResponse.json(
        { error: e?.message || `Meta rejected the ${spec.verb}. Try it in Ads Manager.` },
        { status: 502 },
      );
    }

    const patch = { status: spec.dbStatus, updated_at: new Date().toISOString() };
    if (spec.dbStatus === "live" && !campaign.went_live_at) {
      // The tiebreaker that later tells "paused" from "never ran".
      patch.went_live_at = new Date().toISOString();
    }
    await supabase.from("campaigns").update(patch).eq("id", campaign.id).eq("user_id", user.id);

    // Audit onto the plan when there is one. A campaign imported from Meta has
    // none, and that is not a reason to fail the action.
    try {
      const { data: plan } = await supabase
        .from("campaign_plans").select("id, version")
        .eq("campaign_entity_id", campaign.id).eq("user_id", user.id).maybeSingle();
      if (plan?.id) {
        await appendAuditEntry(supabase, plan.id, {
          action: spec.dbStatus === "live" ? "campaign_activated" : "campaign_paused",
          version: plan.version || 1,
          trigger: action,
          action_type: "status_change",
          by: "user",
          meta_campaign_ids: [campaign.meta_campaign_id],
        });
      }
    } catch (auditErr) {
      console.warn("[campaigns/status] audit append failed:", auditErr?.message);
    }

    return NextResponse.json({
      success: true,
      action,
      status: spec.dbStatus,
      child_failures: childFailures,
    });
  } catch (err) {
    console.error("[campaigns/status]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
