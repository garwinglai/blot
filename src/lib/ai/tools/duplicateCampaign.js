/**
 * duplicate_campaign tool — Phase 4E.
 *
 * Surfaces a HITL ApprovalCard for deep-copying a campaign. On approval, the
 * execute API route:
 *   1. Calls Meta's /copies with deep_copy=true (3-ad sync limit)
 *   2. Inserts a new campaigns row with status='planning'
 *   3. Clones the source plan_data into a new campaign_plans row with status='draft'
 *      (scaling_history cleared, audit_log cleared, new plan_id)
 *   4. Returns the new plan_id so the UI opens the drafted plan brief
 *
 * Going live requires a second HITL approval on the new plan (existing flow).
 * Duplicate surfaces Meta's 3-ad cap as a warning when source has more ads.
 */

import { tool } from "ai";
import { z } from "zod";

const META_DEEP_COPY_AD_LIMIT = 3;

export function createDuplicateCampaignTool(context) {
  const { hasCampaignContext } = context || {};

  return tool({
    description:
      "Propose duplicating a campaign as a fresh test. Creates a copy on Meta (PAUSED), a new " +
      "campaigns row (draft status), and a new plan document the user can edit before launching. " +
      "The new campaign does NOT go live until the user approves the drafted plan — this is a two-stage HITL flow. " +
      "Use this when the user wants to test variations of a proven structure, or when creative fatigue " +
      "warrants a fresh restart without disrupting the original.",
    inputSchema: z.object({
      campaign_id: z.string().describe("Meta ID of the source campaign to duplicate"),
      source_name: z.string().describe("Source campaign name (for display)"),
      new_name: z.string().describe("Name for the duplicated campaign"),
      source_ad_count: z.number().int().min(0).default(0).describe("Ad count in the source campaign (from context)"),
      reason: z.string().min(10).describe("Why duplicate now"),
    }),
    execute: async ({ campaign_id, source_name, new_name, source_ad_count, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({
          error: "Open a campaign panel first — duplicate requires an active campaign in context.",
        });
      }

      const warnings = [];

      if (source_ad_count > META_DEEP_COPY_AD_LIMIT) {
        const remainder = source_ad_count - META_DEEP_COPY_AD_LIMIT;
        warnings.push({
          text: `This source has ${source_ad_count} ads. Meta's deep-copy API copies up to ${META_DEEP_COPY_AD_LIMIT} ads per sync call — the other ${remainder} will need to be regenerated from the new plan.`,
          source: "meta_documented",
          sources_cited: ["Meta Marketing API"],
        });
      }

      warnings.push({
        text: `The copy lands on Meta as PAUSED and in Blot as a draft. You'll review and edit the new plan, then approve to go live. Scale history and audit log start fresh for the new campaign.`,
        source: "blot_design",
        sources_cited: [],
      });

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "duplicate",
          entity_type: "campaign",
          entity_id: campaign_id,
          entity_name: source_name,
          new_name,
          source_ad_count,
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
