/**
 * Blot campaign action tools (proposals only).
 * Model calls these to propose an action; the route builds pending_action and does not call Meta.
 */

import { tool } from "ai";
import { z } from "zod";

const TOOL_RESULT_MESSAGE =
  "Proposal recorded. Tell the user to review and approve in the chat.";

export const blotCampaignTools = {
  propose_create_campaign: tool({
    description:
      "Propose creating a new campaign in Meta (as a draft). Only call when you have: ad account id (or use the connected account), campaign name, and objective. If the user did not specify budget or other optional fields, you may omit them or ask in your reply. Include a short reason for the approval card.",
    inputSchema: z.object({
      adAccountId: z.string().optional().describe("Meta ad account ID (e.g. act_123). Omit to use the user's connected account."),
      name: z.string().describe("Campaign name"),
      objective: z.string().describe("Meta objective, e.g. OUTCOME_LEADS, OUTCOME_TRAFFIC, OUTCOME_ENGAGEMENT, OUTCOME_AWARENESS, OUTCOME_SALES"),
      dailyBudget: z.number().optional().describe("Daily budget in cents"),
      lifetimeBudget: z.number().optional().describe("Lifetime budget in cents"),
      reason: z.string().describe("Short reason for the approval card (e.g. 'Create Q2 lead gen campaign as requested')"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),

  propose_duplicate_campaign: tool({
    description:
      "Propose duplicating an existing campaign (copy as draft). Only call when you have the source campaign id (from context or user). Include a short reason for the approval card.",
    inputSchema: z.object({
      sourceCampaignId: z.string().describe("Meta campaign ID to copy"),
      deepCopy: z.boolean().optional().describe("Copy ad sets and ads too. Only use for campaigns with 3 or fewer ads; omit for larger campaigns."),
      renamePrefix: z.string().optional(),
      renameSuffix: z.string().optional(),
      reason: z.string().describe("Short reason for the approval card"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),

  propose_update_campaign: tool({
    description:
      "Propose updating a campaign (name, budget, or status to PAUSED/ARCHIVED). Do NOT use this to set status to ACTIVE; use propose_push_campaign for going live. Only call when you have the campaign id and the updates. Include a short reason.",
    inputSchema: z.object({
      campaignId: z.string().describe("Meta campaign ID to update"),
      updates: z.object({
        name: z.string().optional(),
        status: z.enum(["PAUSED", "ARCHIVED"]).optional().describe("Use PAUSED or ARCHIVED only; for going live use propose_push_campaign"),
        dailyBudget: z.number().optional().describe("Daily budget in cents"),
        lifetimeBudget: z.number().optional().describe("Lifetime budget in cents"),
      }),
      reason: z.string().describe("Short reason for the approval card"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),

  propose_push_campaign: tool({
    description:
      "Propose turning a draft campaign live (set status to ACTIVE). Only call when the user has confirmed they want to go live. Include a short reason.",
    inputSchema: z.object({
      campaignId: z.string().describe("Meta campaign ID to turn on"),
      reason: z.string().describe("Short reason for the approval card"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),
};

/**
 * Build pending_action from a Vercel AI SDK tool call.
 * @param {Object} toolCall - { toolName, args }
 * @returns {{ action: string, payload: Object, reason: string } | null}
 */
export function buildPendingActionFromToolCall(toolCall) {
  if (!toolCall) return null;

  const name = toolCall.toolName;
  const args = toolCall.input || toolCall.args || {};

  const actionMap = {
    propose_create_campaign: "create_campaign",
    propose_duplicate_campaign: "duplicate_campaign",
    propose_update_campaign: "update_campaign",
    propose_push_campaign: "push_campaign",
  };
  const action = actionMap[name];
  if (!action) return null;

  const reason = args.reason || "User approved.";
  let payload = {};

  if (action === "create_campaign") {
    payload = {
      adAccountId: args.adAccountId,
      name: args.name,
      objective: args.objective,
      dailyBudget: args.dailyBudget,
      lifetimeBudget: args.lifetimeBudget,
    };
  } else if (action === "duplicate_campaign") {
    payload = {
      sourceCampaignId: args.sourceCampaignId,
      deepCopy: args.deepCopy === true ? true : undefined,
      renamePrefix: args.renamePrefix,
      renameSuffix: args.renameSuffix,
    };
  } else if (action === "update_campaign") {
    payload = { campaignId: args.campaignId, updates: args.updates ?? {} };
  } else if (action === "push_campaign") {
    payload = { campaignId: args.campaignId };
  }

  return { action, payload, reason };
}
