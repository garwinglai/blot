/**
 * GET /api/campaigns/[id]/chats
 *
 * Every chat about a campaign, newest first, with the thread that built its plan
 * pinned to the front. Accepts either identifier a surface has on hand: the Blot
 * campaign UUID or the Meta campaign id.
 *
 * A campaign accumulates chats from two independent places, and neither knows
 * about the other:
 *   - campaign_plans.conversation_id — the thread the plan was built in. Written
 *     once at insert and never rebound, so it means "who built this", not "what's
 *     current".
 *   - conversations.metadata.campaign_id — threads pinned to the campaign, one
 *     per notification the user opened.
 *
 * The pin is stored under whichever id the opener happened to hold, so both id
 * spaces have to be queried or half the threads go missing.
 *
 * Chats with nothing the user would see are dropped: a notification thread whose
 * only message is the hidden seed turn renders blank, so offering it is a dead end.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
    }

    // Resolve to the campaign entity so we hold BOTH ids — the pin key could be
    // either one, and the plan link is keyed on the entity.
    const { data: campaign } = await supabase
      .from("campaigns")
      .select("id, meta_campaign_id")
      .eq("user_id", user.id)
      .eq(UUID_RE.test(id) ? "id" : "meta_campaign_id", id)
      .maybeSingle();

    if (!campaign) {
      return NextResponse.json({ chats: [] });
    }

    const campaignKeys = [campaign.id, campaign.meta_campaign_id].filter(Boolean).map(String);

    // One `contains` per key rather than a json-path `in` — same filter the
    // conversations list uses, so it can't drift on a PostgREST quirk.
    const [{ data: planRows }, ...pinnedResults] = await Promise.all([
      supabase
        .from("campaign_plans")
        .select("conversation_id, created_at")
        .eq("user_id", user.id)
        .eq("campaign_entity_id", campaign.id)
        .not("conversation_id", "is", null)
        // Oldest plan row first, so the earliest build thread is the builder when
        // an entity ever carries more than one plan.
        .order("created_at", { ascending: true }),
      ...campaignKeys.map((key) =>
        supabase
          .from("conversations")
          .select("id")
          .eq("user_id", user.id)
          .contains("metadata", { campaign_id: key }),
      ),
    ]);

    const builderId = planRows?.[0]?.conversation_id || null;
    const ids = [...new Set([
      ...(builderId ? [builderId] : []),
      ...pinnedResults.flatMap((r) => (r.data || []).map((row) => row.id)),
    ])];
    if (ids.length === 0) {
      return NextResponse.json({ chats: [] });
    }

    const { data: convs, error: convError } = await supabase
      .from("conversations")
      .select("id, title, updated_at, created_at")
      .eq("user_id", user.id)
      .in("id", ids);

    if (convError) {
      console.error("[campaigns/chats] conversations:", convError);
      return NextResponse.json({ error: "Failed to load chats" }, { status: 500 });
    }

    // Visible message counts. The seed turn a notification chat auto-fires is
    // hidden in the transcript, so it can't count toward "has something to read".
    const { data: msgRows } = await supabase
      .from("chat_messages")
      .select("conversation_id, metadata")
      .in("conversation_id", ids);

    const visibleCounts = {};
    for (const m of msgRows || []) {
      if (m.metadata?.seed_hidden) continue;
      visibleCounts[m.conversation_id] = (visibleCounts[m.conversation_id] || 0) + 1;
    }

    const chats = (convs || [])
      .map((c) => ({
        id: c.id,
        title: c.title || "Untitled chat",
        updated_at: c.updated_at || c.created_at,
        message_count: visibleCounts[c.id] || 0,
        is_builder: c.id === builderId,
      }))
      .filter((c) => c.message_count > 0)
      .sort((a, b) => {
        if (a.is_builder !== b.is_builder) return a.is_builder ? -1 : 1;
        return (b.updated_at || "").localeCompare(a.updated_at || "");
      });

    return NextResponse.json({ chats });
  } catch (err) {
    console.error("[campaigns/chats] route error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
