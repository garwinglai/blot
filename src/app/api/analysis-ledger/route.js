/**
 * Analysis Ledger API Route
 * PATCH /api/analysis-ledger — the two things the owner can do to a card WITHOUT talking to Blot:
 * pass on it ("Not now"), or tick it off.
 *
 * ⚠️ TICKING OFF USED TO BE CHAT-ONLY, WHICH MADE A TO-DO LIST YOU COULD NOT TICK. Completions were
 * `record_analysis_outcome`'s alone, so a card the owner had already dealt with — often days
 * earlier, often in thirty seconds — could only be cleared by opening a conversation and telling
 * Blot about it. The card LOOKS like a checkbox; the whole column reads as a checklist. It should
 * behave like one.
 *
 * Chat is still the richer path and stays: it captures the answer to a question, a durable fact, and
 * the metric to watch afterwards. This route is the plain "done" — and it is deliberately reversible
 * for exactly the same reason a checkbox is: the click is one pixel from Not now.
 *
 * A QUESTION cannot be completed here. Its value IS the answer, and a question ticked off without
 * one is a fact silently lost — that is what dismiss is for.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const ALLOWED = new Set(["dismissed", "completed", "open"]);

export async function PATCH(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { itemId, status } = await request.json();
    if (!itemId || !ALLOWED.has(status)) {
      return NextResponse.json({ error: "Invalid itemId or status" }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const { data: existing } = await supabase
      .from("analysis_ledger").select("kind, status, signal_data")
      .eq("id", itemId).eq("user_id", user.id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (status === "completed" && existing.kind === "question") {
      return NextResponse.json({ error: "A question is completed by answering it in chat." }, { status: 400 });
    }

    /**
     * ⚠️ ONLY THE OWNER'S OWN TICK CAN BE UNDONE HERE. `completed_by` is stamped below, so a card
     * Blot completed from a real answer (record_analysis_outcome, which may also have written a
     * durable fact and a monitor note) cannot be reopened by a stray click — reopening it would
     * leave that fact orphaned, still true, and no longer explained by any card.
     */
    if (status === "open" && existing.signal_data?.completed_by !== "owner") {
      return NextResponse.json({ error: "Only an item you ticked off yourself can be reopened." }, { status: 400 });
    }

    const signalData = { ...(existing.signal_data || {}) };
    let update;
    if (status === "dismissed") {
      // Stamp WHEN the owner passed on it (inside signal_data, no schema change) so the next
      // analysis can read it back as a declined check and avoid re-pitching without new evidence.
      signalData.dismissed_at = nowIso;
      update = { status, resolved_at: nowIso, signal_data: signalData };
    } else if (status === "completed") {
      // `completed_by` is what makes the tick reversible above, and it is also honest history: the
      // next analysis can tell "the owner says they did this" from "the owner told Blot what
      // happened", which are different strengths of evidence.
      signalData.completed_at = nowIso;
      signalData.completed_by = "owner";
      delete signalData.dismissed_at;
      update = { status, resolved_at: nowIso, signal_data: signalData };
    } else {
      delete signalData.completed_at;
      delete signalData.completed_by;
      delete signalData.dismissed_at;
      update = { status: "open", resolved_at: null, resolution_reason: null, signal_data: signalData };
    }

    const { error } = await supabase
      .from("analysis_ledger").update(update)
      .eq("id", itemId).eq("user_id", user.id);
    if (error) {
      console.error("[analysis-ledger] update failed:", error.message);
      return NextResponse.json({ error: "Failed to update item" }, { status: 500 });
    }

    // A finished manual task changes the picture once Meta's numbers catch up — the same signal
    // record_analysis_outcome raises, so the Reanalyze button nudges whichever way it was ticked.
    return NextResponse.json({ success: true, status, suggests_reanalysis: status === "completed" });
  } catch (err) {
    console.error("[analysis-ledger] PATCH error:", err);
    return NextResponse.json({ error: "Failed to process ledger item" }, { status: 500 });
  }
}
