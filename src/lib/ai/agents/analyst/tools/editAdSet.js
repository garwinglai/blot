/**
 * edit_ad_set tool — changes a live ad set in place: where it runs (placements), who it reaches
 * (ages, gender, Advantage+ audience) or where it reaches (countries or US states).
 *
 * Surfaces a HITL ApprovalCard. The Meta write happens on approval in the execute route, which
 * reads the live targeting, applies the change, writes, and reads it back. Every one of these is a significant edit, so the ad set re-learns.
 *
 * The conversion event is NOT editable here (immutable on a published ad set). A local radius
 * is not either: it needs a street address, which the Setup tab collects.
 *
 * Per feedback_no_hard_blocks: the learning-phase reset is a WARNING on the card, never a block.
 */

import { tool } from "ai";
import { z } from "zod";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { audiencePayload, geoPayload } from "./editAdSetPayload";
import { createMetaClient } from "@/services/integrations/meta";
import { AWAITING_APPROVAL } from "./awaitingApproval";

const PLATFORMS = ["facebook", "instagram", "audience_network", "messenger"];
const RELEARN_TEXT = {
  placements: "Changing where the ads run",
  audience: "Changing who the ad set reaches",
  geo: "Changing where the ad set reaches",
};

function placementsPayload({ publisher_platforms }) {
  if (!publisher_platforms?.length) return { error: "Pass publisher_platforms for a placements change." };
  return { payload: { edit: "placements", publisher_platforms } };
}

/** Whether Advantage+ audience is on right now, or null when Meta cannot say (fails open). */
async function readLiveAdvantage(accessToken, adSetId) {
  if (!accessToken) return null;
  try {
    const node = await createMetaClient(accessToken).request(`/${adSetId}`, { params: { fields: "targeting" } });
    const flag = node?.targeting?.targeting_automation?.advantage_audience;
    return flag == null ? null : flag === 1;
  } catch {
    return null;
  }
}

export function createEditAdSetTool(context) {
  const { hasCampaignContext, metaAccessToken } = context || {};

  return tool({
    description:
      "Change a live ad set in place. edit 'placements': where it runs (all four platforms = Advantage+, " +
      "a subset drops the rest). edit 'audience': ages, gender or Advantage+ audience; pass only what " +
      "changes, the rest stays as it is on Meta. Gender and a maximum age need advantage_audience false. " +
      "edit 'geo': the countries or US states it runs in, replacing today's. Get entity_id from the " +
      "campaign context. This RESTARTS Meta's learning phase, shown as a warning on the card. Nothing " +
      "hits Meta until the user approves.",
    inputSchema: z.object({
      entity_id: z.string().describe("Meta ad set ID to edit"),
      entity_name: z.string().describe("Ad set name, for the confirm step"),
      edit: z.enum(["placements", "audience", "geo"]).default("placements"),
      publisher_platforms: z.array(z.enum(PLATFORMS)).optional().describe("placements: the platforms to run on"),
      age_min: z.number().int().min(18).max(65).optional().describe("audience: new minimum age"),
      age_max: z.number().int().min(18).max(65).optional().describe("audience: new maximum age (needs advantage_audience false)"),
      genders: z.enum(["all", "men", "women"]).optional().describe("audience: who to reach (men/women needs advantage_audience false)"),
      advantage_audience: z.boolean().optional().describe("audience: turn Advantage+ audience on or off; omit to keep it"),
      countries: z.array(z.string()).optional().describe("geo: two-letter country codes, e.g. ['US','CA']"),
      us_states: z.array(z.string()).optional().describe("geo: two-letter US state codes, e.g. ['TX','CA']"),
      reason: z.string().min(10).describe("Why this change helps, grounded in the ad set's numbers"),
    }),
    execute: async (input) => {
      if (!hasCampaignContext) {
        return JSON.stringify({ error: "Open one of your campaigns first and I can edit its ad set from there." });
      }
      const { entity_id, entity_name, edit, reason } = input;
      const liveAdvantage = edit === "audience" && input.age_min > 25 && input.advantage_audience == null
        ? await readLiveAdvantage(metaAccessToken, entity_id)
        : null;
      const built = edit === "audience" ? audiencePayload(input, { liveAdvantage })
        : edit === "geo" ? geoPayload(input) : placementsPayload(input);
      if (built.error) return JSON.stringify({ error: built.error });

      const warnings = [
        {
          headline: "This restarts Meta's learning phase.",
          text: `${RELEARN_TEXT[edit]} is a significant edit, so this ad set re-learns. It must re-earn about 50 conversions over 7 days, and delivery is rougher until it does.`,
          source: "meta_documented",
          sources_cited: ["Meta Help Center — Significant edits and learning phase"],
        },
        ...(built.warnings || []),
      ];

      dogfoodLog(`[BLOT DOGFOOD] edit_ad_set tool called: adset ${entity_id} → ${edit} ${JSON.stringify(built.payload)}`);

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "edit_adset",
          ...built.payload,
          entity_type: "adset",
          entity_id,
          entity_name,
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
