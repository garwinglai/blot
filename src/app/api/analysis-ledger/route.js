/**
 * Analysis Ledger API Route
 * PATCH /api/analysis-ledger — dismiss a ledger item (the card's "Not now").
 *
 * Answers and completions are recorded in chat (record_analysis_outcome tool), not here —
 * this route only handles the deterministic dismiss, mirroring the dismiss branch of
 * /api/lifecycle-actions. Dismissing is "I'm passing on this", not capturing an answer.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function PATCH(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { itemId, status } = await request.json();
    if (!itemId || status !== "dismissed") {
      return NextResponse.json({ error: "Invalid itemId or status" }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    // Stamp WHEN the owner passed on it (inside signal_data, no schema change) so the next
    // analysis can read it back as a declined check and avoid re-pitching without new evidence.
    const { data: existing } = await supabase
      .from("analysis_ledger").select("signal_data")
      .eq("id", itemId).eq("user_id", user.id).maybeSingle();

    const { error } = await supabase
      .from("analysis_ledger").update({
        status: "dismissed",
        resolved_at: nowIso,
        signal_data: { ...(existing?.signal_data || {}), dismissed_at: nowIso },
      })
      .eq("id", itemId).eq("user_id", user.id);
    if (error) return NextResponse.json({ error: "Failed to dismiss item" }, { status: 500 });

    return NextResponse.json({ success: true, status: "dismissed" });
  } catch (err) {
    console.error("[analysis-ledger] PATCH error:", err);
    return NextResponse.json({ error: "Failed to process ledger item" }, { status: 500 });
  }
}
