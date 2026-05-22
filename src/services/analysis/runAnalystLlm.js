/**
 * Layer 2 — Analyst LLM synthesis.
 *
 * Takes the deterministic snapshot + 9-pass results and asks a flagship
 * model to produce ONE diagnosis + ONE recommendation with confidence.
 *
 * Pure-ish: invokes the model via generateObjectWithFallback. Caller
 * (cron route) handles persistence (ad_outcomes write, notification
 * creation) based on the validated output.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { ANALYZER_SYSTEM_PROMPT } from "@/lib/ai/agents/strategist/analyzerSystemPrompt";

// ── Output schema ────────────────────────────────────────────────────────

const ACTION_TYPES = [
  "kill_ad",
  "scale_ad_set",
  "refresh_creative",
  "pause_audience",
  "consolidate_budget",
  "wait",
  "review_setup",
  "none",
];

const RecommendedActionSchema = z.object({
  type: z.enum(ACTION_TYPES),
  target_id: z.string().nullable().optional(),
  detail: z.string().min(1).max(500),
});

export const AnalystOutputSchema = z.object({
  diagnosis: z.string().min(1).max(500),
  recommended_action: RecommendedActionSchema,
  confidence: z.number().int().min(0).max(100),
  reasoning: z.string().min(1).max(2000),
  cited_metrics: z.array(z.string().max(200)).max(20).default([]),
});

// ── Prompt builder ───────────────────────────────────────────────────────

/**
 * Build the user prompt with snapshot + pass results + thresholds.
 * Truncates the snapshot's `ads` array to the top N by spend so the
 * prompt stays under ~8K tokens for typical campaigns.
 */
export function buildAnalystUserPrompt({ snapshot, passResults, thresholds, brandContext }) {
  const topAds = (snapshot.ads || [])
    .slice()
    .sort((a, b) => (b.spend_cents || 0) - (a.spend_cents || 0))
    .slice(0, 12);

  const compactSnapshot = {
    plan_id: snapshot.plan_id,
    campaign: snapshot.campaign,
    data_window: snapshot.data_window,
    funnel: snapshot.funnel,
    ad_sets: snapshot.ad_sets,
    ads: topAds,
    pixel_health: snapshot.pixel_health,
    recent_outcomes_count: (snapshot.recent_outcomes || []).length,
  };

  const compactPasses = (passResults || []).map((r) => ({
    pass_name: r.pass_name,
    status: r.status,
    halt_downstream: r.halt_downstream,
    findings: r.findings,
    metric_paths: r.metric_paths,
  }));

  const compactThresholds = thresholds && !thresholds.declined
    ? Object.fromEntries(
        Object.entries(thresholds.thresholds || {}).map(([trigger, range]) =>
          range ? [trigger, { low: range.low, mid: range.mid, high: range.high }] : [trigger, null],
        ),
      )
    : { declined: true };

  return [
    "## SNAPSHOT",
    JSON.stringify(compactSnapshot, null, 2),
    "",
    "## PASS RESULTS",
    JSON.stringify(compactPasses, null, 2),
    "",
    "## ACTIVE THRESHOLDS",
    JSON.stringify(compactThresholds, null, 2),
    "",
    "## BRAND CONTEXT",
    brandContext ? JSON.stringify(brandContext, null, 2) : "(none)",
    "",
    "Synthesize ONE diagnosis + ONE recommendation with calibrated confidence. Cite specific snapshot paths in `cited_metrics`. Sequential triage — pick the highest-impact action.",
  ].join("\n");
}

// ── Main entry point ─────────────────────────────────────────────────────

/**
 * @param {Object} args
 * @param {Object} args.snapshot         - from runCampaignSnapshot()
 * @param {Object[]} args.passResults    - from runAnalysisPasses()
 * @param {Object} [args.thresholds]     - The FULL cascade envelope from
 *                                         generateThresholds(), SHAPE:
 *                                            {
 *                                              declined: boolean,
 *                                              thresholds: { fatigue_frequency: {...}, ... },
 *                                              source: 'llm'|'cache'|...,
 *                                              caveats: string[],
 *                                              ...
 *                                            }
 *                                         NOT the flat map that
 *                                         runAnalysisPasses() takes — the
 *                                         analyst reads `declined` to tell
 *                                         the LLM whether thresholds are
 *                                         trustworthy. Pass null when no
 *                                         thresholds were generated.
 *                                         See [[threshold-cascade]].
 * @param {Object} [args.brandContext]
 * @returns {Promise<{
 *   declined: boolean,
 *   decline_reason?: string,
 *   diagnosis?: string,
 *   recommended_action?: Object,
 *   confidence?: number,
 *   reasoning?: string,
 *   cited_metrics?: string[],
 * }>}
 */
export async function runAnalystLlm({
  snapshot,
  passResults,
  thresholds = null,
  brandContext = null,
}) {
  if (!snapshot || snapshot.skipped) {
    return {
      declined: true,
      decline_reason: snapshot?.skip_reason || "no snapshot",
    };
  }

  try {
    const { object } = await generateObjectWithFallback("chat", {
      schema: AnalystOutputSchema,
      system: ANALYZER_SYSTEM_PROMPT,
      prompt: buildAnalystUserPrompt({ snapshot, passResults, thresholds, brandContext }),
      maxTokens: 1500,
      temperature: 0.2,
    });
    return { declined: false, ...object };
  } catch (err) {
    console.warn("[analyzer:llm] failed:", err.message);
    return {
      declined: true,
      decline_reason: `Analyst LLM failed: ${err.message}`,
    };
  }
}

// Exported for tests
export const __test__ = { buildAnalystUserPrompt, ACTION_TYPES };
