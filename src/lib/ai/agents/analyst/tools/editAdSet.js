/**
 * edit_ad_set tool — the general ad-set settings editor (first lever: placements).
 *
 * Surfaces a HITL ApprovalCard to change where an ad set runs — its placements
 * (targeting.publisher_platforms / positions). Common moves: switch to Advantage+ (all
 * placements) when manual restrictions limit delivery, or drop a placement that's wasting
 * spend in the breakdown. Placements are editable in place (verified live); the conversion
 * event is NOT (immutable on a published ad set — that's advisory until a rebuild path exists).
 *
 * The Meta write happens on approval in the execute route, which reads the live targeting,
 * applies the placement change, validates (Meta validate_only), writes, and confirms.
 *
 * Per feedback_no_hard_blocks: the learning-phase reset is a WARNING on the card, never a block.
 */

import { tool } from "ai";
import { z } from "zod";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";

export function createEditAdSetTool(context) {
  const { hasCampaignContext } = context || {};

  return tool({
    description:
      "Change where an ad set runs — its placements. Use when the placement breakdown shows a " +
      "placement wasting spend (drop it) or manual placement restrictions limiting delivery (go " +
      "Advantage+). Pass the full set of publisher_platforms the ad set should run on: all four = " +
      "Advantage+ (automatic), a subset drops the rest. Get entity_id from the campaign context. " +
      "This RESTARTS Meta's learning phase, surfaced as a warning on the card. Nothing hits Meta " +
      "until the user approves; Meta validates the change first.",
    inputSchema: z.object({
      entity_id: z.string().describe("Meta ad set ID to edit"),
      entity_name: z.string().describe("Ad set name, for the approval card"),
      publisher_platforms: z
        .array(z.enum(["facebook", "instagram", "audience_network", "messenger"]))
        .min(1)
        .describe(
          "The platforms the ad set should run on. All four = Advantage+ (automatic placements); " +
            "a subset restricts delivery and drops the omitted placements.",
        ),
      change_summary: z
        .string()
        .describe("Short plain-language label for the card, e.g. 'Switch to Advantage+ placements' or 'Drop Audience Network'."),
      reason: z.string().min(10).describe("Why this placement change helps, grounded in the breakdown numbers"),
    }),
    execute: async ({ entity_id, entity_name, publisher_platforms, change_summary, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({
          error: "Open a campaign panel first — editing an ad set requires an active campaign in context.",
        });
      }

      // Always-on warning: changing placements is a Meta "significant edit" → relearning.
      const warnings = [
        {
          headline: "This restarts Meta's learning phase.",
          text: `Changing where the ads run is a significant edit, so this ad set re-learns — it must re-earn about 50 conversions over 7 days, and delivery is rougher until it does. Worth it when a placement is clearly wasting spend, or manual restrictions are holding back delivery.`,
          source: "meta_documented",
          sources_cited: ["Meta Help Center — Significant edits and learning phase"],
        },
      ];

      dogfoodLog(
        `[BLOT DOGFOOD] edit_ad_set tool called: adset ${entity_id} → placements ${publisher_platforms.join(", ")}`,
      );

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "edit_adset",
          edit: "placements",
          entity_type: "adset",
          entity_id,
          entity_name,
          publisher_platforms,
          change_summary,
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
