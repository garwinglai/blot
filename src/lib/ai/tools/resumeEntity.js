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
import { createMetaClient } from "@/services/integrations/meta";

const ENTITY_TYPES = ["campaign", "adset", "ad"];
const DORMANCY_THRESHOLD_DAYS = 7;

export function createResumeEntityTool(context) {
  const { hasCampaignContext, supabase, userId, metaAccessToken } = context || {};

  return tool({
    description:
      "Resume a paused campaign, ad set, or ad on Meta. Call this whenever the user says resume, " +
      "unpause, restart, or turn back on. Surfaces a HITL approval card with a dormancy warning when " +
      "the entity has been paused 7+ days. Nothing hits Meta until the user approves.",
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
      let daysDormant = null;

      // Dormancy check — two layers:
      //   1. Fast path: look at the most recent spending row in
      //      campaign_metrics_daily (populated by cron).
      //   2. Fallback: if we have no metrics rows (fresh account, imported
      //      campaign the cron hasn't touched yet), fetch lifetime insights
      //      from Meta for date_stop (last delivery date). One API call.
      //   3. Generic safety net: if both fail, surface a soft advisory.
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
            daysDormant = Math.floor((Date.now() - lastSpendMs) / (1000 * 60 * 60 * 24));
          }
        } catch (err) {
          console.warn("[resumeEntity] DB dormancy check failed:", err.message);
        }
      }

      if (daysDormant === null && metaAccessToken) {
        try {
          const client = createMetaClient(metaAccessToken);
          const res = await client.request(`/${entity_id}/insights`, {
            params: { date_preset: "maximum", fields: "date_stop,spend", limit: "1" },
          });
          const dateStop = res?.data?.[0]?.date_stop;
          if (dateStop) {
            const lastDeliveredMs = Date.parse(dateStop);
            if (Number.isFinite(lastDeliveredMs)) {
              daysDormant = Math.floor((Date.now() - lastDeliveredMs) / (1000 * 60 * 60 * 24));
            }
          }
        } catch (err) {
          console.warn("[resumeEntity] Meta dormancy check failed:", err.message);
        }
      }

      if (daysDormant !== null && daysDormant >= DORMANCY_THRESHOLD_DAYS) {
        warnings.push({
          text: `This ${entity_type} has been dormant ${daysDormant} days. Meta's learning phase likely reset — expect a 3-5 day period of higher CPA while it re-learns on the restart.`,
          source: "practitioner_consensus",
          sources_cited: ["Jon Loomer", "Andrew Hubbard"],
        });
      } else if (daysDormant === null) {
        // Neither DB nor Meta signal available — advisory note instead of silence
        warnings.push({
          text: `If this ${entity_type} has been paused more than 7 days, Meta's learning phase has likely reset. The restart will behave like a fresh campaign for the first 3-5 days.`,
          source: "practitioner_consensus",
          sources_cited: ["Jon Loomer", "Andrew Hubbard"],
        });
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
