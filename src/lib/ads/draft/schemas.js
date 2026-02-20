/**
 * Zod schemas for campaign draft structure.
 * Used by generateObject (strategy) and validation.
 */

import { z } from "zod";

export const adSetSchema = z.object({
  name: z.string().describe("Ad set name"),
  budget_cents: z.number().int().positive().describe("Daily budget in cents"),
  targeting: z.record(z.unknown()).optional(),
  optimization_event: z.string().describe("Meta optimization event e.g. OUTCOME_LEADS"),
});

export const adRefSchema = z.object({
  ad_set_index: z.number().int().min(0),
  creative_ref: z.string().optional(),
});

export const campaignDraftSchema = z.object({
  clarification_needed: z
    .array(z.string())
    .nullable()
    .describe("Questions if info missing; null if ready to propose"),
  objective: z.string().optional().describe("Meta objective e.g. OUTCOME_LEADS"),
  campaign_name: z.string().optional(),
  budget_total_cents: z.number().int().positive().optional(),
  ad_sets: z.array(adSetSchema).optional(),
  ads: z.array(adRefSchema).optional(),
});

/** Valid status transitions */
export const DRAFT_STATUSES = [
  "intake",
  "clarify",
  "propose",
  "review",
  "edit",
  "confirm",
];
