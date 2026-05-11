/**
 * Manual re-poll of a customer audience's match status from Meta.
 *
 * Surface: review card's "Check audience" button. When the user picked an
 * audience that was still matching at gather→plan transition, the plan
 * generates cold-only with this button on the review card. Clicking the
 * button hits this endpoint, which re-polls Meta and returns the fresh
 * state. The frontend updates inline; the next strategist chat turn (if
 * the audience flipped to "ready") surfaces the plan-upgrade preview.
 *
 * Body: { conversation_id, list_id }
 * Returns: { ok, state, match_count, status, refreshed }
 *
 * Errors:
 *   401 — not authed
 *   400 — missing list_id or conversation_id
 *   404 — list not found / no Meta integration
 *   500 — unexpected
 *
 * Side effects: writes meta_match_count + updated_at on the customer_lists
 * row if Meta returned a new count. Busts the audience cache section so the
 * next strategist context load picks up the fresh data.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { refreshAudienceMatchStatus } from "@/services/meta/audiences/refreshMatchStatus";

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const body = await request.json();
    const { conversation_id, list_id } = body;
    if (!list_id) return NextResponse.json({ error: "list_id required" }, { status: 400 });

    const result = await refreshAudienceMatchStatus({
      supabase,
      userId: user.id,
      listId: list_id,
    });

    if (result.state === "missing") {
      return NextResponse.json({ error: "list not found or no Meta integration" }, { status: 404 });
    }

    // Bust the conversation's audiences cache so the next strategist turn
    // sees the fresh match_count immediately rather than waiting on the
    // 24h TTL. Same pattern as intake-submit's bustCache helper.
    if (conversation_id) {
      try {
        const { data: conv } = await supabase
          .from("conversations")
          .select("metadata")
          .eq("id", conversation_id)
          .eq("user_id", user.id)
          .maybeSingle();
        const meta = conv?.metadata || {};
        const cache = meta.strategist_cache || {};
        if (cache.audiences) {
          const nextCache = { ...cache };
          delete nextCache.audiences;
          await supabase
            .from("conversations")
            .update({ metadata: { ...meta, strategist_cache: nextCache } })
            .eq("id", conversation_id)
            .eq("user_id", user.id);
        }
      } catch (cacheErr) {
        // Non-fatal — the next turn will just pay the full audience load.
        console.warn("[audience-check] cache bust failed:", cacheErr.message);
      }
    }

    return NextResponse.json({
      ok: true,
      state: result.state,
      match_count: result.match_count,
      status: result.status,
      refreshed: result.refreshed,
    });
  } catch (err) {
    console.error("[strategist/audience-check] failed:", err);
    return NextResponse.json({ error: err.message || "check_failed" }, { status: 500 });
  }
}
