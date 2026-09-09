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
  const match = notificationType.match(/^recommend_(revert|resume):(campaign|adset):(.+)$/);
  if (!match) return null;
  const [, action, entity_type, entity_id] = match;

  // Phase 4I.2: resume ApprovalCard. Loaded from campaigns.resume_reason so
  // the user sees the context they set when they paused.
  if (action === "resume") {
    if (entity_type !== "campaign") return null;
    const { data: camp } = await supabase
      .from("campaigns")
      .select("name, resume_reason, resume_at, meta_campaign_id")
      .eq("user_id", userId)
      .eq("meta_campaign_id", entity_id)
      .maybeSingle();
    if (!camp) return null;

    const reason = camp.resume_reason
      || notificationBody
      || "You scheduled a resume for today when you paused this campaign.";

    // Compute real dormancy from the latest day of spend so the warning is
    // user-specific — same check resumeEntity.js uses at tool-call time.
    // No signal → no warning (per the 4I.1 "silence over hedging" rule).
    const warnings = [];
    const { data: lastSpendRows } = await supabase
      .from("campaign_metrics_daily")
      .select("date")
      .eq("user_id", userId)
      .eq("entity_type", "campaign")
      .eq("entity_id", entity_id)
      .gt("spend_cents", 0)
      .order("date", { ascending: false })
      .limit(1);
    const lastSpend = lastSpendRows?.[0]?.date;
    if (lastSpend) {
      const daysDormant = Math.floor((Date.now() - Date.parse(lastSpend)) / 86400000);
      if (daysDormant >= 7) {
        warnings.push({
          headline: `Dormant ${daysDormant} days — Meta likely reset learning.`,
          text: `This campaign hasn't delivered in ${daysDormant} days. Meta's learning phase has likely reset — expect 3–5 days of higher CPA while it re-learns on the restart.`,
          source: "practitioner_consensus",
          sources_cited: ["Jon Loomer", "Andrew Hubbard"],
        });
      }
    }

    return {
      action: "campaign_action",
      reason,
      payload: {
        action_type: "resume",
        entity_type: "campaign",
        entity_id,
        entity_name: camp.name || "Campaign",
        reason,
        warnings,
        is_proactive: true,
      },
    };
  }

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

/**
 * Build the assistant greeting for a notification-opened chat.
 *
 * Body is the organic summary written by the notification generator (e.g.
 * "BOF campaign has been paused 7 days — Meta's learning phase likely
 * reset..."). We use it verbatim so the greeting reads like a normal Blot
 * chat message, renders through ChatMessage's ReactMarkdown pipeline like
 * any other assistant message, and doesn't carry the template-y bold
 * title banner the previous format produced.
 *
 * Some notification bodies historically prefix with "Blot recommends this
 * based on your campaign data." — strip that so the user gets the signal,
 * not the boilerplate. Leaves everything else untouched.
 */
function buildNotificationGreeting({ title, body }) {
  const cleaned = (body || "")
    .replace(/^Blot recommends (this )?based on your campaign data\.?\s*/i, "")
    .trim();
  if (cleaned) return cleaned;
  // Body missing → fall back to title as a single conversational line.
  // Notifications should always have a body; this is a safety net.
  return (title || "").trim();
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
    // Keyset pagination: `before` is the updated_at of the last row the client
    // already has. We page strictly older than it, newest-first.
    const before = searchParams.get("before");
    const limitRaw = parseInt(searchParams.get("limit") || "30", 10);
    const limit = Math.min(Math.max(Number.isFinite(limitRaw) ? limitRaw : 30, 1), 100);

    // Slim projection. `metadata` holds large, unbounded caches
    // (strategist_cache, calibrated_metrics_cache with full Meta campaign
    // arrays) the list never reads — pulling the whole blob for every row made
    // the list payload balloon with cache warmth. We select only
    // metadata->active_plan_id (the one key the library reads) and fold it back
    // under a slim `metadata` object below so consumers keep working.
    // !inner ensures only conversations with at least 1 message are returned.
    const SLIM_SELECT =
      "id, title, total_tokens, created_at, updated_at, active_plan_id:metadata->>active_plan_id, chat_messages!inner(id)";
    const FULL_SELECT =
      "id, title, total_tokens, created_at, updated_at, metadata, chat_messages!inner(id)";

    const buildQuery = (selectStr) => {
      let q = supabase
        .from("conversations")
        .select(selectStr)
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false });
      if (campaignId) {
        // Campaign-scoped conversations are few (usually one) — no pagination.
        q = q.contains("metadata", { campaign_id: campaignId });
      } else {
        q = q.limit(limit);
        if (before) q = q.lt("updated_at", before);
      }
      return q;
    };

    let { data: rows, error } = await buildQuery(SLIM_SELECT);
    let usedFullMetadata = false;
    if (error) {
      // The JSON-path projection isn't supported on this PostgREST version —
      // fall back to selecting full metadata so the list never breaks. We slim
      // it in JS below; we just lose the payload win on this path.
      console.warn("Conversations slim select failed, falling back to full metadata:", error.message);
      ({ data: rows, error } = await buildQuery(FULL_SELECT));
      usedFullMetadata = true;
    }

    if (error) {
      console.error("Failed to fetch conversations:", error);
      return NextResponse.json(
        { error: "Failed to fetch conversations" },
        { status: 500 }
      );
    }

    // Drop the embedded chat_messages existence-probe; rebuild a slim metadata
    // object so `conv.metadata?.active_plan_id` keeps working downstream. Handle
    // both the slim shape (active_plan_id column) and the fallback (full metadata).
    const cleaned = (rows || []).map(({ chat_messages, active_plan_id, metadata, ...conv }) => ({
      ...conv,
      metadata: {
        active_plan_id: usedFullMetadata ? (metadata?.active_plan_id ?? null) : (active_plan_id ?? null),
      },
    }));

    // Flag which conversations produced a search or an asset (generated_images).
    // A "search" is Facebook ad research (research_results). All live on
    // chat_messages.metadata, not the conversation row. Derived with lightweight
    // lookups scoped to THIS page's ids (so they stay bounded under pagination,
    // not whole-history scans). Failures default to no flag — never break the list.
    const ids = cleaned.map((c) => c.id);
    if (ids.length) {
      const [researchRes, assetRes] = await Promise.all([
        supabase
          .from("chat_messages")
          .select("conversation_id")
          .in("conversation_id", ids)
          .not("metadata->research_results", "is", null),
        supabase
          .from("chat_messages")
          .select("conversation_id")
          .in("conversation_id", ids)
          .not("metadata->generated_images", "is", null),
      ]);
      const researchSet = new Set(
        (researchRes.data || []).map((r) => r.conversation_id),
      );
      const assetSet = new Set((assetRes.data || []).map((r) => r.conversation_id));
      for (const conv of cleaned) {
        conv.has_research = researchSet.has(conv.id);
        conv.has_assets = assetSet.has(conv.id);
      }
    }

    // nextCursor drives the client's load-on-scroll. Null when the list is
    // exhausted (fewer rows than the page size) or campaign-scoped (single page).
    const nextCursor =
      !campaignId && cleaned.length === limit
        ? cleaned[cleaned.length - 1].updated_at
        : null;

    return NextResponse.json({ conversations: cleaned, nextCursor });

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

    let isTutorial = false;
    let campaignId = null;
    let notificationTitle = null;
    let notificationBody = null;
    let notificationType = null;
    let notificationId = null;
    let notificationMetadata = null;
    try {
      const body = await request.json();
      isTutorial = body?.tutorial === true;
      campaignId = body?.campaignId ?? null;
      notificationTitle = body?.notificationTitle ?? body?.notificationContext ?? null;
      notificationBody = body?.notificationBody ?? null;
      notificationType = body?.notificationType ?? null;
      notificationId = body?.notificationId ?? null;
      notificationMetadata = body?.notificationMetadata ?? null;
    } catch {
      // No body or invalid JSON — create normal (home) conversation
    }

    // Clean up abandoned conversations: created >1 min ago with zero
    // chat_messages. The earlier `title IS NULL` heuristic was unsafe — the
    // strategist branch never sets a title, so titled-less-but-busy convs
    // (real campaign work) were being deleted by FK cascade. We now check
    // for actual messages so only truly orphaned rows get cleared.
    (async () => {
      try {
        const cutoff = new Date(Date.now() - 60000).toISOString();
        const { data: candidates } = await supabase
          .from("conversations")
          .select("id")
          .eq("user_id", user.id)
          .lt("created_at", cutoff);
        if (!candidates?.length) return;
        const ids = candidates.map((c) => c.id);
        const { data: withMsgs } = await supabase
          .from("chat_messages")
          .select("conversation_id")
          .in("conversation_id", ids);
        const haveMsgs = new Set((withMsgs || []).map((m) => m.conversation_id));
        const orphans = ids.filter((id) => !haveMsgs.has(id));
        if (orphans.length) {
          await supabase.from("conversations").delete().in("id", orphans);
        }
      } catch (_) {}
    })();

    const insertPayload = { user_id: user.id };
    const metadata = {};
    /**
     * The welcome tutorial's thread.
     *
     * ⚠️ THE TITLE IS SET HERE, ON THE ROW, AND THAT IS WHAT PROTECTS IT. The
     * chat stream route only generates a title when `conversation.title` is
     * empty (see shouldGenerateTitle), so writing it at creation means the
     * owner's first real message cannot rename the thread to "I have $100/day
     * to spend". A PATCH after the fact would race that generation.
     *
     * ⚠️ THE FLAG IS WHAT MAKES THE THREE ACTIVATION ITEMS THIS THREAD'S AND NOT
     * EVERY THREAD'S. The chat panel mounts them only when the open
     * conversation carries it, so New chat is a clean composer.
     */
    if (isTutorial) {
      insertPayload.title = "Welcome tutorial";
      metadata.welcome_tutorial = true;
    }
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
        // The alert's structured "why" — trigger_key + observed value for a
        // severe watch trip, campaign_name for others. Lets chat ground its
        // explanation on the exact condition instead of just the headline.
        trigger_key: notificationMetadata?.trigger_key || null,
        observed: notificationMetadata?.observed ?? null,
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

      // Greeting mirrors how Blot writes normal chat messages — no bolded
      // template banner and no generic "I can help you with this" filler.
      // The notification body is already the conversational summary; the
      // attached ApprovalCard (when present) is the call-to-action. When
      // there's no card, the body ends with its own context and the user
      // can reply naturally.
      const greeting = buildNotificationGreeting({
        title: notificationTitle,
        body: notificationBody,
      });

      // seed_hidden hides this greeting from the transcript: the client auto-fires
      // Blot's full read as the opener, so the notification-body echo shouldn't
      // lead. Kept in the DB as a non-empty first message (list + title) and as a
      // fallback if the auto-fire ever doesn't run.
      const greetingMetadata = { source: "notification", seed_hidden: true };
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
