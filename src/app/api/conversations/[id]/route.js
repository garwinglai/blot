/**
 * Single Conversation API Route
 * GET /api/conversations/[id] - Get conversation with messages
 * PATCH /api/conversations/[id] - Update conversation (title)
 * DELETE /api/conversations/[id] - Delete conversation
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { deleteChatGeneratedImages } from "@/services/assets/persistGeneratedImage";

// Heavy server-only blobs that live on conversations.metadata but the chat
// client never reads (it only reads active_plan_id + business_profile). These
// caches hold full Meta campaign arrays and strategist context and can be
// hundreds of KB — stripping them from the GET response is the single biggest
// payload win when opening a previous chat. The DB row is untouched; this only
// slims the wire payload.
const HEAVY_CONVERSATION_META_KEYS = [
  "strategist_cache",
  "funnel_estimate_cache",
  "calibrated_metrics_cache",
];

function slimConversationMetadata(metadata) {
  if (!metadata || typeof metadata !== "object") return metadata;
  let touched = false;
  const slim = { ...metadata };
  for (const key of HEAVY_CONVERSATION_META_KEYS) {
    if (key in slim) {
      delete slim[key];
      touched = true;
    }
  }
  return touched ? slim : metadata;
}

/**
 * A message's metadata.plan_data is a full campaign-plan blob (50–200 KB) that
 * a planning conversation repeats on every revision. The client never renders
 * it: the live plan card hydrates from usePlan(planId) via /api/plans/[id], and
 * the message copy only serves as a truthy flag for the "Plan updated" /
 * "Revising plan…" labels (hasPlanDocument) and the latestPlanMessageId scan.
 *
 * So we keep the full blob ONLY on the most recent plan message (the one a
 * pending plan-edit might still read via plan_snapshot fallback) and replace
 * every older copy with a tiny truthy marker. hasPlanDocument and the
 * latest-plan scan both stay correct because the marker is still truthy.
 */
function slimPlanData(messages) {
  let latestPlanIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.metadata?.plan_id && m?.metadata?.plan_data) {
      latestPlanIdx = i;
      break;
    }
  }
  if (latestPlanIdx === -1) return messages;

  return messages.map((m, i) => {
    if (i === latestPlanIdx) return m;
    if (!m?.metadata?.plan_id || !m?.metadata?.plan_data) return m;
    return {
      ...m,
      metadata: { ...m.metadata, plan_data: { _slimmed: true } },
    };
  });
}

export async function GET(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    const { id } = await params;

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // `before` is a keyset cursor (created_at of the oldest message the client
    // already holds). When present we page strictly-older messages for the
    // "load earlier" scroll. `limit` caps the initial window so opening a long
    // conversation renders the recent tail instantly instead of the whole
    // history. Tunable via env without a deploy; null/0 disables windowing.
    const { searchParams } = new URL(request.url);
    const before = searchParams.get("before");
    const envWindow = parseInt(process.env.CHAT_MESSAGE_PAGE_SIZE || "60", 10);
    const pageSize = Number.isFinite(envWindow) && envWindow > 0 ? envWindow : 0;
    const limitRaw = parseInt(searchParams.get("limit") || "", 10);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : pageSize;

    // Get conversation
    const { data: conversation, error: convError } = await supabase
      .from("conversations")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (convError || !conversation) {
      return NextResponse.json(
        { error: "Conversation not found" },
        { status: 404 }
      );
    }

    // Fetch the newest `limit+1` messages (descending), so we can tell whether
    // older messages remain, then flip to ascending for render. `limit+1` is
    // the standard has-more probe. When windowing is disabled (limit=0) we fall
    // back to loading the full ascending history.
    let query = supabase
      .from("chat_messages")
      .select("*")
      .eq("conversation_id", id);

    if (limit > 0) {
      query = query.order("created_at", { ascending: false }).limit(limit + 1);
      if (before) query = query.lt("created_at", before);
    } else {
      query = query.order("created_at", { ascending: true });
    }

    let { data: rows, error: msgError } = await query;
    if (msgError) {
      console.error("Failed to fetch messages:", msgError);
      rows = [];
    }

    let hasMoreOlder = false;
    let messages;
    if (limit > 0) {
      const desc = rows || [];
      hasMoreOlder = desc.length > limit;
      // Drop the probe row, then reverse to chronological order for render.
      messages = desc.slice(0, limit).reverse();
    } else {
      messages = rows || [];
    }

    messages = slimPlanData(messages);
    const oldestCursor = messages.length > 0 ? messages[0].created_at : null;

    return NextResponse.json({
      conversation: { ...conversation, metadata: slimConversationMetadata(conversation.metadata) },
      messages,
      hasMoreOlder,
      oldestCursor,
    });

  } catch (error) {
    console.error("Conversation GET Error:", error);
    return NextResponse.json(
      { error: "Failed to fetch conversation" },
      { status: 500 }
    );
  }
}

export async function PATCH(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    const { id } = await params;

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { title, metadata: incomingMeta, buildMethod } = body;
    // Which side of the build-method card the owner picked without sending a turn: "You build
    // the campaign" opens the builder and nothing else. Merged into build_method here, not sent
    // as metadata, so the asked_at the card wrote is never replaced by a client's copy of it.
    const pickedBuildMethod = buildMethod === "manual" || buildMethod === "blot" ? buildMethod : null;

    const updates = { updated_at: new Date().toISOString() };
    if (title !== undefined) updates.title = title;

    if (incomingMeta || pickedBuildMethod) {
      const { data: existing } = await supabase
        .from("conversations")
        .select("metadata")
        .eq("id", id)
        .eq("user_id", user.id)
        .single();

      const existingMeta = existing?.metadata || {};
      updates.metadata = {
        ...existingMeta,
        ...(incomingMeta || {}),
        ...(pickedBuildMethod && {
          build_method: { ...(existingMeta.build_method || {}), choice: pickedBuildMethod },
        }),
      };
    }

    const { data: conversation, error } = await supabase
      .from("conversations")
      .update(updates)
      .eq("id", id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) {
      console.error("Failed to update conversation:", error);
      return NextResponse.json(
        { error: "Failed to update conversation" },
        { status: 500 }
      );
    }

    return NextResponse.json({ conversation });

  } catch (error) {
    console.error("Conversation PATCH Error:", error);
    return NextResponse.json(
      { error: "Failed to update conversation" },
      { status: 500 }
    );
  }
}

export async function DELETE(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    const { id } = await params;

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Delete draft plans tied to this conversation (they're conversation artifacts)
    await supabase
      .from("campaign_plans")
      .delete()
      .eq("conversation_id", id)
      .eq("user_id", user.id)
      .eq("status", "draft");

    // Remove chat-scoped generated images from storage. Best-effort and
    // prefix-scoped — saved library assets live elsewhere and are untouched.
    await deleteChatGeneratedImages({ supabase, userId: user.id, conversationId: id });

    const { error } = await supabase
      .from("conversations")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      console.error("Failed to delete conversation:", error);
      return NextResponse.json(
        { error: "Failed to delete conversation" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error("Conversation DELETE Error:", error);
    return NextResponse.json(
      { error: "Failed to delete conversation" },
      { status: 500 }
    );
  }
}
