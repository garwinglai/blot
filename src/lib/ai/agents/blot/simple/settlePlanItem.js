/**
 * settle_plan_item — the owner fixed something Blot told them to fix, and the plan remembers.
 *
 * ⚠️ IT WRITES A NOTE, NOT A CHANGE, WHICH IS WHY IT NEEDS NO APPROVAL CARD. Nothing about what
 * will run on Meta moves here: the budget, the targeting and the ads are untouched. What changes is
 * whether Blot goes on raising a problem the owner has already dealt with, and whether the first
 * analysis reports it as something the campaign launched without. Every real change still routes
 * through propose_plan_edit and the owner's approval.
 *
 * ⚠️ AND IT RE-READS THE PLAN BEFORE WRITING. `ctx.plan` was loaded when the turn began, and the
 * owner edits ad sets in the panel while Blot is talking — writing the whole plan_data back from a
 * turn-old copy is how a note about a landing page silently reverts an ad set they just added.
 */

import { tool } from "ai";
import { z } from "zod";
import { readOpenItems, withSettledItem } from "@/lib/ads/plan/planOpenItems";
import { appendAuditEntry } from "@/lib/ads/business/planAudit";

export function createSettlePlanItemTool(context) {
  const { supabase, userId, planId } = context || {};

  return tool({
    description:
      "Record that one of this plan's open items is handled, so it stops being raised and the first "
      + "analysis does not report it as something the campaign launched without. The items and their "
      + "ids are listed in [WHAT THIS PLAN PROMISED]. Call it ONCE per item, only for an item that is "
      + "genuinely settled: either the owner has answered a still-open question, or they have fixed a "
      + "problem AND you have checked it where checking was possible. Their word that a page is fixed "
      + "is not the same as the page being fixed — read the page first. `how` is the evidence in one "
      + "plain sentence, and it is stored, so write what you actually verified rather than a summary "
      + "of their claim. Never call this to tidy up an item you have not acted on.",
    inputSchema: z.object({
      item_id: z.string().describe("The item's id exactly as [WHAT THIS PLAN PROMISED] prints it, e.g. \"fix:0\" or \"open:1\"."),
      how: z.string().min(8).describe("What settled it, in one sentence, naming what you checked or what they told you — e.g. \"Re-read their page: it now loads in 1.9s on mobile\" or \"They said a third of leads close.\""),
    }),
    execute: async ({ item_id: itemId, how }) => {
      if (!supabase || !userId || !planId) return JSON.stringify({ ok: false, error: "no_plan_context" });

      const { data: row, error } = await supabase
        .from("campaign_plans").select("plan_data").eq("id", planId).eq("user_id", userId).maybeSingle();
      if (error || !row) return JSON.stringify({ ok: false, error: "plan_not_found" });

      const planData = row.plan_data || {};
      const next = withSettledItem(planData, { id: itemId, how, at: new Date().toISOString() });
      if (next === planData) {
        // An id this plan does not have, or one already settled. Said plainly rather than as an
        // error, so Blot reads the list again instead of retrying the same guess.
        return JSON.stringify({
          ok: false,
          error: "not_an_open_item",
          open_items: readOpenItems(planData).filter((r) => !r.settled).map((r) => ({ id: r.id, what: r.what })),
        });
      }

      const { error: writeError } = await supabase
        .from("campaign_plans").update({ plan_data: next }).eq("id", planId).eq("user_id", userId);
      if (writeError) return JSON.stringify({ ok: false, error: "write_failed" });

      const item = readOpenItems(next).find((r) => r.id === itemId);
      // The ledger the analysis reads already carries who changed what and when, so a settled item
      // shows up there as an event rather than needing its own store on the side.
      await appendAuditEntry(supabase, planId, {
        action: "open_item_settled", by: "blot", reason: `${item?.what || itemId} — ${how}`,
      }).catch(() => null);

      const left = readOpenItems(next).filter((r) => !r.settled);
      return JSON.stringify({
        ok: true,
        settled: { id: itemId, what: item?.what || null },
        still_outstanding: left.map((r) => ({ id: r.id, what: r.what })),
        say_to_user: left.length
          ? "Say what is now clear and what is still outstanding, in one line each. Do not re-list the whole plan."
          : "Nothing is left on the list, so say plainly that nothing is holding the launch up.",
      });
    },
  });
}
