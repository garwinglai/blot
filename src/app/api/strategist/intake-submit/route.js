/**
 * Strategist intake-card submit handler (single-card).
 *
 * Thin wrapper around dispatchCard in src/lib/strategist/intakeDispatch.js.
 * The wizard endpoint (/api/strategist/intake-submit-wizard) shares the
 * same dispatch — keep all per-card logic in the shared module.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { dispatchCard } from "@/lib/strategist/intakeDispatch";

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const body = await request.json();
    const { conversation_id } = body;
    if (!conversation_id) {
      return NextResponse.json({ error: "conversation_id required" }, { status: 400 });
    }

    const ctx = { supabase, user, conversation_id };
    const result = await dispatchCard(ctx, body);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 });
    }
    return NextResponse.json({ ok: true, trigger_message: result.trigger_message });
  } catch (err) {
    console.error("[strategist/intake-submit] failed:", err);
    return NextResponse.json({ error: err.message || "save_failed" }, { status: 500 });
  }
}
