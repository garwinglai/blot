/**
 * POST /api/campaigns/:id/status — start or stop a campaign on Meta.
 *
 * `:id` is a Blot campaign UUID or a Meta campaign id, matching the rest of
 * /api/campaigns.
 *
 * ⚠️ Keyed on the campaign, not the plan. Every surface that shows a campaign has
 * the campaign, but the campaign page often has no plan loaded.
 *
 * ⚠️ ONLY THE FIRST START ACTIVATES THE WHOLE TREE. Push creates ad sets and ads
 * PAUSED, so going live for the first time switches on ads, ad sets and the campaign.
 * After that, pause and resume are campaign-level only (pre-launch audit 2026-10-11):
 * resume used to switch on every paused ad, including ones the owner turned off or
 * killed with an approved card, and spent on ads nobody approved.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { setEntityStatus, activateCampaignTree } from "@/services/meta/campaigns/write";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import { syncAgentsToCampaignStatus } from "@/services/scheduler/campaignAgents";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";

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

    // The same account on every request (getMetaIntegration orders them), never whichever row came first.
    const { integration } = await getMetaIntegration();
    const token = integration?.access_token;
    if (!token) {
      return NextResponse.json({ error: "Meta account not connected. Reconnect it in Settings." }, { status: 422 });
    }

    let childFailures = [];
    try {
      if (spec.dbStatus === "live" && !campaign.went_live_at) {
        // The first start: ads and ad sets first, then the campaign, since push made them all PAUSED.
        const tree = await activateCampaignTree(token, campaign.meta_campaign_id);
        childFailures = tree?.failures || [];
      } else {
        // Stopping and resuming are campaign-level on purpose: each ad keeps what the owner set it to.
        await setEntityStatus(token, campaign.meta_campaign_id, spec.dbStatus === "live" ? "ACTIVE" : "PAUSED");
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

    // Agents watching this campaign follow it. Stopping a campaign without this leaves
    // its agent promising a report it will never send; starting it again brings back
    // only the agents Blot itself stopped.
    await syncAgentsToCampaignStatus(supabase, {
      userId: user.id,
      campaignEntityId: campaign.id,
      status: spec.dbStatus,
      campaignName: campaign.name,
      metaCampaignId: campaign.meta_campaign_id,
    });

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
