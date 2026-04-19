/**
 * resume_entity tool — Phase 4E.
 *
 * Surfaces a HITL ApprovalCard for resuming a paused entity. Adds a dormancy
 * warning when the entity has been paused 7+ days (learning phase likely reset
 * per Jon Loomer / Meta Help Center consensus).
 *
 * Per the no-hard-blocks rule, dormancy is a warning, never an error.
 */

import { tool } from "ai";
import { z } from "zod";

const ENTITY_TYPES = ["campaign", "adset", "ad"];
const DORMANCY_THRESHOLD_DAYS = 7;

export function createResumeEntityTool(context) {
  const { hasCampaignContext, supabase, userId } = context || {};

  return tool({
    description:
      "CALL THIS IMMEDIATELY when the user says resume / unpause / restart / turn back on a paused " +
      "entity that EXISTS ON META. Returns a pending_action that surfaces an approval card. Do NOT " +
      "call this for draft plans that were never pushed to Meta — for those, explain the user needs to " +
      "launch the plan via the plan brief first. If the entity has been paused for 7+ days, the card " +
      "automatically includes a dormancy warning about Meta's learning phase reset.",
    inputSchema: z.object({
      entity_type: z.enum(ENTITY_TYPES),
      entity_id: z.string().describe("Meta ID of the entity"),
      entity_name: z.string().describe("Human-readable name"),
      reason: z.string().min(10).describe("Why resume now (e.g., 'seasonal demand returning')"),
    }),
    execute: async ({ entity_type, entity_id, entity_name, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({
          error: "Open a campaign panel first — resume requires an active campaign in context.",
        });
      }

      const warnings = [];

      // Dormancy check: look at the most recent spend row for this entity in
      // campaign_metrics_daily. If last spend is >= 7 days ago, warn about
      // learning reset. Cheap read — no Meta API call.
      if (supabase && userId) {
        try {
          const { data: rows } = await supabase
            .from("campaign_metrics_daily")
            .select("date, spend_cents")
            .eq("user_id", userId)
            .eq("entity_type", entity_type)
            .eq("entity_id", entity_id)
            .gt("spend_cents", 0)
            .order("date", { ascending: false })
            .limit(1);

          const lastSpendRow = rows && rows[0];
          if (lastSpendRow?.date) {
            const lastSpendMs = Date.parse(lastSpendRow.date);
            const daysDormant = Math.floor((Date.now() - lastSpendMs) / (1000 * 60 * 60 * 24));
            if (daysDormant >= DORMANCY_THRESHOLD_DAYS) {
              warnings.push({
                text: `This entity has been paused ${daysDormant} days. Meta's learning phase likely reset — expect a 3-5 day period of higher CPA while it re-learns.`,
                source: "practitioner_consensus",
                sources_cited: ["Jon Loomer", "Andrew Hubbard"],
              });
            }
          }
        } catch (err) {
          // Non-fatal: dormancy check is advisory; card still surfaces
          console.warn("[resumeEntity] dormancy check failed:", err.message);
        }
      }

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "resume",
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
