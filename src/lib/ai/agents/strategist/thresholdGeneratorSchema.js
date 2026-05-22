/**
 * Zod schemas for the threshold generator.
 *
 * Modeled on funnelEstimator's MetricRangeSchema/FunnelEstimateResultSchema:
 *   - Range over point estimate. AI returns { low, mid, high } per trigger.
 *   - Sources required, year ≥ 2024 (prefer 2025).
 *   - Decline cleanly when AI lacks confident data — don't fabricate.
 *
 * Triggers are enumerated (not free-form) for v1 — the prompt knows what
 * each one means, and the schema rejects unknown keys. Extend KNOWN_TRIGGERS
 * + add a documentation block in thresholdGeneratorPrompt.js when new ones
 * become necessary.
 */

import { z } from "zod";

// ── Known trigger catalog ─────────────────────────────────────────────────
//
// Each entry: { unit, description }. The prompt builder includes the
// description so the LLM knows what each trigger represents. The unit is
// used by the validation layer (sanity-checks low ≤ mid ≤ high, etc.) and
// by the analyzer when applying the threshold.

export const KNOWN_TRIGGERS = {
  fatigue_frequency: {
    unit: "frequency",
    description:
      "Ad-set or per-ad frequency at which audience fatigue starts dragging CTR and inflating CPM. Drives the analyzer's per-ad kill decision when an ad has been running long enough.",
  },
  kill_spend_multiplier: {
    unit: "multiplier",
    description:
      "Multiple of expected CPA (or budget allocation) an ad can spend before being declared a loser. e.g. mid=2.0 means kill at 2× expected CPA with zero conversions.",
  },
  scale_roas_floor: {
    unit: "roas",
    description:
      "Minimum ROAS for an ad set to qualify for a budget scale-up. Below this, scaling risks unprofitable spend.",
  },
  hook_failure_threshold: {
    unit: "pct",
    description:
      "Hook rate (3-second video views / impressions) below which the creative is failing at the top of funnel. Drives per-ad kill before spend exhausts.",
  },
  time_floor_days: {
    unit: "days",
    description:
      "Minimum days an ad set must run before the analyzer can fire a kill/scale verdict. Prevents over-reaction to noise during the learning phase.",
  },
  consolidation_signal: {
    unit: "multiplier",
    description:
      "ROAS ratio of best vs second-best ad set that triggers a consolidation recommendation. mid=1.5 means consolidate when the leader has 1.5× the runner-up's ROAS.",
  },
};

export const KNOWN_TRIGGER_NAMES = Object.keys(KNOWN_TRIGGERS);

// ── Source schema (shared shape with funnelEstimator) ─────────────────────

const SourceSchema = z.object({
  name: z
    .string()
    .min(2)
    .max(150)
    .describe(
      "publisher / report (e.g. 'Foxwell 2025 Newsletter', 'CTC 2025 State of DTC', 'Meta Business Help Center')",
    ),
  year: z
    .number()
    .int()
    .min(2024)
    .max(2027)
    .describe("publication year — prefer 2025; 2024 accepted but downgrades confidence"),
  note: z.string().max(500).optional().describe("why this source applies to THIS trigger"),
});

// ── Range schema (per trigger) ────────────────────────────────────────────

// Like funnelEstimator's MetricRangeSchema, we accept any positive numbers
// here and sort low/mid/high in the validator. Refinements don't translate
// to JSON Schema, so the LLM has no structural awareness of "low ≤ mid ≤
// high" — better to fix in post-validation than reject the whole response.
const ThresholdRangeSchema = z.object({
  low: z.number(),
  mid: z.number(),
  high: z.number(),
  unit: z
    .string()
    .min(1)
    .max(32)
    .describe("unit of the threshold (e.g. 'frequency', 'multiplier', 'roas', 'pct', 'days')"),
  confidence: z.enum(["high", "moderate", "low"]),
  sources: z.array(SourceSchema).min(1).max(5),
  reasoning: z
    .string()
    .max(2000)
    .describe("why these specific ranges for THIS campaign context"),
});

// ── Result schema ─────────────────────────────────────────────────────────
//
// The `thresholds` field is a flat object keyed by trigger name. Each value
// can be null (LLM didn't have confident data for that one) or a
// ThresholdRangeSchema. We use z.record() so the schema doesn't reject
// responses where the model omits a trigger entirely — post-AI validation
// fills missing keys with null.

export const ThresholdResultSchema = z.object({
  declined: z.boolean(),
  decline_reason: z.string().max(500).optional(),
  thresholds: z.record(z.string(), ThresholdRangeSchema.nullable()),
  overall_reasoning: z
    .string()
    .max(4000)
    .describe("brief synthesis of what shifted these ranges from baseline"),
  caveats: z.array(z.string().max(500)).max(8).default([]),
});

// Exported for cross-file reuse + tests.
export const __schemas__ = {
  SourceSchema,
  ThresholdRangeSchema,
};
