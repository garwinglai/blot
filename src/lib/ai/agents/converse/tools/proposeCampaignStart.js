/**
 * propose_campaign_start — non-mutating signal that the LLM has detected the
 * user wants to start a campaign.
 *
 * Replaces the route handler's auto plan-start bootstrap. The classifier no
 * longer auto-routes plan intent into the campaign setup; the LLM judges
 * intent and calls this tool when appropriate. The tool emits a metadata
 * payload that surfaces the existing PlanIntentSuggestion button below the
 * assistant reply — the user clicks to enter the planning flow. Same end
 * state as before, but the user is in control of when planning activates.
 *
 * The button click path (handleStartPlanning in useChatOrchestration) is
 * unchanged — it posts the synthetic plan-start trigger that the toolbar
 * Plan button already uses.
 */

import { tool } from "ai";
import { z } from "zod";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createProposeCampaignStartTool() {
  return tool({
    description:
      "Call this when the user has expressed intent to create, start, run, launch, or set up a campaign. " +
      "Surfaces a 'Plan a campaign' button below your reply that the user clicks to enter the planning flow. " +
      "Use the product_id from the [MENTIONS] block when the user @-mentioned a product. " +
      "DO NOT pretend planning has started — your prose should briefly acknowledge the intent ('Sounds like you want to run ads for X') and reference the button. " +
      "DO NOT call this for budget/strategy questions, performance analysis, or generic chat — only when the user wants to act on a campaign.",
    inputSchema: z.object({
      product_id: z.string().optional()
        .describe("Exact UUID from the [MENTIONS] block. Omit if no product was @-mentioned. NEVER invent — slugs and titles are not valid here."),
      product_name: z.string().optional()
        .describe("Display title of the @-mentioned product for the button label. Optional."),
      reason: z.string().max(200).optional()
        .describe("Short reason for the LLM's reasoning trace (e.g. 'user asked to run ads for the Draft Snowboard'). Not shown to the user."),
      objective: z.enum(["OUTCOME_SALES", "OUTCOME_LEADS", "OUTCOME_TRAFFIC", "OUTCOME_ENGAGEMENT", "OUTCOME_AWARENESS"]).optional()
        .describe("ONLY set this if the user EXPLICITLY named the kind of campaign they want — 'traffic campaign' → OUTCOME_TRAFFIC, 'get leads' → OUTCOME_LEADS, 'brand awareness' → OUTCOME_AWARENESS, 'more engagement' → OUTCOME_ENGAGEMENT, 'drive sales' → OUTCOME_SALES. OMIT it when they just said 'run a campaign' / 'run ads' with no objective named — the strategist will pick the best one. Never guess."),
      goal: z.string().max(200).optional()
        .describe("The user's goal in their own words, verbatim-ish (e.g. 'get more people reading our blog'). Only when they stated a goal. Helps the strategist honor what they actually want."),
    }),
    execute: async ({ product_id, product_name, reason, objective, goal }) => {
      // Reject invented IDs the same way consult_product_catalog does — the
      // route handler that fires plan-start will hard-error on a non-UUID, so
      // failing here surfaces a usable retry signal to the LLM.
      if (product_id && !UUID_RE.test(product_id)) {
        return JSON.stringify({
          error: `invalid_product_id: "${product_id}" is not a valid UUID. product_id MUST come verbatim from the [MENTIONS] block — omit it if no product was @-mentioned.`,
        });
      }

      const label = product_name
        ? `Plan a campaign for ${product_name}`
        : "Plan a campaign";

      // product_context shape matches what handleStartPlanning expects in
      // useChatOrchestration.js — mentions.products carries the resolved id.
      const product_context = product_id
        ? { mentions: { products: [{ id: product_id, title: product_name || null }] } }
        : null;

      return JSON.stringify({
        plan_intent_detected: {
          label,
          reason: reason || null,
          ...(product_context && { product_context }),
          // The user's explicit ask, when stated — carried to plan-start so the
          // strategist honors it (honor-but-advise). Omitted when not stated.
          ...(objective && { objective_preference: objective }),
          ...(goal && { campaign_goal: goal }),
        },
      });
    },
  });
}
