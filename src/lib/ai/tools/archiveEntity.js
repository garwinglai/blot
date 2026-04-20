/**
 * archive_entity tool — Phase 4E.
 *
 * Archives a campaign, ad set, or ad on Meta. Irreversible: archived objects
 * cannot be un-archived. The approval card requires a two-step confirmation
 * (confirmation_required: true) so the user explicitly acknowledges the
 * one-way nature of the action.
 *
 * Per the no-hard-blocks rule, the card ALWAYS surfaces — confirmation is a
 * UX safeguard against misclicks, not a blocker.
 */

import { tool } from "ai";
import { z } from "zod";

const ENTITY_TYPES = ["campaign", "adset", "ad"];

export function createArchiveEntityTool(context) {
  const { hasCampaignContext } = context || {};

  return tool({
    description:
      "Archive a campaign, ad set, or ad on Meta. Call this when the user says archive, " +
      "delete, remove, or kill permanently. Archive is irreversible — the approval card " +
      "includes an explicit 'are you sure?' confirmation step. Prefer pause for temporary stops. " +
      "Nothing hits Meta until the user approves + confirms.",
    inputSchema: z.object({
      entity_type: z.enum(ENTITY_TYPES),
      entity_id: z.string().describe("Meta ID of the entity to archive"),
      entity_name: z.string(),
      reason: z.string().min(10).describe("Why archive permanently (vs pause)"),
    }),
    execute: async ({ entity_type, entity_id, entity_name, reason }) => {
      if (!hasCampaignContext) {
        return JSON.stringify({
          error: "Open a campaign panel first — archive requires an active campaign in context.",
        });
      }

      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "archive",
          entity_type,
          entity_id,
          entity_name,
          reason,
          confirmation_required: true,
          warnings: [
            {
              text: "Archive is permanent. You won't be able to restart this " + entity_type + " later. If you want to run it again, you'll need to duplicate it first, then launch the copy.",
              source: "meta_documented",
              sources_cited: ["Meta Help Center"],
            },
            {
              text: "Historical performance data stays queryable, but the " + entity_type + " won't appear in the active dashboard.",
              source: "blot_design",
              sources_cited: [],
            },
          ],
          is_proactive: false,
        },
        reason,
      };

      return JSON.stringify({ pending_action: pendingAction });
    },
  });
}
