/**
 * Generate one-sentence test-framing hypothesis per angle, after the user has
 * finalized creatives. Runs at approve-creatives time.
 *
 * Test framing only — NOT belief or prediction. Each angle gets a sentence
 * stating what the campaign is testing with that angle (e.g. "Whether speed
 * messaging beats outcome messaging for this audience"), so future Blot
 * reading the plan can interpret results in the user's intended terms.
 *
 * Architecture:
 *   - Fast tier (Haiku) — short structured output, low cost, no reasoning needed
 *   - Strict zod schema bounds each sentence to ≤ 200 chars
 *   - Numeric-leak gate — no $, %, CPA, ROAS in the framing (numbers belong
 *     in computed bands, not test descriptions)
 *   - Fails open: if generation errors, returns empty map; caller persists the
 *     plan with `hypothesis: ""` and the analyzer simply doesn't show framing
 *     for those angles. The plan is still valid and pushable.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { detectNumericLeak } from "@/lib/ai/agents/strategist/llmPlanGenerator/schema";

const AngleFramingSchema = z.object({
  angles: z.array(
    z.object({
      angle_id: z.string(),
      what_we_are_testing: z
        .string()
        .max(200)
        .describe(
          "One sentence stating what the campaign is testing with this angle. NO numbers or metric claims. Frame as 'Whether X' or 'How Y resonates' — not a belief or prediction."
        ),
    })
  ),
});

const SYSTEM_PROMPT = `You write one-sentence test-framing statements for ad campaign angles.

Context: A marketer just finalized their campaign creatives. Each angle bundles several ads that share a messaging theme. You see the angle label, the awareness level it targets, and the actual copy (primary text, headlines) under that angle.

Your job: For each angle, write ONE sentence describing what the campaign is testing with this angle.

Rules:
- Frame as a TEST QUESTION, not a belief. "Whether benefit-focused messaging outperforms outcome-focused messaging for this audience." NOT "Benefit messaging will convert better."
- No predictions, no claims of confidence, no marketing copy.
- No numbers, no metric claims ($, %, CPA, ROAS, CTR). Test framing is qualitative.
- ≤ 200 characters. Tight. One sentence.
- Use plain language. No jargon the user wouldn't recognize. Not "evaluating efficacy of value proposition" — say what's actually being tested in human terms.
- Distinct from other angles. If two angles have similar copy, the framing should still highlight what makes each one different.
- NEVER invent angle_ids — return only the IDs you were given.

Output: structured JSON matching the provided schema.`;

function summarizeCopy(copyArray, limit = 3) {
  if (!Array.isArray(copyArray)) return [];
  return copyArray
    .map((v) => (typeof v === "string" ? v : v?.text || ""))
    .filter((s) => s && s.trim())
    .slice(0, limit);
}

function buildUserPrompt({ angleSummaries, planContext }) {
  return [
    "## Plan context",
    JSON.stringify(planContext, null, 2),
    "",
    "## Angles under test",
    JSON.stringify(angleSummaries, null, 2),
    "",
    "For each angle above, write one sentence stating what the campaign is testing with it. Return structured JSON.",
  ].join("\n");
}

/**
 * @param {Object} args
 * @param {Array} args.creatives - cohort creatives (source of truth for angle.label, angle.awareness_level)
 * @param {Array} args.experiments - DB rows: { id, angle_id, headlines, primary_text, descriptions }
 * @param {Object} [args.planData] - plan_data for context (campaign_name, audience)
 * @returns {Promise<Record<string, string>>} angle_id → one-sentence test framing. Empty {} on failure.
 */
export async function generateAngleTestFraming({ creatives, experiments, planData }) {
  if (!Array.isArray(experiments) || experiments.length === 0) return {};

  // Build a label map from the cohort: angle_id → { label, awareness_level }.
  // The bridge slugifies angle.label into angle_id, so the same slug derivation
  // gives us back the human-readable label for each experiment row.
  const labelById = {};
  for (const c of creatives || []) {
    const label = c?.angle?.label || c?.angle?.framework || null;
    if (!label) continue;
    const slug = label
      .toString()
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!labelById[slug]) {
      labelById[slug] = {
        label,
        awareness_level: c.angle?.awareness_level || null,
      };
    }
  }

  const angleSummaries = experiments
    .map((e) => {
      const info = labelById[e.angle_id] || {};
      return {
        angle_id: e.angle_id,
        angle_label: info.label || e.angle_id,
        awareness_level: info.awareness_level,
        sample_bodies: summarizeCopy(e.primary_text),
        sample_headlines: summarizeCopy(e.headlines),
      };
    })
    .filter((a) => a.angle_id);

  if (angleSummaries.length === 0) return {};

  const planContext = {
    campaign_name: planData?.campaign_name || null,
    audience_summary: planData?.audience?.summary
      || planData?.audience?.description
      || null,
  };

  console.log("[generateAngleTestFraming] invoking LLM (fast tier)");
  console.dir({
    angle_count: angleSummaries.length,
    angles: angleSummaries.map((a) => ({
      angle_id: a.angle_id,
      angle_label: a.angle_label,
      awareness_level: a.awareness_level,
      headline_sample: a.sample_headlines[0] || null,
      body_sample: (a.sample_bodies[0] || "").slice(0, 80),
    })),
    plan_context: planContext,
  }, { depth: null, colors: true });

  let result;
  try {
    const { object } = await generateObjectWithFallback("fast", {
      schema: AngleFramingSchema,
      system: SYSTEM_PROMPT,
      prompt: buildUserPrompt({ angleSummaries, planContext }),
      maxTokens: 800,
    });
    result = object;
    console.log("[generateAngleTestFraming] LLM returned");
    console.dir(result, { depth: null, colors: true });
  } catch (err) {
    console.warn("[generateAngleTestFraming] LLM call failed:", err.message);
    return {};
  }

  const validIds = new Set(angleSummaries.map((a) => a.angle_id));
  const out = {};
  for (const item of result?.angles || []) {
    if (!item?.angle_id || !validIds.has(item.angle_id)) continue;
    const text = (item.what_we_are_testing || "").trim();
    if (!text) continue;
    if (detectNumericLeak(text)) {
      console.warn("[generateAngleTestFraming] dropped numeric leak for", item.angle_id);
      continue;
    }
    out[item.angle_id] = text;
  }
  return out;
}
