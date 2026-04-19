/**
 * pause_entity tool — Phase 4E.
 *
 * Surfaces a HITL ApprovalCard for pausing a campaign, ad set, or ad on Meta.
 * Execution happens only after the user clicks Approve on the card; the tool
 * itself never mutates Meta.
 *
 * Per the no-hard-blocks rule, this tool never errors for policy reasons —
 * it only errors for genuinely impossible inputs (missing auth, malformed ID).
 */

import { tool } from "ai";
import { z } from "zod";

const ENTITY_TYPES = ["campaign", "adset", "ad"];

export function createPauseEntityTool(context) {
  const { hasCampaignContext } = context || {};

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

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "pause",
          entity_type,
          entity_id,
          entity_name,
          reason,
          warnings: [],
          is_proactive: false,
        },
        reason,
      };

      return JSON.stringify({ pending_action: pendingAction });
    },
  });
}
