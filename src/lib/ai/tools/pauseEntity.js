/**
 * pause_entity tool — Phase 4E.
 *
 * Surfaces a HITL ApprovalCard for pausing a campaign, ad set, or ad on Meta.
 * Execution happens only after the user clicks Approve on the card; the tool
 * itself never mutates Meta.
 *
 * Phase 4I.1: adds a learning-phase warning. If the entity is still in Meta's
 * learning phase, pausing + resuming later restarts the learning period — a
 * real, Meta-documented consequence the user should know before pausing.
 *
 * Per the no-hard-blocks rule, this tool never errors for policy reasons —
 * it only errors for genuinely impossible inputs (missing auth, malformed ID).
 */

import { tool } from "ai";
import { z } from "zod";

const ENTITY_TYPES = ["campaign", "adset", "ad"];
const LEARNING_LOOKBACK_DAYS = 5;

export function createPauseEntityTool(context) {
  const { hasCampaignContext, supabase, userId } = context || {};

  return tool({
    description:
      "Pause a campaign, ad set, or ad on Meta. Call this whenever the user says pause, stop, turn off, " +
      "or kill — also when performance analysis clearly warrants it. Surfaces a HITL approval card; " +
      "nothing hits Meta until the user approves.",
    inputSchema: z.object({
      entity_type: z.enum(ENTITY_TYPES).describe("What to pause: campaign, adset, or ad"),
      entity_id: z.string().describe("Meta ID of the entity"),
      entity_name: z.string().describe("Human-readable name shown on the approval card"),
      reason: z.string().min(10).describe("Strategic reason with specific numbers (e.g., 'CPA $45 vs $20 target, 0 conversions in 5 days')"),
    }),
    execute: async ({ entity_type, entity_id, entity_name, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({
          error: "Open a campaign panel first — pause requires an active campaign in context.",
        });
      }

      const warnings = [];

      // Learning-phase check — user-specific, Meta-documented.
      // Only fires when we actually see LEARNING / LEARNING_LIMITED in the
      // trailing metrics. No hedging if data is missing.
      if (supabase && userId) {
        try {
          const since = new Date(Date.now() - LEARNING_LOOKBACK_DAYS * 86400000)
            .toISOString()
            .split("T")[0];
          const { data: rows } = await supabase
            .from("campaign_metrics_daily")
            .select("effective_status")
            .eq("user_id", userId)
            .eq("entity_type", entity_type)
            .eq("entity_id", entity_id)
            .gte("date", since);

          const inLearning = (rows || []).some((r) =>
            r.effective_status
            && ["LEARNING", "LEARNING_LIMITED"].includes(String(r.effective_status).toUpperCase())
          );

          if (inLearning) {
            warnings.push({
              headline: `This ${entity_type} is still in Meta's learning phase.`,
              text: `Pausing now stops the learning process. When you resume, Meta restarts learning from scratch — expect 3–5 days of higher, volatile CPA before it re-stabilizes. If the pause is short (under a day or two) the impact is smaller, but any pause interrupts the cycle.`,
              source: "meta_documented",
              sources_cited: ["Meta Help Center"],
            });
          }
        } catch (err) {
          console.warn("[pauseEntity] learning-phase check failed:", err.message);
        }
      }

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "pause",
          entity_type,
          entity_id,
          entity_name,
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
