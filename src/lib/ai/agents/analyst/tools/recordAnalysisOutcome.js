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

// Coerce a stated value to the stored numeric for a durable fact. A ratio may arrive as
// 0.3 or 30 (percent) — normalize percent→ratio; currency arrives in dollars → cents.
function normalizeFactValue(value, unit) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (unit === "ratio") return n > 1 ? n / 100 : n; // 30 → 0.30, 0.3 → 0.3
  if (unit === "cents") return Math.round(n * 100); // dollars → cents
  return n;
}

export function createRecordAnalysisOutcomeTool(context) {
  const { supabase, userId, ledgerItemId: focusedLedgerItemId } = context || {};

  return tool({
    description:
      "Record the outcome of a check, question, or manual task Blot surfaced in the analysis. " +
      "Call this when the owner ANSWERS a question you asked, CONFIRMS a check, or reports DOING " +
      "a manual task (a landing-page change, an offer change). Restate what you understood first, " +
      "then record it. Capture a reusable NUMBER (a lead-to-sale close rate, a true average order " +
      "value, a refund rate) as a durable_fact so it feeds future analysis and the profit math. " +
      "For a finished manual task, set monitor_note to what should be watched next. Do NOT reanalyze " +
      "the campaign after recording — OFFER to and wait for an explicit yes.",
    inputSchema: z.object({
      ledgerItemId: z
        .string()
        .optional()
        .describe(
          "The analysis_ledger row id. Usually omit — it defaults to the card the owner opened. " +
            "Only pass when recording an item the owner referenced without opening its card."
        ),
      kind: z
        .enum(["answered", "completed", "dismissed"])
        .describe("answered = a question/check the owner answered; completed = a manual task they did; dismissed = they passed on it"),
      answer_text: z.string().optional().describe("What the owner said, in their words (the answer or what they changed)."),
      monitor_note: z.string().optional().describe("For a completed manual task: the metric to watch now (e.g. 'the landing-to-lead rate over the next few days')."),
      durable_fact: z
        .object({
          key: z.string().describe("e.g. 'lead_close_rate', 'avg_sale_value_cents', 'refund_rate'"),
          value: z.number().describe("The stated number (a ratio like 0.3 or 30, dollars for a currency fact)."),
          unit: z.enum(["ratio", "cents", "number", "text"]).describe("ratio = a rate/percent; cents = a dollar amount; number = a plain count"),
          scope: z.enum(["campaign", "business"]).optional().describe("'business' (default for a close rate / store-wide value) applies to all the owner's campaigns; 'campaign' is this one only."),
        })
        .optional()
        .describe("Set when the answer is a reusable number that should feed future analysis and the math."),
    }),
    execute: async ({ ledgerItemId, kind, answer_text, monitor_note, durable_fact }) => {
      if (!supabase || !userId) {
        return JSON.stringify({ error: "Can't record that right now." });
      }
      const targetId = ledgerItemId || focusedLedgerItemId;
      if (!targetId) {
        return JSON.stringify({
          error: "No ledger item in focus. Ask the owner to open the card from the report (Answer / Mark done) so I can record it against the right item.",
        });
      }

      try {
        const { data: existing } = await supabase
          .from("analysis_ledger")
          .select("signal_data, kind")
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
            update.fact_unit = durable_fact.unit;
            update.fact_scope = durable_fact.scope || "business";
            // A durable fact changes the read (and often the math), so a re-read is worth offering.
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

        return JSON.stringify({
          recorded: true,
          status: kind,
          kind: existing.kind,
          captured_fact: update.fact_key ? { key: update.fact_key, value: update.fact_value, unit: update.fact_unit } : null,
          // Blot uses this to OFFER a reanalysis (never to run one itself).
          suggests_reanalysis: suggestsReanalysis,
        });
      } catch (err) {
        console.error("[recordAnalysisOutcome] error:", err?.message);
        return JSON.stringify({ error: err?.message || "Failed to record the outcome." });
      }
    },
  });
}
