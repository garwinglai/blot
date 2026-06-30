/**
 * restore_recommendation — un-dismiss the recommendation the owner opened from the report.
 *
 * "Ask Blot" on a dismissed card opens the pinned chat with focus_recommendation_id set; the
 * route threads that id into ctx. When the owner decides they want to act on a move they'd
 * passed on, this flips the lifecycle_actions row back to 'pending' (and clears the dismissed
 * stamp) so the card returns to their active Recommended moves and the normal explain-then-act
 * flow can continue. It does NOT touch Meta — the actual move still runs behind its own
 * approval card.
 *
 * Operates on the in-focus recommendation only (ctx.focusRecommendationId) — the LLM never
 * handles the raw id. Registered only when a recommendation is in focus this turn.
 */

import { tool } from "ai";
import { z } from "zod";

const ok = (data) => JSON.stringify({ ok: true, ...data });
const err = (message) => JSON.stringify({ ok: false, error: message });

export function createRestoreRecommendationTool(ctx) {
  const { supabase, userId, focusRecommendationId } = ctx;

  return tool({
    description:
      "Restore the recommendation the owner is viewing — the one they previously DISMISSED " +
      "('Not now') and now want back. Returns it to their active Recommended moves so you can " +
      "keep working it. Call this ONLY after the owner says they want to act on a move they had " +
      "dismissed. It does not run anything on Meta — the move itself still goes through its own " +
      "approval card. Takes no arguments: it always acts on the recommendation in focus this turn.",
    inputSchema: z.object({}),
    execute: async () => {
      try {
        if (!focusRecommendationId) {
          return err("No recommendation is in focus this turn, so there's nothing to restore.");
        }

        const { data: rec, error: lookupErr } = await supabase
          .from("lifecycle_actions")
          .select("id, campaign_id, entity_type, entity_id, action_type, status, signal_data")
          .eq("id", focusRecommendationId)
          .eq("user_id", userId)
          .maybeSingle();
        if (lookupErr) return err(`lookup failed: ${lookupErr.message}`);
        if (!rec) return err("Could not find that recommendation on your account.");

        const move = rec.signal_data?.title || rec.action_type;

        if (rec.status !== "dismissed") {
          // Already live (or executed/expired) — nothing to undo. Tell the LLM so it doesn't
          // claim it restored something that was never dismissed.
          return ok({ restored: false, already_active: rec.status === "pending", status: rec.status, move });
        }

        // A fresh analysis may have re-created the same finding as a new pending row while this
        // one sat dismissed. The partial unique index (one pending per entity+action_type) would
        // reject the flip — and there's no need for it, the move is already active. Detect that
        // and report success rather than erroring.
        const { data: dupe } = await supabase
          .from("lifecycle_actions")
          .select("id")
          .eq("user_id", userId)
          .eq("campaign_id", rec.campaign_id)
          .eq("entity_type", rec.entity_type)
          .eq("entity_id", rec.entity_id)
          .eq("action_type", rec.action_type)
          .eq("status", "pending")
          .maybeSingle();
        if (dupe) {
          return ok({ restored: false, already_active: true, move });
        }

        // Flip back to pending and drop the dismissed stamp so the analyzer's declined-moves
        // read no longer lists it as passed-on.
        const { dismissed_at, ...restSignal } = rec.signal_data || {};
        const { error: writeErr } = await supabase
          .from("lifecycle_actions")
          .update({ status: "pending", signal_data: restSignal })
          .eq("id", rec.id)
          .eq("user_id", userId);
        if (writeErr) return err(`restore failed: ${writeErr.message}`);

        return ok({ restored: true, move, action_type: rec.action_type, entity_type: rec.entity_type });
      } catch (e) {
        return err(e.message || "Failed to restore the recommendation");
      }
    },
  });
}
