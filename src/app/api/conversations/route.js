/**
 * Conversations API Route
 * GET /api/conversations - List user's conversations (optional ?campaignId= to filter)
 * POST /api/conversations - Create new conversation (optional body: { campaignId } for campaign scope)
 * DELETE /api/conversations - Delete all user's conversations
 */

import { NextResponse } from "next/server";
import crypto from "crypto";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getRevertRules } from "@/playbooks/scalingDecisionPlaybook";

/**
 * For recommend_<action>:<entity_type>:<entity_id> notification types, build
 * the exact pending_action payload the CampaignActionApprovalCard expects,
 * by reading the plan + scaling_history + recent metrics from the DB.
 * Returns null for non-proactive notification types or when data is missing.
 */
async function tryBuildProactivePendingAction({ supabase, userId, notificationType, notificationBody }) {
  if (!notificationType || typeof notificationType !== "string") return null;
  const match = notificationType.match(/^recommend_(revert):(campaign|adset):(.+)$/);
  if (!match) return null;
  const [, action, entity_type, entity_id] = match;

  if (action !== "revert") return null;

  // Find the plan carrying the scaling_history for this entity
  const { data: plans } = await supabase
    .from("campaign_plans")
    .select("id, plan_data, campaign_entity_id")
    .eq("user_id", userId)
    .eq("status", "pushed");

  let planRow = null;
  let entry = null;
  let entryIndex = null;
  for (const p of plans || []) {
    const sh = Array.isArray(p.plan_data?.scaling_history) ? p.plan_data.scaling_history : [];
    for (let i = sh.length - 1; i >= 0; i--) {
      const e = sh[i];
      if (e && e.entity_id === entity_id && !e.reverted_at) {
        planRow = p;
        entry = e;
        entryIndex = i;
        break;
      }
    }
    if (entry) break;
  }
  if (!entry) return null;

  // Compute current CPA from post-grace metrics
  const revertRules = getRevertRules();
  const scaledAtMs = Date.parse(entry.scaled_at);
  const graceEnd = new Date(scaledAtMs + revertRules.budgetAccelerationGracePeriod * 3600 * 1000)
    .toISOString().split("T")[0];
  const today = new Date().toISOString().split("T")[0];
  const { data: rows } = await supabase
    .from("campaign_metrics_daily")
    .select("spend_cents, conversions")
    .eq("user_id", userId)
    .eq("entity_type", entity_type)
    .eq("entity_id", entity_id)
    .gte("date", graceEnd)
    .lte("date", today);

  let current_cpa_cents = null;
  if (rows && rows.length > 0) {
    const totals = rows.reduce((a, r) => ({
      spend: a.spend + (r.spend_cents || 0),
      conv: a.conv + (r.conversions || 0),
    }), { spend: 0, conv: 0 });
    if (totals.conv > 0) current_cpa_cents = Math.round(totals.spend / totals.conv);
  }

  const rise_pct = (entry.baseline_cpa_cents && current_cpa_cents)
    ? Math.round(((current_cpa_cents - entry.baseline_cpa_cents) / entry.baseline_cpa_cents) * 100)
    : null;

  // Entity name: plan's campaign_name is the cleanest label
  const entity_name = planRow?.plan_data?.campaign_name || "Campaign";

  return {
    action: "campaign_action",
    reason: notificationBody || "CPA rose materially after a recent scale. Blot recommends reverting to the pre-scale budget.",
    payload: {
      action_type: "revert",
      entity_type,
      entity_id,
      entity_name,
      scaling_history_index: entryIndex,
      baseline_cpa_cents: entry.baseline_cpa_cents,
      current_cpa_cents,
      rise_pct,
      previous_budget_cents: entry.previous_budget_cents,
      new_budget_cents: entry.previous_budget_cents,
      current_budget_cents: entry.new_budget_cents,
      monitor_hours: revertRules.monitorHours,
      rise_threshold_pct: revertRules.cpaRiseThresholdPct,
      plan_id: planRow?.id,
      is_proactive: true,
      reason: notificationBody || "CPA rose materially post-scale.",
      warnings: [{
        text: "This threshold is practitioner consensus (Marpipe, Admetrics). Not Meta-documented. You can override if you want to give the higher budget more time.",
        source: "practitioner_consensus",
        sources_cited: ["Marpipe", "Admetrics"],
      }],
    },
  };
}

export async function GET(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const campaignId = searchParams.get("campaignId");

    // !inner join ensures only conversations with at least 1 message are returned
    let query = supabase
      .from("conversations")
      .select("id, title, total_tokens, metadata, created_at, updated_at, chat_messages!inner(id)")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });

    if (campaignId) {
      query = query.contains("metadata", { campaign_id: campaignId });
    }

    const { data: conversations, error } = await query;

    if (error) {
      console.error("Failed to fetch conversations:", error);
      return NextResponse.json(
        { error: "Failed to fetch conversations" },
        { status: 500 }
      );
    }

    // Strip nested chat_messages from response
    const cleaned = conversations?.map(({ chat_messages, ...conv }) => conv) || [];
    return NextResponse.json({ conversations: cleaned });

  } catch (error) {
    console.error("Conversations GET Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch conversations" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Delete draft plans for this user (they're conversation artifacts)
    await supabase
      .from("campaign_plans")
      .delete()
      .eq("user_id", user.id)
      .eq("status", "draft");

    const { error } = await supabase
      .from("conversations")
      .delete()
      .eq("user_id", user.id);

    if (error) {
      console.error("Failed to delete all conversations:", error);
      return NextResponse.json(
        { error: "Failed to delete conversations" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Conversations DELETE Error:", error);
    return NextResponse.json(
      { error: "Failed to delete conversations" },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    let campaignId = null;
    let notificationTitle = null;
    let notificationBody = null;
    let notificationType = null;
    let notificationId = null;
    try {
      const body = await request.json();
      campaignId = body?.campaignId ?? null;
      notificationTitle = body?.notificationTitle ?? body?.notificationContext ?? null;
      notificationBody = body?.notificationBody ?? null;
      notificationType = body?.notificationType ?? null;
      notificationId = body?.notificationId ?? null;
    } catch {
      // No body or invalid JSON — create normal (home) conversation
    }

    // Clean up abandoned conversations (no title = never had a message processed, older than 1 min)
    const cutoff = new Date(Date.now() - 60000).toISOString();
    supabase
      .from("conversations")
      .delete()
      .eq("user_id", user.id)
      .is("title", null)
      .lt("created_at", cutoff)
      .then(() => {});

    const insertPayload = { user_id: user.id };
    const metadata = {};
    if (campaignId && typeof campaignId === "string") {
      metadata.type = "campaign";
      metadata.campaign_id = campaignId;
    }
    if (notificationTitle) {
      metadata.notification_context = {
        type: notificationType || "unknown",
        title: notificationTitle,
        body: notificationBody || "",
        notification_id: notificationId || null,
      };
    }
    if (Object.keys(metadata).length > 0) {
      insertPayload.metadata = metadata;
    }

    const { data: conversation, error } = await supabase
      .from("conversations")
      .insert(insertPayload)
      .select()
      .single();

    if (error) {
      console.error("Failed to create conversation:", error);
      return NextResponse.json(
        { error: "Failed to create conversation" },
        { status: 500 }
      );
    }

    // Insert initial assistant message when created from a notification
    if (notificationTitle && conversation) {
      // Phase 4E: when the notification is a proactive-tool-backed type
      // (recommend_revert:*, recommend_scale:*, etc.), pre-render the
      // ApprovalCard directly by attaching a pending_action to the greeting
      // message metadata. The ChatMessage component routes on pending_action
      // and surfaces CampaignActionApprovalCard — so the user lands on a
      // card instead of a "what would you like to do?" dead-end.
      const proactivePayload = await tryBuildProactivePendingAction({
        supabase, userId: user.id, notificationType, notificationBody,
      });

      const greeting = notificationBody
        ? `**${notificationTitle}**\n\n${notificationBody}${proactivePayload ? "" : "\n\nI can help you with this. What would you like to do?"}`
        : `**${notificationTitle}**${proactivePayload ? "" : "\n\nI can help you with this. What would you like to do?"}`;

      const greetingMetadata = { source: "notification" };
      if (proactivePayload) {
        greetingMetadata.pending_action = {
          id: crypto.randomUUID(),
          ...proactivePayload,
        };
      }

      await supabase.from("chat_messages").insert({
        conversation_id: conversation.id,
        role: "assistant",
        content: greeting,
        metadata: greetingMetadata,
      });

      await supabase
        .from("conversations")
        .update({ title: notificationTitle })
        .eq("id", conversation.id);
    }

    return NextResponse.json({ conversation });

  } catch (error) {
    console.error("Conversations POST Error:", error);
    return NextResponse.json(
      { error: "Failed to create conversation" },
      { status: 500 }
    );
  }
}
