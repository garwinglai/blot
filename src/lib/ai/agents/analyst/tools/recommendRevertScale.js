/**
 * recommend_revert_scale tool — Phase 4E.
 *
 * Proactive recommendation surfaced after a scale went wrong. The AI calls
 * this when routed into a chat via a cron-originated "revert recommended"
 * notification (path wired in evaluateCheckpoints).
 *
 * Reads the matching scaling_history entry from plan_data. Payload includes
 * baseline vs current CPA, rise %, budget to restore, source provenance.
 * Card includes the snooze selector (proactive recommendation).
 */

import { tool } from "ai";
import { z } from "zod";
import { getRevertRules } from "@/playbooks/scalingDecisionPlaybook";
import { AWAITING_APPROVAL } from "./awaitingApproval";

const ENTITY_TYPES = ["campaign", "adset"];

export function createRecommendRevertScaleTool(context) {
  const { hasCampaignContext, supabase, userId, plan } = context || {};

  return tool({
    description:
      "Propose reverting a recent budget scale when post-scale CPA has risen materially from the " +
      "pre-scale baseline. Call this when the user arrives from a revert-recommended notification, " +
      "or when direct analysis shows a recent scale degraded performance. The tool auto-finds the " +
      "most recent unreverted scaling_history entry for the entity — you only need entity_type + " +
      "entity_id + reason. The card is proactive so it includes the snooze selector.",
    inputSchema: z.object({
      entity_type: z.enum(ENTITY_TYPES),
      entity_id: z.string().describe("Meta ID of the scaled entity"),
      entity_name: z.string(),
      reason: z.string().min(10).describe("Plain-language reasoning the user will read on the card"),
      scaling_history_index: z.number().int().min(0).optional().describe("Optional explicit index. If omitted, the tool picks the most recent unreverted entry for entity_id."),
    }),
    execute: async ({ entity_type, entity_id, entity_name, scaling_history_index, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({
          error: "Open one of your campaigns first and I can roll back its budget from there.",
        });
      }

      const scalingHistory = Array.isArray(plan?.scaling_history) ? plan.scaling_history : [];
      let entry = null;
      let resolvedIndex = null;

      if (typeof scaling_history_index === "number") {
        entry = scalingHistory[scaling_history_index];
        resolvedIndex = scaling_history_index;
      } else {
        // Auto-find: most recent unreverted entry matching this entity_id
        for (let i = scalingHistory.length - 1; i >= 0; i--) {
          const e = scalingHistory[i];
          if (e && e.entity_id === entity_id && !e.reverted_at) {
            entry = e;
            resolvedIndex = i;
            break;
          }
        }
      }

      if (!entry || entry.entity_id !== entity_id || entry.reverted_at) {
        return JSON.stringify({
          error: "I don't see a recent budget increase on this one to roll back. It may already have been reverted.",
        });
      }

      // Compute current CPA from trailing 24-48h (excluding the first 24h grace after scale)
      let current_cpa_cents = null;
      if (supabase && userId) {
        try {
          const scaledAtMs = Date.parse(entry.scaled_at);
          const graceEnd = new Date(scaledAtMs + 24 * 3600 * 1000).toISOString().split("T")[0];
          const now = new Date().toISOString().split("T")[0];
          const { data: rows } = await supabase
            .from("campaign_metrics_daily")
            .select("spend_cents, conversions")
            .eq("user_id", userId)
            .eq("entity_type", entity_type)
            .eq("entity_id", entity_id)
            .gte("date", graceEnd)
            .lte("date", now);

          if (rows && rows.length > 0) {
            const totals = rows.reduce((a, r) => ({
              spend: a.spend + (r.spend_cents || 0),
              conv: a.conv + (r.conversions || 0),
            }), { spend: 0, conv: 0 });
            if (totals.conv > 0) {
              current_cpa_cents = Math.round(totals.spend / totals.conv);
            }
          }
        } catch (err) {
          console.warn("[recommendRevertScale] current CPA compute failed:", err.message);
        }
      }

      const baseline_cpa_cents = entry.baseline_cpa_cents || null;
      const rise_pct = (baseline_cpa_cents && current_cpa_cents)
        ? Math.round(((current_cpa_cents - baseline_cpa_cents) / baseline_cpa_cents) * 100)
        : null;

      const revertRules = getRevertRules();

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "revert",
          entity_type,
          entity_id,
          entity_name,
          scaling_history_index: resolvedIndex,
          baseline_cpa_cents,
          current_cpa_cents,
          rise_pct,
          previous_budget_cents: entry.previous_budget_cents,
          new_budget_cents: entry.previous_budget_cents,
          current_budget_cents: entry.new_budget_cents,
          monitor_hours: revertRules.monitorHours,
          rise_threshold_pct: revertRules.cpaRiseThresholdPct,
          reason,
          warnings: [{
            text: "This threshold is practitioner consensus (Marpipe, Admetrics). Not Meta-documented. You can override if you want to give the higher budget more time.",
            source: "practitioner_consensus",
            sources_cited: ["Marpipe", "Admetrics"],
          }],
          is_proactive: true,
        },
        reason,
      };

      return JSON.stringify({ status: AWAITING_APPROVAL, pending_action: pendingAction });
    },
  });
}
