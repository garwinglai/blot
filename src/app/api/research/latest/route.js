/**
 * GET /api/research/latest?conversationId=ID
 *
 * Returns the most recent competitor-ad research run in a conversation, so
 * reopening the Research panel on a previous chat restores what was found there.
 * Source of truth is the durable chat message metadata (research_results), not
 * client state — this works across sessions and devices.
 *
 * Returns { research: { search_term, country, ads, fetched_at } | null }.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const conversationId = request.nextUrl.searchParams.get("conversationId");
    if (!conversationId) return NextResponse.json({ research: null });

    // Verify the conversation belongs to the user before reading its messages.
    const { data: conv, error: convErr } = await supabase
      .from("conversations")
      .select("id, user_id")
      .eq("id", conversationId)
      .single();
    if (convErr || !conv || conv.user_id !== user.id) {
      return NextResponse.json({ research: null });
    }

    // Pull the few most recent messages that carry research, then take the
    // latest one that actually has ads (an empty search still stamps metadata).
    const { data, error } = await supabase
      .from("chat_messages")
      .select("metadata, created_at")
      .eq("conversation_id", conversationId)
      .not("metadata->research_results", "is", null)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) {
      console.error("[research/latest] DB error:", error);
      return NextResponse.json({ research: null });
    }

    const research = (data || [])
      .map((row) => row.metadata?.research_results)
      .find((r) => Array.isArray(r?.ads) && r.ads.length > 0) || null;

    return NextResponse.json({ research });
  } catch (err) {
    console.error("[research/latest] error:", err);
    return NextResponse.json({ research: null });
  }
}
