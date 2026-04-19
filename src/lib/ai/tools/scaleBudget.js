/**
 * scale_budget tool — Phase 4E.
 *
 * Surfaces a HITL ApprovalCard for increasing (or decreasing) the daily/lifetime
 * budget on a campaign or ad set. Computes the pre-scale baseline CPA from the
 * trailing 7 days of campaign_metrics_daily — this baseline persists to
 * plan_data.scaling_history on execution and is what the revert watcher
 * compares current CPA against.
 *
 * Per feedback_no_hard_blocks: every "guardrail" (learning phase, >20% budget
 * change, cooldown) surfaces as a warning, NEVER a tool error. The approve
 * button stays live. User has final say.
 */

import { tool } from "ai";
import { z } from "zod";
import { getRevertRules } from "@/playbooks/scalingDecisionPlaybook";

const ENTITY_TYPES = ["campaign", "adset"];
const LARGE_INCREASE_PCT = 20;  // Meta documented: >20% triggers learning reset
const MAX_SINGLE_INCREASE_PCT = 50;  // Practitioner guidance: single jumps >50% compound CPA volatility
const TRAILING_DAYS_FOR_BASELINE = 7;

export function createScaleBudgetTool(context) {
  const { hasCampaignContext, supabase, userId, plan } = context || {};

  return tool({
    description:
      "CALL THIS IMMEDIATELY when the user says scale / increase / decrease / change / bump the budget, " +
      "OR when performance analysis shows sustained outperformance (ROAS >= 1.5x break-even for 3+ days, " +
      "learning exited, frequency below fatigue). Returns a pending_action with a pre-scale CPA baseline " +
      "that the revert watcher compares against post-scale CPA. Include current_budget_cents from the " +
      "campaign context. Every guardrail (learning phase, >20% change, >50% change, cooldown) surfaces as " +
      "a WARNING on the approval card, never a tool error — the user has final say. DO NOT refuse to call " +
      "this tool even if you think the scale is too aggressive; surface the warning and let the user decide.",
    inputSchema: z.object({
      entity_type: z.enum(ENTITY_TYPES),
      entity_id: z.string().describe("Meta ID"),
      entity_name: z.string(),
      current_budget_cents: z.number().int().positive().describe("Current daily or lifetime budget in cents"),
      new_budget_cents: z.number().int().positive().describe("Proposed new budget in cents"),
      reason: z.string().min(10).describe("Strategic reason grounded in specific metrics"),
    }),
    execute: async ({ entity_type, entity_id, entity_name, current_budget_cents, new_budget_cents, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({
          error: "Open a campaign panel first — scale requires an active campaign in context.",
        });
      }

      if (new_budget_cents === current_budget_cents) {
        return JSON.stringify({
          error: "Proposed budget matches current budget — nothing to change.",
        });
      }

      const increase_pct = Math.round(((new_budget_cents - current_budget_cents) / current_budget_cents) * 100);
      const warnings = [];

      // ── Warning: large % change (Meta learning reset) ──
      if (Math.abs(increase_pct) > LARGE_INCREASE_PCT) {
        warnings.push({
          text: `${increase_pct > 0 ? "+" : ""}${increase_pct}% change. Meta's documented threshold for learning-phase reset is ±20%. Expect 3-5 days of higher, volatile CPA while Meta re-learns on the new budget.`,
          source: "meta_documented",
          sources_cited: ["Meta Help Center"],
        });
      }

      // Practitioner extra caution: single jumps above 50% compound CPA volatility
      if (Math.abs(increase_pct) > MAX_SINGLE_INCREASE_PCT) {
        warnings.push({
          text: `Single change of ${increase_pct > 0 ? "+" : ""}${increase_pct}% is beyond practitioner guidance. Consider splitting into smaller steps with 3-day cooldowns between each.`,
          source: "practitioner_consensus",
          sources_cited: ["Marpipe", "Admetrics"],
        });
      }

      // ── Warning: recent scale (cooldown) ──
      const revertRules = getRevertRules();
      const scalingHistory = Array.isArray(plan?.scaling_history) ? plan.scaling_history : [];
      const mostRecentForEntity = scalingHistory
        .filter((s) => s && s.entity_id === entity_id && !s.reverted_at)
        .sort((a, b) => Date.parse(b.scaled_at || 0) - Date.parse(a.scaled_at || 0))[0];

      if (mostRecentForEntity?.scaled_at) {
        const hoursSinceLastScale = (Date.now() - Date.parse(mostRecentForEntity.scaled_at)) / 3600000;
        const cooldownHours = revertRules.cooldownDays * 24;
        if (hoursSinceLastScale < cooldownHours) {
          const hoursRemaining = Math.ceil(cooldownHours - hoursSinceLastScale);
          warnings.push({
            text: `You last scaled this ${entity_type} ${Math.round(hoursSinceLastScale)}h ago. Practitioner guidance is a ${revertRules.cooldownDays}-day cooldown between scales — ~${hoursRemaining}h remaining. Back-to-back scaling compounds CPA volatility.`,
            source: "practitioner_consensus",
            sources_cited: ["Marpipe", "Admetrics"],
          });
        }
      }

      // ── Compute pre-scale baseline CPA from trailing 7d ──
      let baseline_cpa_cents = null;
      let baseline_source = "unavailable";
      if (supabase && userId) {
        try {
          const since = new Date(Date.now() - TRAILING_DAYS_FOR_BASELINE * 86400000).toISOString().split("T")[0];
          const { data: rows } = await supabase
            .from("campaign_metrics_daily")
            .select("date, spend_cents, conversions, effective_status")
            .eq("user_id", userId)
            .eq("entity_type", entity_type)
            .eq("entity_id", entity_id)
            .gte("date", since);

          if (rows && rows.length > 0) {
            const totals = rows.reduce((acc, r) => ({
              spend: acc.spend + (r.spend_cents || 0),
              conv: acc.conv + (r.conversions || 0),
            }), { spend: 0, conv: 0 });

            if (totals.conv > 0) {
              baseline_cpa_cents = Math.round(totals.spend / totals.conv);
              baseline_source = rows.length >= 3 ? "trailing_7d" : "insufficient_data_fallback";
            }

            // Warning: entity in learning phase
            const inLearning = rows.some((r) =>
              r.effective_status && ["LEARNING", "LEARNING_LIMITED"].includes(String(r.effective_status).toUpperCase())
            );
            if (inLearning) {
              warnings.push({
                text: `This ${entity_type} is still in Meta's learning phase. Changing budget now resets learning and extends the higher-CPA period.`,
                source: "meta_documented",
                sources_cited: ["Meta Help Center"],
              });
            }
          }
        } catch (err) {
          console.warn("[scaleBudget] baseline/learning check failed:", err.message);
        }
      }

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "scale",
          entity_type,
          entity_id,
          entity_name,
          current_budget_cents,
          new_budget_cents,
          increase_pct,
          baseline_cpa_cents,
          baseline_source,
          reason,
          warnings,
          is_proactive: false,
        },
        reason,
      };

      return JSON.stringify({ pending_action: pendingAction });
    },
  });
}
