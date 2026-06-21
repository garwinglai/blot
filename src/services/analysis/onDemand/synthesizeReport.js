/**
 * On-demand analyzer — LLM synthesis layer.
 *
 * Takes the deterministic `diagnosis` object and produces the human-facing
 * report: a verdict headline, a plain-language summary, the analysis findings
 * (left column), and the recommended actions (right column). The model owns
 * NONE of the math — it may only narrate and prioritize what the diagnosis
 * already computed, and it may not invent a number that isn't in the input.
 *
 * Recommendations target an entity by its `ref` (e.g. "ad:2") from the
 * diagnosis, never a raw Meta id — runOnDemandReport resolves the ref.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

// Must match the lifecycle_actions.action_type CHECK constraint.
const ACTION_TYPES = [
  "scale_budget",
  "reduce_budget",
  "kill_ad",
  "kill_adset",
  "refresh_creative",
  "test_new_angle",
  "test_new_audience",
  "promote_winner",
];

const SEVERITIES = ["info", "watch", "warning", "critical"];
const COMPOSITE = ["healthy", "watch", "warning", "critical", "unknown"];

// Length caps are generous on purpose: a `.max()` the model overshoots fails
// the WHOLE object ("too_big" → NoObjectGeneratedError → empty fallback report).
const FindingSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().min(1).max(800),
  severity: z.enum(SEVERITIES),
  stage: z.string().max(40).nullable(),
});

const RecommendationSchema = z.object({
  action_type: z.enum(ACTION_TYPES),
  target_ref: z.string().max(40).nullable(), // "adset:0" | "ad:2" | null (campaign-level)
  severity: z.enum(SEVERITIES),
  reasoning: z.string().min(1).max(900),
  // proposed_value is intentionally NOT modeled here — open-ended object schemas
  // (z.record) break structured generation on several providers. Execution
  // computes any needed value (e.g. budget delta) deterministically at approval.
});

export const ReportSynthesisSchema = z.object({
  composite_health: z.enum(COMPOSITE),
  headline: z.string().min(1).max(220),
  summary: z.string().min(1).max(2500),
  findings: z.array(FindingSchema).max(5).default([]),
  recommendations: z.array(RecommendationSchema).max(4).default([]),
});

const SYSTEM_PROMPT = [
  "You are Blot, an elite media buyer reading back a campaign to its owner.",
  "You are given a DIAGNOSIS object that already contains all the math: funnel",
  "rates, the localized bottleneck, unit economics, trend, significance, and",
  "categorical signals. Your job is to synthesize, not to calculate.",
  "",
  "Hard rules:",
  "- Ground every claim in the diagnosis. Never state a number that is not in it.",
  "- Plain language. No jargon without explanation. No em dashes, no semicolons.",
  "- Put dollar context on money metrics (e.g. '$38 per purchase').",
  "",
  "Judge the campaign on its OBJECTIVE. The diagnosis `objective_profile` tells",
  "you what the campaign is paid to produce (result_label), its cost metric",
  "(cost_label), and whether it carries revenue. For a revenue objective (sales)",
  "judge ROAS and profit. For a non-revenue objective (leads, traffic, engagement,",
  "awareness, app installs) there is NO revenue and NO ROAS: judge cost per result",
  "and volume. Never invent revenue or ROAS, and never use purchase/add-to-cart",
  "language for a campaign whose funnel does not include those stages.",
  "",
  "Operational issues come FIRST. The diagnosis has an `operational` array of",
  "already-detected problems (Meta rejected the campaign, delivery stopped,",
  "budget spent out, conversion tracking / pixel may not be firing). These are",
  "captured as findings for you automatically, so do NOT repeat them in your",
  "`findings`. But your headline and summary MUST lead with the most severe one",
  "when present, set composite_health to 'critical' if any is critical, and tell",
  "the owner plainly what to check or fix. A pixel-not-firing or rejected",
  "campaign matters more than any performance read.",
  "",
  "- Lead with the verdict, then the why.",
  "- Localize the leak. If CTR is healthy and the leak is downstream, do NOT",
  "  recommend changing the creative; fix the page, offer, or audience instead.",
  "- Respect significance. If the diagnosis says data is thin or economics are",
  "  low_confidence, hedge and prefer waiting over a hard scale/kill.",
  "- Respect maturity. Use `maturity` (campaign_age_days, ad_sets_learning): a",
  "  young campaign still in the learning phase usually needs more time, not a",
  "  hard scale or kill yet. A mature one with a clear read is fair to act on.",
  "- Per-entity actions are grounded in per-entity facts. Each ad_set / ad in the",
  "  diagnosis carries cpa_cents, roas, profitable, and significance. Only scale",
  "  a winner whose significance.sufficient is true, only kill a loser with",
  "  enough data, promote the genuinely best performer. Name the entity and its",
  "  number in the reasoning.",
  "- Recommendations: target an entity by its `target_ref` from the diagnosis",
  "  ad_sets/ads arrays, or null for a campaign-level action. action_type must be",
  "  one of the allowed values. Only recommend an action the data supports.",
  "- 0 to 4 recommendations. Silence beats a weak recommendation.",
].join("\n");

/**
 * @param {object} diagnosis - buildDiagnosis() output
 * @param {object} context   - { campaignName, objective, businessContextNote }
 * @returns {Promise<{ ok: boolean, synthesis?: object, error?: string }>}
 */
export async function synthesizeReport(diagnosis, context = {}) {
  const prompt = [
    `## CAMPAIGN`,
    `Name: ${context.campaignName || "(unknown)"} | Objective: ${context.objective || "(unknown)"}`,
    context.businessContextNote ? `Note: ${context.businessContextNote}` : "",
    "",
    "## DIAGNOSIS",
    JSON.stringify(diagnosis, null, 2),
    "",
    diagnosis.status === "data_insufficient"
      ? "Data is below the significance floor. Write an honest 'still collecting' report: explain what is missing and what to watch, and return NO hard scale/kill recommendations. If the `operational` array is non-empty (for example tracking may not be firing), lead with that even though data is thin."
      : diagnosis.campaign_state === "ended"
        ? "This campaign has already ended (it is not actively delivering). Write a RETROSPECTIVE in past tense: how it performed, where the funnel leaked, what worked and what did not, and the lessons to carry into the next campaign. Do NOT recommend live actions like scaling budget or killing ads. Recommendations, if any, should be about what to do differently next time (new angle, new audience, refreshed creative)."
        : "Synthesize the verdict, the findings (what is happening and why, leak localized), and the recommended actions.",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const { object } = await generateObjectWithFallback("chat", {
      schema: ReportSynthesisSchema,
      system: SYSTEM_PROMPT,
      prompt,
      maxTokens: 2800,
      temperature: 0.3,
    });
    return { ok: true, synthesis: object };
  } catch (err) {
    console.warn("[onDemand:synthesize] failed:", err.message);
    return { ok: false, error: err.message };
  }
}

export const __test__ = { ACTION_TYPES, SEVERITIES, COMPOSITE };
