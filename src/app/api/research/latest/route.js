/**
 * Competitor-ad research persistence, keyed to a conversation's chat messages
 * (the durable source — survives reload, sessions, and devices).
 *
 * GET  /api/research/latest?conversationId=ID
 *   → { research: { search_term, country, ads, cursor, fetched_at } | null }
 *
 * PUT  /api/research/latest  { conversationId, ads, cursors, media_type }
 *   Persists the panel's current set (e.g. after "Load more") onto the most
 *   recent research message so it reloads in full. Empty ads = cleared.
 *
 *   `cursors` is a map of media type → page cursor, because a cursor is only
 *   valid for the media type it was issued under. Rows written before this
 *   existed carry a bare `cursor`; the panel still reads those.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

// Confirm the user owns the conversation before writing to its messages. Reads
// lean on RLS instead (see GET) — this costs a round trip, and only the write
// path is worth spending it on.
async function ownsConversation(supabase, conversationId, userId) {
  const { data, error } = await supabase
    .from("conversations")
    .select("id, user_id")
    .eq("id", conversationId)
    .single();
  return !error && data && data.user_id === userId;
}

export async function GET(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const conversationId = request.nextUrl.searchParams.get("conversationId");
    if (!conversationId) return NextResponse.json({ research: null });

    // No ownership pre-flight here. This route is what the panel blocks on when
    // it opens, and an extra sequential round trip to Supabase is latency the
    // user watches. The read below already can't cross accounts: chat_messages'
    // SELECT policy scopes rows to conversations owned by auth.uid(), and this
    // client carries the user's session — a foreign id returns nothing. (The PUT
    // still checks explicitly, so a write gets a real 403 rather than silence.)
    //
    // Select only the research key. Message metadata also carries plan, creative
    // and tool payloads, so `select(metadata)` shipped tens of KB per row to read
    // one field out of ten rows.
    const { data, error } = await supabase
      .from("chat_messages")
      .select("research:metadata->research_results")
      .eq("conversation_id", conversationId)
      .not("metadata->research_results", "is", null)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) {
      console.error("[research/latest] DB error:", error);
      return NextResponse.json({ research: null });
    }

    // Take the latest one that actually has ads (an empty search still stamps
    // metadata, and clearing the panel writes an empty set).
    const research = (data || [])
      .map((row) => row.research)
      .find((r) => Array.isArray(r?.ads) && r.ads.length > 0) || null;

    return NextResponse.json({ research });
  } catch (err) {
    console.error("[research/latest] error:", err);
    return NextResponse.json({ research: null });
  }
}

export async function PUT(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { conversationId, ads, cursors, media_type: mediaType, page_id: pageId } = body || {};
    if (!conversationId) {
      return NextResponse.json({ error: "conversationId required" }, { status: 400 });
    }
    if (!(await ownsConversation(supabase, conversationId, user.id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!Array.isArray(ads)) {
      return NextResponse.json({ error: "ads[] required" }, { status: 400 });
    }

    // Update the most recent message that carries research (by key presence, so
    // a previously-cleared message is still the one we extend, not an older one).
    const { data: rows, error: findErr } = await supabase
      .from("chat_messages")
      .select("id, metadata")
      .eq("conversation_id", conversationId)
      .not("metadata->research_results", "is", null)
      .order("created_at", { ascending: false })
      .limit(1);
    if (findErr) {
      console.error("[research/latest PUT] find error:", findErr);
      return NextResponse.json({ error: "Persist failed" }, { status: 500 });
    }
    const row = rows?.[0];
    // No research message yet (e.g. the originating message is still being
    // written). Not fatal — the panel keeps its session copy; persistence
    // catches up on the next find-more once the message exists.
    if (!row) return NextResponse.json({ ok: false, reason: "no_research_message" });

    const nextMetadata = {
      ...(row.metadata || {}),
      research_results: {
        ...(row.metadata?.research_results || {}),
        ads,
        cursors: cursors && typeof cursors === "object" ? cursors : {},
        ...(mediaType && { media_type: mediaType }),
        // ⚠️ WRITTEN EVEN WHEN NULL, unlike media_type above. Null is the answer
        // for a keyword search, and spreading it away would leave a stale page id
        // from an earlier advertiser wall on the row — so the next restore would
        // page a keyword set through some brand's library.
        page_id: pageId ?? null,
      },
    };
    const { error: updateErr } = await supabase
      .from("chat_messages")
      .update({ metadata: nextMetadata })
      .eq("id", row.id);
    if (updateErr) {
      console.error("[research/latest PUT] update error:", updateErr);
      return NextResponse.json({ error: "Persist failed" }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[research/latest PUT] error:", err);
    return NextResponse.json({ error: "Persist failed" }, { status: 500 });
  }
}
