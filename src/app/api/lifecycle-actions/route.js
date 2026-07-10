/**
 * Lifecycle Actions API Route
 * PATCH /api/lifecycle-actions — approve or dismiss a lifecycle action
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { runLifecycleAction } from "@/services/campaign/runLifecycleAction";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";
import { snapshotEntityMetrics } from "@/services/analysis/snapshotEntityMetrics";

const VALID_STATUSES = new Set(["approved", "dismissed"]);

export async function PATCH(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { actionId, status } = await request.json();
    if (!actionId || !VALID_STATUSES.has(status)) {
      return NextResponse.json({ error: "Invalid actionId or status" }, { status: 400 });
    }

    if (status === "dismissed") {
      // Stamp WHEN the owner passed on this move (inside signal_data — no schema change) so the
      // next analysis can read it back and avoid re-pitching a move the owner already declined.
      const { data: existing } = await supabase
        .from("lifecycle_actions").select("signal_data")
        .eq("id", actionId).eq("user_id", user.id).maybeSingle();
      const { error } = await supabase
        .from("lifecycle_actions").update({
          status: "dismissed",
          signal_data: { ...(existing?.signal_data || {}), dismissed_at: new Date().toISOString() },
        })
        .eq("id", actionId).eq("user_id", user.id);
      if (error) return NextResponse.json({ error: "Failed to dismiss action" }, { status: 500 });
      return NextResponse.json({ success: true, status: "dismissed" });
    }

    // Atomic guard: claim the action
    const { data: claimed, error: claimErr } = await supabase.rpc("claim_lifecycle_action", {
      p_action_id: actionId,
      p_user_id: user.id,
    });

    // Fallback if RPC doesn't exist: manual update with status check
    if (claimErr) {
      const { data: rows } = await supabase
        .from("lifecycle_actions")
        .update({ status: "executing" })
        .eq("id", actionId).eq("user_id", user.id).eq("status", "pending")
        .select();
      if (!rows?.length) {
        return NextResponse.json({ error: "Action already executed or not found" }, { status: 409 });
      }
    } else if (claimed === false || claimed === 0) {
      return NextResponse.json({ error: "Action already executed or not found" }, { status: 409 });
    }

    // Snapshot pre-action metrics
    const { data: action } = await supabase
      .from("lifecycle_actions").select("*")
      .eq("id", actionId).eq("user_id", user.id).single();

    if (!action) {
      return NextResponse.json({ error: "Action not found" }, { status: 404 });
    }

    // Snapshot the acted entity's OWN metrics (adset / ad / campaign grain), so a
    // later "did this move work?" comparison is against what we actually changed.
    // Falls back to the campaign id for older campaign-level rows without entity_id.
    const preMetrics = await snapshotEntityMetrics(
      supabase,
      user.id,
      action.entity_type || "campaign",
      action.entity_id || action.campaign_id
    );

    // Execute on Meta
    try {
      const { integration, error: metaErr } = await getMetaIntegration();
      if (metaErr || !integration) {
        await supabase.from("lifecycle_actions").update({ status: "pending" }).eq("id", actionId);
        return NextResponse.json({ error: metaErr || "Meta not connected" }, { status: 502 });
      }

      const result = await runLifecycleAction(action, integration.access_token);

      // Update action as executed
      await supabase.from("lifecycle_actions").update({
        status: "executed",
        executed_at: new Date().toISOString(),
        signal_data: { ...action.signal_data, meta_response: result.meta_response },
      }).eq("id", actionId);

      // Write pre-action snapshot to decision_log
      await supabase.from("decision_log").insert({
        user_id: user.id,
        campaign_id: action.campaign_id,
        action_id: actionId,
        action_type: action.action_type,
        pre_metrics: preMetrics || {},
        created_at: new Date().toISOString(),
      });

      // Append audit entry to the linked plan
      const { data: linkedPlan } = await supabase
        .from("campaign_plans")
        .select("id")
        .eq("user_id", user.id)
        .eq("campaign_id", action.campaign_id)
        .maybeSingle();

      if (linkedPlan) {
        // Fetch latest delivery status from cron data
        const { data: latestMetric } = await supabase
          .from("campaign_metrics_daily")
          .select("delivery_status")
          .eq("user_id", user.id)
          .eq("campaign_id", action.campaign_id)
          .eq("entity_type", "campaign")
          .order("date", { ascending: false })
          .limit(1)
          .maybeSingle();

        await appendAuditEntry(supabase, linkedPlan.id, {
          action: action.action_type,
          reason: action.reasoning,
          trigger: "lifecycle",
          action_type: "hitl_approved",
          meta_delivery_status: latestMetric?.delivery_status || null,
          by: "blot",
        });
      }

      return NextResponse.json({ success: true, status: "executed", result });
    } catch (execErr) {
      console.error("[lifecycle-actions] Execution failed:", execErr);
      // Reset to pending so user can retry
      await supabase.from("lifecycle_actions").update({ status: "pending" }).eq("id", actionId);
      return NextResponse.json({ error: execErr.message || "Action execution failed" }, { status: 502 });
    }
  } catch (err) {
    console.error("[lifecycle-actions] PATCH error:", err);
    return NextResponse.json({ error: "Failed to process action" }, { status: 500 });
  }
}
