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
import { getRevertRules, computeAdaptiveCooldownHours } from "@/playbooks/scalingDecisionPlaybook";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { AWAITING_APPROVAL } from "./awaitingApproval";

const ENTITY_TYPES = ["campaign", "adset"];
// When to WARN, not a Meta rule: Meta publishes no budget-change cutoff (only that a large change
// may restart learning), and ~20% a step is a cautious buyer habit. See metaBestPractices.js.
const LARGE_INCREASE_PCT = 20;
const MAX_SINGLE_INCREASE_PCT = 50;  // Practitioner guidance: single jumps >50% compound CPA volatility
const TRAILING_DAYS_FOR_BASELINE = 7;

export function createScaleBudgetTool(context) {
  const { hasCampaignContext, supabase, userId, plan } = context || {};

  return tool({
    description:
      "Change the daily or lifetime budget on a campaign or ad set. Call this whenever the user says " +
      "scale, increase, decrease, change, or bump the budget. Include current_budget_cents from the " +
      "campaign context. Guardrails (learning, large change, cooldown) surface as warnings on the card, " +
      "never errors — the user has final say. Nothing hits Meta until they approve.",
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
          error: "Open one of your campaigns first and I can change its budget from there.",
        });
      }

      if (new_budget_cents === current_budget_cents) {
        return JSON.stringify({
          error: "Proposed budget matches current budget — nothing to change.",
        });
      }

      const increase_pct = Math.round(((new_budget_cents - current_budget_cents) / current_budget_cents) * 100);
      const warnings = [];

      // ── Warning: magnitude (single warning, severity adapts to size) ──
      // One truth — "this step is too big" — gets one warning. Headline scales
      // with magnitude; body explains what will happen and how to mitigate.
      const magnitude = Math.abs(increase_pct);
      const sign = increase_pct > 0 ? "+" : "";
      if (magnitude > MAX_SINGLE_INCREASE_PCT) {
        const half = Math.round(increase_pct / 2);
        warnings.push({
          headline: `${sign}${increase_pct}% is a big jump for one step.`,
          text: increase_pct > 0
            ? `Each extra dollar usually buys results at a higher price than today's average, and a jump this size can also restart Meta's learning. Consider two steps of about +${half}% a few days apart, so you can see what the added spend really costs.`
            : `A cut this size can restart Meta's learning, and the ad set may deliver unevenly for a few days. Consider two smaller steps a few days apart.`,
          source: "practitioner_consensus",
          sources_cited: ["Meta Help Center", "Jon Loomer"],
        });
      } else if (magnitude > LARGE_INCREASE_PCT) {
        warnings.push({
          headline: `${sign}${increase_pct}% is a bigger step than many buyers take.`,
          text: `Meta doesn't publish a cutoff, but a large budget change can restart learning. Many buyers change about 20% at a time to be safe, though Meta has allowed bigger raises without a restart. Expect a few days of choppier cost per result and watch what the new budget actually buys.`,
          source: "practitioner_consensus",
          sources_cited: ["Meta Help Center", "Jon Loomer"],
        });
      }

      // ── Warning: recent scale (cooldown) ──
      // Load scaling_history from whichever plan owns this entity. `plan` in
      // tool context only flows for plan-panel chats, so for campaign-panel
      // chats we fall back to a DB lookup so the cooldown warning still fires.
      let scalingHistory = Array.isArray(plan?.scaling_history) ? plan.scaling_history : [];
      if (scalingHistory.length === 0 && supabase && userId) {
        try {
          const { data: linkedPlans } = await supabase
            .from("campaign_plans")
            .select("plan_data")
            .eq("user_id", userId)
            .eq("status", "pushed");
          for (const p of linkedPlans || []) {
            const sh = Array.isArray(p?.plan_data?.scaling_history) ? p.plan_data.scaling_history : [];
            if (sh.some((e) => e?.entity_id === entity_id)) {
              scalingHistory = sh;
              break;
            }
          }
        } catch (err) {
          console.warn("[scaleBudget] scaling_history DB lookup failed:", err.message);
        }
      }
      const mostRecentForEntity = scalingHistory
        .filter((s) => s && s.entity_id === entity_id && !s.reverted_at)
        .sort((a, b) => Date.parse(b.scaled_at || 0) - Date.parse(a.scaled_at || 0))[0];

      // ── Compute pre-scale baseline CPA + signal for adaptive cooldown ──
      let baseline_cpa_cents = null;
      let baseline_source = "unavailable";
      let dailyConversions = null;
      let cpaVariancePct = null;

      // Is this entity likely still settling? A large budget change may restart learning (Meta gives
      // no cutoff; the >20% trigger here is the same cautious habit as above). We can't
      // read Meta's live learning flag in this tool (no access token here), so infer
      // it from our OWN recent scaling history — the durable signal we do have.
      // (Fresh-launch learning is caught separately by the analyzer's live read.)
      let inLearning = false;
      const RELEARN_DAYS = 4;
      if (mostRecentForEntity?.scaled_at && mostRecentForEntity.previous_budget_cents > 0) {
        const priorPct = Math.round(
          ((mostRecentForEntity.new_budget_cents - mostRecentForEntity.previous_budget_cents) /
            mostRecentForEntity.previous_budget_cents) * 100,
        );
        const daysAgo = (Date.now() - Date.parse(mostRecentForEntity.scaled_at)) / 86400000;
        if (Math.abs(priorPct) > LARGE_INCREASE_PCT && daysAgo < RELEARN_DAYS) {
          inLearning = true;
          warnings.push({
            headline: "This budget changed recently, so delivery may still be settling.",
            text: `A ${priorPct > 0 ? "+" : ""}${priorPct}% change ${Math.round(daysAgo)} day(s) ago may have restarted Meta's learning. Changing it again now makes it harder to tell what the last change did.`,
            source: "practitioner_consensus",
            sources_cited: ["Meta Help Center"],
          });
        }
      }
      if (supabase && userId) {
        try {
          const since = new Date(Date.now() - TRAILING_DAYS_FOR_BASELINE * 86400000).toISOString().split("T")[0];
          const { data: rows } = await supabase
            .from("campaign_metrics_daily")
            .select("date, spend_cents, conversions")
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

            // Inputs for adaptive cooldown math
            dailyConversions = totals.conv / rows.length;
            const dailyCpas = rows
              .filter((r) => (r.conversions || 0) > 0)
              .map((r) => r.spend_cents / r.conversions);
            if (dailyCpas.length >= 3) {
              const mean = dailyCpas.reduce((a, b) => a + b, 0) / dailyCpas.length;
              const variance = dailyCpas.reduce((a, b) => a + (b - mean) ** 2, 0) / dailyCpas.length;
              const stddev = Math.sqrt(variance);
              cpaVariancePct = mean > 0 ? (stddev / mean) * 100 : null;
            }
          }
        } catch (err) {
          console.warn("[scaleBudget] baseline/learning check failed:", err.message);
        }
      }

      // ── Adaptive cooldown check (statistically tuned to this campaign) ──
      if (mostRecentForEntity?.scaled_at) {
        const cooldown = computeAdaptiveCooldownHours({
          dailyConversions,
          cpaVariancePct,
          increasePct: increase_pct,
          inLearning,
        });
        const hoursSinceLastScale = (Date.now() - Date.parse(mostRecentForEntity.scaled_at)) / 3600000;
        if (hoursSinceLastScale < cooldown.hours) {
          const hoursRemaining = Math.ceil(cooldown.hours - hoursSinceLastScale);
          const daysLabel = cooldown.hours >= 48 ? `${Math.round(cooldown.hours / 24)}-day` : `${cooldown.hours}h`;
          const fitContext = buildCooldownFitContext(cooldown, dailyConversions, cpaVariancePct, inLearning);
          warnings.push({
            headline: "It's too soon to scale again.",
            text: `I'd give this ${entity_type === "adset" ? "ad set" : entity_type} about ${daysLabel} before scaling again${fitContext}. You last raised it ${Math.round(hoursSinceLastScale)}h ago, so about ${hoursRemaining}h to go. Scaling back-to-back tends to make your cost per result swing around.`,
            source: "adaptive_math",
            sources_cited: ["Cohen (1988)", "Marpipe", "Admetrics", "Meta Help Center"],
          });
        }
      }

      dogfoodLog(
        `[BLOT DOGFOOD] scale_budget tool called: ${entity_type} ${entity_id} ${current_budget_cents}→${new_budget_cents} cents (${increase_pct >= 0 ? "+" : ""}${increase_pct}%) warnings=${warnings.length}`,
      );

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

      return JSON.stringify({ status: AWAITING_APPROVAL, pending_action: pendingAction });
    },
  });
}

/**
 * Humanize why Blot picked this specific cooldown length, given the inputs.
 * Example output: " (high daily volume, steady cost per result)" or " (low volume, jumpy cost per result)".
 */
function buildCooldownFitContext(cooldownResult, dailyConversions, cpaVariancePct, inLearning) {
  if (cooldownResult.reason === "insufficient_signal_default") return "";
  if (cooldownResult.reason === "learning_phase_minimum" || inLearning) {
    return " (still in the learning phase, so extra time for Meta to settle)";
  }
  const parts = [];
  if (typeof dailyConversions === "number") {
    if (dailyConversions >= 50) parts.push("high daily volume");
    else if (dailyConversions < 5) parts.push("low daily volume");
  }
  if (typeof cpaVariancePct === "number") {
    if (cpaVariancePct >= 40) parts.push("jumpy cost per result");
    else if (cpaVariancePct <= 15) parts.push("steady cost per result");
  }
  return parts.length > 0 ? ` (${parts.join(", ")})` : "";
}
