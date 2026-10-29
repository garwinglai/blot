/**
 * Analysis Ledger API Route
 * PATCH /api/analysis-ledger — the things the owner can do to a card without talking to Blot:
 * pass on it ("Not now"), tick it off, or answer a question from its card.
 *
 * Chat is the richer path and stays for that: it captures the metric to watch after a task and
 * talks through an answer that needs it. The tick is the plain "done", and it is deliberately
 * reversible for the same reason a checkbox is: the click is one pixel from Not now.
 *
 * A question cannot be ticked off. Its value IS the answer, and a question completed without
 * one is a fact silently lost. It is answered (with `answer`) or dismissed.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildAnswerUpdate } from "@/services/analysis/answerQuestion";

const ALLOWED = new Set(["dismissed", "completed", "open", "answered"]);

export async function PATCH(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { itemId, status, answer } = await request.json();
    if (!itemId || !ALLOWED.has(status)) {
      return NextResponse.json({ error: "Invalid itemId or status" }, { status: 400 });
    }

    const nowIso = new Date().toISOString();
    const { data: existing } = await supabase
      .from("analysis_ledger").select("kind, status, signal_data")
      .eq("id", itemId).eq("user_id", user.id).maybeSingle();
    if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (status === "completed" && existing.kind === "question") {
      return NextResponse.json({ error: "A question is completed by answering it." }, { status: 400 });
    }
    if (status === "answered" && existing.kind !== "question") {
      return NextResponse.json({ error: "Only a question can be answered." }, { status: 400 });
    }

    /**
     * ⚠️ Only the owner's own tick can be undone here. `completed_by` is stamped below, so a card
     * Blot completed from a real answer (record_analysis_outcome, which may also have written a
     * durable fact and a monitor note) cannot be reopened by a stray click — reopening it would
     * leave that fact orphaned, still true, and no longer explained by any card.
     */
    if (status === "open" && existing.signal_data?.completed_by !== "owner") {
      return NextResponse.json({ error: "Only an item you ticked off yourself can be reopened." }, { status: 400 });
    }

    const signalData = { ...(existing.signal_data || {}) };
    let update;
    let fact = null;
    if (status === "answered") {
      const built = buildAnswerUpdate(existing, answer, nowIso);
      if (built.error) return NextResponse.json({ error: built.error }, { status: 400 });
      ({ update, fact = null } = built);
    } else if (status === "dismissed") {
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

    // A finished manual task, or an answer that set a number the profit math reads, changes the
    // picture: the same signal record_analysis_outcome raises, so the Reanalyze button nudges.
    return NextResponse.json({ success: true, status, captured_fact: fact, suggests_reanalysis: status === "completed" || !!fact });
  } catch (err) {
    console.error("[analysis-ledger] PATCH error:", err);
    return NextResponse.json({ error: "Failed to process ledger item" }, { status: 500 });
  }
}
