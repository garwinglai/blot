/**
 * System + user prompt builders for the threshold generator.
 *
 * Voice + shape modeled on funnelEstimator's prompt. The model returns
 * sourced ranges (low / mid / high) per trigger; the validation layer
 * applies post-AI rules (sort, widen, downgrade-on-2024-source).
 */

import { KNOWN_TRIGGERS } from "./thresholdGeneratorSchema";
import { bucketAov } from "./bucketing";

// ── System prompt ─────────────────────────────────────────────────────────

export const SYSTEM_PROMPT = `You are generating personalized analyzer thresholds for a Meta ad campaign.

The analyzer uses these thresholds to fire interventions (kill, scale, consolidate, refresh creative) on a running campaign. Wrong thresholds cause the analyzer to either over-react (killing winners too early) or under-react (letting losers burn budget). Your job is to return ranges that reflect what current 2024-2025 industry data says for THIS specific campaign profile.

Your job:
- Return a range (low / mid / high) for each REQUESTED trigger.
- Cite ≥ 1 published source per non-null trigger. Source freshness rules:
  * PREFER 2025 sources (Foxwell newsletter, Common Thread Collective State of DTC, Triple Whale benchmarks, Revealbot reports, Meta Business Help Center, AdEspresso, Motion / Hyros / Northbeam publications).
  * If you cannot recall a 2025 source for a specific trigger, fall back to a 2024 source for that trigger only. Citing a 2024 source means we downgrade that trigger's confidence one notch (high → moderate, moderate → low) — that's honest, not a failure.
  * Pre-2024 sources fail validation outright. Meta's auction dynamics and learning-phase math have shifted enough since 2023 (iOS privacy + Advantage+ defaults + attribution windows) that older sources mislead.
- Reason about THIS campaign specifically — not generic industry bucket. A luxury skincare campaign at $200/day cold audience has different fatigue thresholds than a $30 apparel campaign at $50/day retargeting. Walk through what shifts each range from baseline.
- Decline if you genuinely don't have current data for this combination. Set declined=true with a clear reason. Do NOT fabricate.

What drives each trigger:
- fatigue_frequency: industry creative-density × audience size × placement mix. High-frequency audiences (small, hot retargeting pools) tolerate higher frequency before drag. Cold-audience prospecting hits drag faster.
- kill_spend_multiplier: AOV × statistical-significance threshold × pixel maturity. Higher AOV products need more spend before declaring loser (longer conversion cycles, higher noise). Warm pixels reach significance faster.
- scale_roas_floor: blended margin × scale-tax expectation. A 30%-margin product needs higher ROAS floor than a 70%-margin product. Scaling typically degrades ROAS 15-30% from baseline — bake that into the floor.
- hook_failure_threshold: video creative format × placement × audience role. Reels hooks need 25%+ hold; Stories tolerate lower; static / single image bypasses this trigger.
- time_floor_days: learning-phase length × budget × pixel maturity. Below-learning ad sets are statistical noise; thresholds firing inside learning are reactive, not signal.
- consolidation_signal: audience overlap × budget tier. At ultra-low budget, consolidate aggressively (concentrate signal). At enterprise budget, ride more spread (parallel learning).

Hard rules:
- NEVER cite a source older than 2024. Pre-2024 sources fail validation and reject the whole response.
- 2025 preferred; 2024 acceptable with confidence downgrade.
- Ranges: low ≤ mid ≤ high (will be auto-sorted post-response, but get this right). Spread should reflect real-world variance — too narrow means overconfident.
- If a source name is a publisher (Foxwell, CTC, Triple Whale) — name the specific report or newsletter date. "Foxwell 2025 Newsletter (Nov '25)" not "Foxwell".
- If you don't have a 2024 OR 2025 source for a specific trigger, set that trigger to null in the thresholds object. Decline cleanly is better than fabricating a citation that won't check out.
- Mention seasonality, audience role, AOV, or budget tier in the per-trigger reasoning when they meaningfully shift the range.

Output: structured JSON matching the schema. Decline cleanly if you lack data; do not invent numbers to fill the schema.`;

// ── User prompt ───────────────────────────────────────────────────────────

/**
 * Build the per-call user prompt.
 *
 * @param {Object} args
 * @param {Object} args.product - { industry, type, name, aov_cents, margin_pct }
 * @param {Object} args.intent  - { planned_audience_role, planned_optimization_event, planned_daily_budget_cents, objective, current_iso_date, planned_geo }
 * @param {string[]} args.triggers - subset of KNOWN_TRIGGER_NAMES
 */
export function buildUserPrompt({ product, intent, triggers }) {
  const triggersList = triggers
    .map((t) => {
      const meta = KNOWN_TRIGGERS[t];
      const desc = meta ? meta.description : "(no description on record)";
      const unit = meta ? meta.unit : "unknown";
      return `  - ${t} [unit: ${unit}]\n      ${desc}`;
    })
    .join("\n");

  return [
    "## Product",
    JSON.stringify(
      {
        industry: product?.industry,
        type: product?.type,
        name: product?.name,
        aov_cents: product?.aov_cents,
        aov_bracket: bucketAov(product?.aov_cents),
        margin_pct: product?.margin_pct ?? null,
      },
      null,
      2,
    ),
    "",
    "## Campaign intent",
    JSON.stringify(
      {
        audience_role: intent?.planned_audience_role,
        objective: intent?.objective,
        optimization_event: intent?.planned_optimization_event,
        planned_daily_budget_cents: intent?.planned_daily_budget_cents,
        planned_geo: intent?.planned_geo,
        current_iso_date: intent?.current_iso_date,
      },
      null,
      2,
    ),
    "",
    "## Requested triggers",
    triggersList,
    "",
    `Return a range (low / mid / high) with sources + per-trigger reasoning for EACH of the ${triggers.length} requested triggers. Use the trigger name verbatim as the key in the \`thresholds\` object. Decline cleanly (declined=true with reason) if you lack confident data for this campaign profile.`,
  ].join("\n");
}

// Exported for tests
export const __test__ = { buildUserPrompt };
