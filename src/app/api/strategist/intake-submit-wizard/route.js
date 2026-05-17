/**
 * Strategist intake WIZARD batch submit handler.
 *
 * The wizard UI (StrategistWizardCard) collects N card answers and posts
 * them all here in one request. We loop through each card payload calling
 * the same dispatchCard used by the single-card endpoint — keeping per-card
 * DB writes, working_draft patches, and cache busts consistent across both
 * paths.
 *
 * Ordering matters: cards arrive in the order the user saw them in the
 * wizard (which matches the gap priority order: product → economics → geo
 * → customer_list → pixel → budget → schedule). We process sequentially —
 * later cards may depend on state written by earlier ones (e.g. budget
 * card relies on product_id_choice being committed by an earlier
 * product_pick / product_pricing step). Concurrent processing would race
 * the working_draft RMW and lose writes.
 *
 * The returned trigger_message combines all per-card triggers so the next
 * strategist turn sees the full batch as a single user utterance. If ANY
 * card fails, we abort the rest and return the first failure — partial
 * batch persistence would leave the user with some gaps closed and some
 * still open, and runSyntheticTrigger would re-surface a now-stale subset.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { dispatchCard } from "@/lib/strategist/intakeDispatch";

export async function POST(request) {
  try {
    const { user, error, supabase } = await getAuthUser();
    if (error) return NextResponse.json({ error }, { status: 401 });

    const body = await request.json();
    const { conversation_id, cards } = body;

    if (!conversation_id) {
      return NextResponse.json({ error: "conversation_id required" }, { status: 400 });
    }
    if (!Array.isArray(cards) || cards.length === 0) {
      return NextResponse.json({ error: "cards array required" }, { status: 400 });
    }

    const ctx = { supabase, user, conversation_id };
    const triggers = [];
    const processed = [];

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      if (!card || typeof card !== "object" || !card.card_type) {
        return NextResponse.json({
          error: `cards[${i}] missing card_type`,
          processed,
        }, { status: 400 });
      }

      const result = await dispatchCard(ctx, card);
      if (!result.ok) {
        // Abort on first failure. processed[] tells the client which steps
        // DID land server-side so it can show a partial-save warning if
        // needed; the trigger_message is intentionally omitted so the
        // strategist doesn't see a half-baked batch.
        return NextResponse.json({
          error: `${card.card_type}: ${result.error}`,
          processed,
          failed_index: i,
        }, { status: result.status || 400 });
      }

      triggers.push(result.trigger_message);
      processed.push(card.card_type);
    }

    // Combined trigger — one synthetic user message containing all the
    // user's answers. The strategist's next turn parses this as a single
    // utterance that closed N gaps at once. Joining with " " keeps it
    // readable as a sentence; the per-card triggers are already complete
    // sentences with periods.
    const combined_trigger_message = triggers.join(" ");

    return NextResponse.json({
      ok: true,
      trigger_message: combined_trigger_message,
      processed,
    });
  } catch (err) {
    console.error("[strategist/intake-submit-wizard] failed:", err);
    return NextResponse.json({ error: err.message || "save_failed" }, { status: 500 });
  }
}
