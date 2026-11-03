/**
 * record_analysis_outcome — the recording side of the analysis ledger.
 *
 * When a campaign is in scope and the owner ANSWERS a question Blot asked, CONFIRMS a
 * check, or reports FINISHING a manual task (e.g. "I updated the landing page"), Blot
 * calls this to log the outcome on the analysis_ledger row. The row flips to
 * answered/completed (green check on the report), the answer/monitor note is stored, and
 * a reusable number (a lead-to-sale close rate, a true AOV) is captured as a DURABLE FACT
 * that feeds future analysis and the economics math.
 *
 * Only registered when a campaign is in scope (hasCampaignContext). The target row defaults
 * to ctx.ledgerItemId — set when the owner opened a specific ledger card — so Blot usually
 * does not pass ledgerItemId at all. Human-in-the-loop: this records what the owner told
 * Blot; Blot restates its understanding first, and NEVER reanalyzes off the back of it
 * without explicit consent (it offers).
 */

import { tool } from "ai";
import { z } from "zod";
import { saveFactOnProduct } from "./factOnProduct";

// Coerce a stated value to the stored numeric for a durable fact. The model passes the number
// exactly as the owner said it — a rate as a fraction or percent, MONEY AS DOLLARS (250 for $250,
// never cents). We do the one conversion to storage here: percent→fraction, dollars→cents. The
// fact_key may end in _cents (that's the storage column), but the INPUT is always dollars — this is
// the single place the ×100 happens, so the model must never pre-convert (the $250→$25k bug).
/**
 * Facts that belong to ONE campaign, whatever scope the caller asked for. A close rate is true of
 * the business, but a goal is what this campaign is held to: saved business-wide, one owner's
 * $38-a-lead goal would become every campaign's bar.
 */
export const CAMPAIGN_ONLY_FACTS = new Set(["goal_cost_per_result_cents"]);

/** The scope a fact is stored under: campaign-only keys always on this campaign. */
export const factScopeFor = (key, asked) => (CAMPAIGN_ONLY_FACTS.has(key) ? "campaign" : asked || "business");

export function normalizeFactValue(value, unit) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (unit === "ratio") return n > 1 ? n / 100 : n; // 30 → 0.30, 0.3 → 0.3
  if (unit === "dollars") return Math.round(n * 100); // 250 dollars → 25000 cents
  return n;
}

export function createRecordAnalysisOutcomeTool(context) {
  const { supabase, userId, ledgerItemId: focusedLedgerItemId, conversationId, conversation, emitSSE } = context || {};

  return tool({
    description:
      "Record the outcome of a check, question, or manual task Blot surfaced in the analysis " +
      "(it greens out on the report and feeds the next read). This WRITES the owner's data, so call " +
      "it ONLY after they have explicitly agreed to save/record it — a separate 'yes', NOT just their " +
      "stating the answer. When the owner answers a question, confirms a check, or reports finishing a " +
      "manual task, you RESTATE it and ASK to save; you record in a LATER turn once they agree. Never " +
      "call this in the same message you ask. Capture a reusable NUMBER (a lead-to-sale close rate, a " +
      "true average order value, a refund rate) as a durable_fact so it feeds future analysis and the " +
      "profit figures. For a finished manual task, set monitor_note to what should be watched next. After " +
      "recording, do NOT regenerate the report in chat — point the owner to the Reanalyze button.",
    inputSchema: z.object({
      ledgerItemId: z
        .string()
        .optional()
        .describe(
          "The analysis_ledger row id. Omit when the owner opened this chat from the item's card " +
            "(it defaults to that card). Otherwise pass the ledgerItemId listed next to the item " +
            "under the open checks and questions."
        ),
      kind: z
        .enum(["answered", "completed", "dismissed"])
        .describe("answered = a question/check the owner answered; completed = a manual task they did; dismissed = they passed on it"),
      answer_text: z.string().optional().describe("What the owner said, in their words (the answer or what they changed)."),
      monitor_note: z.string().optional().describe("For a completed manual task: the metric to watch now (e.g. 'the landing-to-lead rate over the next few days')."),
      durable_fact: z
        .object({
          key: z.string().describe(
            "Use the EXACT key the economics read: 'lead_close_rate' (share of leads that become "
              + "customers, ratio), 'retained_periods' (how many billing periods or repeat orders one "
              + "customer is worth, number — 1 for a true one-off), 'avg_sale_value_cents' (dollars), "
              + "'refund_rate' (ratio). A near-miss like 'retention_months' is stored but never folds "
              + "into the profit math, so the owner answers and nothing changes."
          ),
          value: z.number().describe("The number EXACTLY as the owner stated it, in plain units — 250 for $250 (NEVER 25000), 0.15 or 15 for a 15% rate, 5 for 5 items. Do NOT convert money to cents yourself even if the key ends in _cents; the tool stores it in cents for you. Passing cents here is the $250→$25,000 bug."),
          unit: z.enum(["ratio", "dollars", "number", "text"]).describe("ratio = a rate or percent (0.15 or 15); dollars = a money amount, passed as DOLLARS (250 for $250); number = a plain count; text = non-numeric"),
          scope: z.enum(["campaign", "business"]).optional().describe("'business' (default for a close rate / store-wide value) applies to all the owner's campaigns; 'campaign' is this one only."),
        })
        .optional()
        .describe("Set when the answer is a reusable number that should feed future analysis and the profit figures."),
    }),
    execute: async ({ ledgerItemId, kind, answer_text, monitor_note, durable_fact }) => {
      if (!supabase || !userId) {
        return JSON.stringify({ error: "Can't record that right now." });
      }
      const targetId = ledgerItemId || focusedLedgerItemId;
      if (!targetId) {
        return JSON.stringify({
          error: "No item to record against. Pass the ledgerItemId listed next to it under the open checks and questions. If it is not listed, it may have aged out: ask the owner to answer it on its card under Recommendations.",
        });
      }

      try {
        const { data: existing } = await supabase
          .from("analysis_ledger")
          .select("signal_data, kind, campaign_id")
          .eq("id", targetId)
          .eq("user_id", userId)
          .maybeSingle();
        if (!existing) {
          return JSON.stringify({ error: "Couldn't find that item — it may have aged out. Reanalyze to refresh the report." });
        }

        const update = {
          status: kind,
          resolved_at: new Date().toISOString(),
          ...(answer_text ? { answer_text } : {}),
          ...(monitor_note ? { monitor_note } : {}),
        };
        let suggestsReanalysis = false;
        if (durable_fact?.key) {
          const factValue = normalizeFactValue(durable_fact.value, durable_fact.unit);
          if (factValue != null) {
            update.is_durable_fact = true;
            update.fact_key = durable_fact.key;
            update.fact_value = factValue;
            // Store the STORED unit, not the input unit: money is normalized to cents, so record
            // 'cents' (the economics reader + continuity read the value in that unit). A rate stays a
            // fraction. This keeps fact_value and fact_unit consistent (the input was dollars).
            update.fact_unit = durable_fact.unit === "dollars" ? "cents" : durable_fact.unit;
            update.fact_scope = factScopeFor(durable_fact.key, durable_fact.scope);
            // A durable fact changes the read (and often the math), so the owner should Reanalyze.
            suggestsReanalysis = true;
          }
        }
        // A completed manual task also changes the picture once Meta data catches up.
        if (kind === "completed") suggestsReanalysis = true;

        const { error } = await supabase
          .from("analysis_ledger")
          .update(update)
          .eq("id", targetId)
          .eq("user_id", userId);
        if (error) {
          console.error("[recordAnalysisOutcome] update failed:", error.message);
          return JSON.stringify({ error: "Couldn't save that. Try again in a moment." });
        }

        // The close rate and how long a customer stays also land on the campaign's product, the one
        // place setup, the analysis and the daily check read and the product panel shows (2026-11-03).
        const onProduct = update.fact_key
          ? await saveFactOnProduct({ supabase, userId, metaCampaignId: existing.campaign_id, key: update.fact_key, value: update.fact_value })
          : [];

        // Clear the persisted focus so a later, unrelated answer in this same chat can't be
        // mis-recorded onto this now-resolved row. Best-effort — opening another card overwrites it.
        try {
          if (conversationId && conversation?.metadata?.focus_ledger_item_id) {
            const meta = { ...conversation.metadata };
            delete meta.focus_ledger_item_id;
            conversation.metadata = meta;
            await supabase.from("conversations").update({ metadata: meta }).eq("id", conversationId);
          }
        } catch (_) { /* non-fatal */ }

        // Tell the open report panel to refetch NOW so the card greens out mid-stream (not
        // 5-10s later when SWR happens to revalidate). Rides the live SSE channel; the client
        // turns it into a window event the report listens for. Scoped to a real write.
        // suggests_reanalysis rides along so the open report can PULSE the Reanalyze button when
        // this save changed the read (a durable fact / completed task) — matching the bold
        // **REANALYZE** cue Blot gives in chat, so the owner doesn't miss it.
        emitSSE?.({ type: "campaign_health_dirty", ledger_item_id: targetId, suggests_reanalysis: suggestsReanalysis });

        return JSON.stringify({
          recorded: true,
          status: kind,
          kind: existing.kind,
          captured_fact: update.fact_key ? { key: update.fact_key, value: update.fact_value, unit: update.fact_unit } : null,
          // Non-empty when it was also saved on the product: the owner can see and change it in the product panel.
          saved_on_product: onProduct,
          // True → tell the owner to hit Reanalyze on the report (Blot never re-runs it itself).
          suggests_reanalysis: suggestsReanalysis,
        });
      } catch (err) {
        console.error("[recordAnalysisOutcome] error:", err?.message);
        return JSON.stringify({ error: err?.message || "Failed to record the outcome." });
      }
    },
  });
}
