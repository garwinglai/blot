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
import { AWAITING_APPROVAL } from "./awaitingApproval";

const ENTITY_TYPES = ["campaign", "adset", "ad"];

export function createArchiveEntityTool(context) {
  const { hasCampaignContext } = context || {};

  return tool({
    description:
      "Archive a campaign, ad set, or ad on Meta. Call this when the user says archive, " +
      "delete, remove, or kill permanently. Archive is irreversible — the confirm step " +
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
          error: "Open one of your campaigns first and I can archive it from there.",
        });
      }

      // No warnings on archive: the verb ("Archive permanently"), the terse
      // primary, and the two-step danger confirm already convey permanence.
      // Per 4I.1 polish — only surface warnings that are user-specific and
      // actionable, not universal restatements of what the verb already says.
      const pendingAction = {
        action: "campaign_action",
        payload: {
          action_type: "archive",
          entity_type,
          entity_id,
          entity_name,
          reason,
          confirmation_required: true,
          warnings: [],
          is_proactive: false,
        },
        reason,
      };

      return JSON.stringify({ status: AWAITING_APPROVAL, pending_action: pendingAction });
    },
  });
}
